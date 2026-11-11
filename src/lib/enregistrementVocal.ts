import { Mp3Encoder } from '@breezystack/lamejs'
import { assemblerOggOpus, type PaquetOpus } from './oggOpus'

// Enregistrement d'un vocal à envoyer à une patiente sur WhatsApp (Sophietall, 2026-11-05).
// Le son du micro est capté brut (Web Audio), puis encodé par nous :
// - en Opus dans un conteneur Ogg si le navigateur a l'encodeur Opus (Chrome, Android) :
//   WhatsApp l'affiche comme une vraie note vocale ;
// - sinon en MP3 (iPhone, Safari) : WhatsApp l'affiche comme un fichier audio à écouter.
// On n'utilise plus l'audio/mp4 de Safari : WhatsApp le refuse (Twilio 63021, test du 2026-11-05).

export const DUREE_MAX_S = 120
const FREQUENCE = 48000

export interface Vocal {
  blob: Blob
  contentType: 'audio/ogg' | 'audio/mpeg'
  dureeS: number
}

export interface Enregistreur {
  arreter: () => Promise<Vocal>
  annuler: () => void
}

interface Encodeur {
  ajouter: (echantillons: Float32Array) => void
  terminer: () => Promise<Vocal>
  fermer: () => void
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const w = globalThis as any

async function opusDisponible(): Promise<boolean> {
  if (typeof w.AudioEncoder !== 'function' || typeof w.AudioData !== 'function') return false
  try {
    const r = await w.AudioEncoder.isConfigSupported({ codec: 'opus', sampleRate: FREQUENCE, numberOfChannels: 1, bitrate: 32000 })
    return !!r.supported
  } catch {
    return false
  }
}

function encodeurOpus(frequence: number): Encodeur {
  const paquets: PaquetOpus[] = []
  let erreur: unknown = null
  let echantillonsEnvoyes = 0
  const encodeur = new w.AudioEncoder({
    output: (morceau: any) => {
      const octets = new Uint8Array(morceau.byteLength)
      morceau.copyTo(octets)
      paquets.push({ donnees: octets, echantillons48k: Math.round(((morceau.duration ?? 20000) * 48000) / 1e6) })
    },
    error: (e: unknown) => { erreur = e },
  })
  encodeur.configure({ codec: 'opus', sampleRate: frequence, numberOfChannels: 1, bitrate: 32000 })
  return {
    ajouter: echantillons => {
      const donnees = new w.AudioData({
        format: 'f32-planar',
        sampleRate: frequence,
        numberOfFrames: echantillons.length,
        numberOfChannels: 1,
        timestamp: Math.round((echantillonsEnvoyes * 1e6) / frequence),
        data: echantillons,
      })
      echantillonsEnvoyes += echantillons.length
      encodeur.encode(donnees)
      donnees.close()
    },
    terminer: async () => {
      await encodeur.flush().catch((e: unknown) => { erreur = e })
      encodeur.close()
      if (erreur) throw erreur instanceof Error ? erreur : new Error("L'enregistrement a échoué.")
      if (paquets.length === 0) throw new Error("Aucun son n'a été enregistré.")
      return {
        blob: assemblerOggOpus(paquets, 1, frequence),
        contentType: 'audio/ogg',
        dureeS: echantillonsEnvoyes / frequence,
      }
    },
    fermer: () => { if (encodeur.state !== 'closed') encodeur.close() },
  }
}

function encodeurMp3(frequence: number): Encodeur {
  const mp3 = new Mp3Encoder(1, frequence, 64)
  const morceaux: Uint8Array[] = []
  let total = 0
  return {
    ajouter: echantillons => {
      const pcm = new Int16Array(echantillons.length)
      for (let i = 0; i < echantillons.length; i++) {
        const s = Math.max(-1, Math.min(1, echantillons[i]))
        pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff
      }
      total += pcm.length
      const sortie = mp3.encodeBuffer(pcm)
      if (sortie.length > 0) morceaux.push(new Uint8Array(sortie))
    },
    terminer: async () => {
      const fin = mp3.flush()
      if (fin.length > 0) morceaux.push(new Uint8Array(fin))
      if (total === 0) throw new Error("Aucun son n'a été enregistré.")
      return { blob: new Blob(morceaux as BlobPart[], { type: 'audio/mpeg' }), contentType: 'audio/mpeg', dureeS: total / frequence }
    },
    fermer: () => {},
  }
}

// Capte le micro par blocs d'échantillons (mono). AudioWorklet partout où il existe
// (Safari ≥ 14.1, Chrome, Firefox), sinon l'ancien ScriptProcessor.
const CODE_CAPTEUR = `
class Capteur extends AudioWorkletProcessor {
  process(entrees) {
    const canal = entrees[0] && entrees[0][0]
    if (canal) this.port.postMessage(canal.slice(0))
    return true
  }
}
registerProcessor('capteur-vocal', Capteur)
`

async function brancherCapteur(ctx: AudioContext, source: MediaStreamAudioSourceNode, recevoir: (b: Float32Array) => void): Promise<() => void> {
  if (ctx.audioWorklet) {
    const url = URL.createObjectURL(new Blob([CODE_CAPTEUR], { type: 'application/javascript' }))
    try {
      await ctx.audioWorklet.addModule(url)
    } finally {
      URL.revokeObjectURL(url)
    }
    const noeud = new AudioWorkletNode(ctx, 'capteur-vocal')
    noeud.port.onmessage = e => recevoir(e.data as Float32Array)
    source.connect(noeud)
    // Branché sur une sortie muette : certains navigateurs ne font tourner le nœud que s'il mène quelque part.
    const muet = ctx.createGain()
    muet.gain.value = 0
    noeud.connect(muet).connect(ctx.destination)
    return () => { noeud.port.onmessage = null; source.disconnect(); noeud.disconnect(); muet.disconnect() }
  }
  const noeud = ctx.createScriptProcessor(4096, 1, 1)
  noeud.onaudioprocess = e => recevoir(new Float32Array(e.inputBuffer.getChannelData(0)))
  source.connect(noeud)
  noeud.connect(ctx.destination)
  return () => { noeud.onaudioprocess = null; source.disconnect(); noeud.disconnect() }
}

// `format` : réservé aux tests (forcer le MP3 sur Chrome).
export async function demarrerEnregistrement(format?: 'opus' | 'mp3'): Promise<Enregistreur> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Ce navigateur ne permet pas d'enregistrer un vocal.")
  const Ctx: typeof AudioContext | undefined = w.AudioContext ?? w.webkitAudioContext
  if (!Ctx) throw new Error("Ce navigateur ne permet pas d'enregistrer un vocal.")
  // Créé avant toute attente : sur iPhone, le son ne démarre que dans le geste de l'utilisatrice.
  const ctx = new Ctx({ sampleRate: FREQUENCE })
  let flux: MediaStream | null = null
  try {
    flux = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
    })
    await ctx.resume()
    const frequence = ctx.sampleRate
    const encodeur = (format ?? ((await opusDisponible()) ? 'opus' : 'mp3')) === 'opus'
      ? encodeurOpus(frequence)
      : encodeurMp3(frequence)
    let erreur: unknown = null
    const debrancher = await brancherCapteur(ctx, ctx.createMediaStreamSource(flux), b => {
      if (erreur) return
      try { encodeur.ajouter(b) } catch (e) { erreur = e }
    })
    const fluxOuvert = flux
    const couper = () => {
      debrancher()
      fluxOuvert.getTracks().forEach(t => t.stop())
      void ctx.close().catch(() => {})
    }
    return {
      arreter: async () => {
        couper()
        if (erreur) { encodeur.fermer(); throw erreur instanceof Error ? erreur : new Error("L'enregistrement a échoué.") }
        return encodeur.terminer()
      },
      annuler: () => { couper(); encodeur.fermer() },
    }
  } catch (err) {
    flux?.getTracks().forEach(t => t.stop())
    void ctx.close().catch(() => {})
    throw err
  }
}

export function formaterDuree(s: number): string {
  const total = Math.max(0, Math.round(s))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
