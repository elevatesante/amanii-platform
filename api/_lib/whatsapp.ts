import twilio from 'twilio'
import { supabaseAdmin } from './supabaseAdmin'

// Twilio agit comme intermédiaire (BSP) entre nous et Meta — évite la vérification de
// compte développeur Meta directe. TWILIO_WHATSAPP_NUMBER porte le numéro expéditeur au
// format Twilio : en Production, le vrai numéro Amanii (whatsapp:+2250585233233) ; en
// Preview, le numéro Twilio de test/pré-prod. La valeur peut être avec ou sans le préfixe
// "whatsapp:" (rajouté plus bas si absent).

function getClient() {
  const accountSid = process.env.TWILIO_ACCOUNT_SID
  const authToken = process.env.TWILIO_AUTH_TOKEN
  if (!accountSid || !authToken) throw new Error('TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN manquants')
  return twilio(accountSid, authToken)
}

// Indicateur "en train d'écrire" (Sophietall, 2026-08-21) — Claude peut prendre plusieurs
// secondes (surtout avec un appel d'outil), la patiente ne voyait rien pendant ce temps.
// API Twilio en bêta publique (pas dans le SDK `twilio`, appelée en REST direct) : disparaît
// après l'envoi de la réponse ou au bout de 25s. Ne doit jamais faire échouer le traitement
// du message si elle échoue (fire-and-forget, avalé par l'appelant).
export async function sendTypingIndicator(incomingMessageSid: string): Promise<void> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID
  const authToken = process.env.TWILIO_AUTH_TOKEN
  if (!accountSid || !authToken) return

  const basicAuth = Buffer.from(`${accountSid}:${authToken}`).toString('base64')
  const res = await fetch('https://messaging.twilio.com/v3/Indicators/Typing.json', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ channel: 'WHATSAPP', messageId: incomingMessageSid }),
  })
  if (!res.ok) {
    console.error('[whatsapp] échec indicateur "en train d\'écrire"', res.status, await res.text())
  }
}

// Marques de direction de texte Unicode invisibles (U+200B-U+200F, U+2060-U+2069,
// U+202A-U+202E, U+FEFF) — artefact fréquent d'un numéro copié depuis les Contacts
// iPhone/Safari. Bug trouvé le 2026-08-28 (Sophietall, logs prod) : un tel stocké avec ces
// caractères avant le "+" fait échouer `t.startsWith('+')` silencieusement, Twilio recevait
// alors un "To" doublé ("whatsapp:+225" + le numéro déjà complet avec son propre "+") et
// rejetait l'envoi (erreur Twilio 21211) — sans que rien ne le signale ailleurs que les logs
// serveur. À enlever en tout premier, avant toute détection de format.
const CARACTERES_INVISIBLES_RE = /[\u200B-\u200F\u2060-\u2069\u202A-\u202E\uFEFF]/g

function nettoyerCaracteresInvisibles(tel: string): string {
  return tel.replace(CARACTERES_INVISIBLES_RE, '')
}

// Les numéros ivoiriens sont enregistrés localement (0XXXXXXXXX, sans indicatif) dans le
// reste de l'app (cf. src/lib/phone.ts:isNumeroIvoirien) ; les autres, en international
// avec "+". Twilio exige un format E.164 complet préfixé par "whatsapp:".
export function toTwilioWhatsappAddress(tel: string): string {
  const t = nettoyerCaracteresInvisibles(tel).replace(/\s/g, '')
  if (t.startsWith('+')) return `whatsapp:${t}`
  if (t.startsWith('00')) return `whatsapp:+${t.slice(2)}`
  // Numéro local ivoirien sans indicatif (ex. "0585233233") — depuis la réforme de
  // numérotation de 2021, les 10 chiffres locaux font partie intégrante du numéro ;
  // le "0" initial n'est PAS un préfixe interurbain à supprimer (contrairement à la
  // France par ex.). Ne pas le retirer, sous peine d'envoyer à un numéro différent.
  return `whatsapp:+225${t}`
}

// `tel` accepte soit un numéro au format app (local ivoirien "0XXXXXXXXX" ou
// international "+..."), soit une adresse Twilio brute déjà préfixée "whatsapp:"
// (à privilégier quand on répond dans la même requête qu'un message entrant — voir
// api/whatsapp/webhook.ts — pour renvoyer exactement à l'expéditeur d'origine, sans
// repasser par une reconversion qui pourrait perdre un chiffre).
// Modèle WhatsApp (template) pour un message envoyé à l'initiative d'Amanii : hors de la
// fenêtre de 24 h qui suit le dernier message de la patiente, Meta refuse tout message
// libre (erreur 63016 — rappels de cycle, satisfaction, relances… constaté le 2026-09-24).
// Les modèles sont créés et soumis à Meta via l'API Content de Twilio (liste et SID dans
// supabase/whatsapp_modeles_twilio.json) ; leur SID n'est ajouté dans config
// (`whatsapp_modele_<cle>`) qu'une fois approuvé. Tant qu'il n'y est pas, on envoie le
// texte libre comme avant.
export interface ModeleWhatsapp {
  cle: string
  variables?: Record<string, string>
}

async function sidModele(cle: string): Promise<string | null> {
  const { data } = await supabaseAdmin.from('config').select('valeur').eq('cle', `whatsapp_modele_${cle}`).maybeSingle()
  return data?.valeur || null
}

// Astérisques de mise en forme (« **SSSU-SAJ** ») : affichés tels quels, inutiles
// (Sophietall, 2026-11-04). Retirés de tout message envoyé, même si le modèle en écrit.
export function retirerEtoiles(texte: string): string {
  return texte.replace(/\*{1,2}([^*\n]+?)\*{1,2}/g, '$1').replace(/\*\*/g, '')
}

export async function sendWhatsappMessage(tel: string, text: string, modele?: ModeleWhatsapp): Promise<void> {
  text = retirerEtoiles(text)
  const from = process.env.TWILIO_WHATSAPP_NUMBER
  if (!from) throw new Error('TWILIO_WHATSAPP_NUMBER manquant')

  const telNettoye = nettoyerCaracteresInvisibles(tel)
  const to = telNettoye.startsWith('whatsapp:') ? telNettoye : toTwilioWhatsappAddress(telNettoye)
  const expediteur = from.startsWith('whatsapp:') ? from : `whatsapp:${from}`

  const contentSid = modele ? await sidModele(modele.cle) : null
  if (contentSid) {
    await getClient().messages.create({
      from: expediteur,
      to,
      contentSid,
      ...(modele?.variables ? { contentVariables: JSON.stringify(modele.variables) } : {}),
    })
    return
  }

  await getClient().messages.create({ from: expediteur, to, body: text })
}

// Vocal enregistré depuis l'appli par l'admin ou une coordinatrice (Sophietall, 2026-11-05).
// Twilio va chercher le fichier à `mediaUrl` (lien signé temporaire). L'échec d'un média
// (format refusé, fichier inaccessible) n'arrive qu'après coup : on suit le statut quelques
// secondes pour pouvoir dire à la personne que le vocal n'est pas parti.
export async function sendWhatsappAudio(tel: string, mediaUrl: string): Promise<void> {
  const from = process.env.TWILIO_WHATSAPP_NUMBER
  if (!from) throw new Error('TWILIO_WHATSAPP_NUMBER manquant')
  const telNettoye = nettoyerCaracteresInvisibles(tel)
  const to = telNettoye.startsWith('whatsapp:') ? telNettoye : toTwilioWhatsappAddress(telNettoye)
  const expediteur = from.startsWith('whatsapp:') ? from : `whatsapp:${from}`

  const client = getClient()
  const message = await client.messages.create({ from: expediteur, to, mediaUrl: [mediaUrl] })
  console.info('[whatsapp] vocal confié à Twilio', { sid: message.sid, statut: message.status })
  // « sent » veut seulement dire remis à Meta : un média refusé passe ensuite en échec.
  // On attend donc « delivered » (ou l'échec) jusqu'à ~20 s.
  let dernier: string = message.status
  for (let i = 0; i < 13; i++) {
    await new Promise(r => setTimeout(r, 1500))
    const suivi = await client.messages(message.sid).fetch()
    if (suivi.status !== dernier) {
      dernier = suivi.status
      console.info('[whatsapp] vocal statut', { sid: message.sid, statut: suivi.status, code: suivi.errorCode })
    }
    if (suivi.status === 'failed' || suivi.status === 'undelivered') {
      throw new Error(`Twilio ${suivi.errorCode ?? ''} ${suivi.errorMessage ?? suivi.status}`.trim())
    }
    if (suivi.status === 'delivered' || suivi.status === 'read') return
  }
  console.warn('[whatsapp] vocal sans confirmation de remise après 20 s', { sid: message.sid, statut: dernier })
}

// Messages automatiques (relances, suivis, confirmations de paiement, rappels de cycle…) :
// envoyés hors du bot conversationnel, ils n'apparaissaient pas dans la conversation côté
// appli (Sophietall, 2026-11-04 : « je ne vois pas les messages de relance ni les suivis »).
// On les ajoute à l'historique, sans toucher à updated_at (même règle que relanceDouce.ts),
// pour que le bot lise aussi la réponse de la patiente dans ce contexte. Pas de création de
// conversation si elle n'a jamais écrit au bot. Un échec ici ne doit jamais bloquer l'envoi.
export async function sendWhatsappMessageJournalise(tel: string, text: string, modele?: ModeleWhatsapp): Promise<void> {
  await sendWhatsappMessage(tel, text, modele)
  try {
    const telNettoye = nettoyerCaracteresInvisibles(tel)
    const cle = normalizeWhatsappTel(telNettoye.startsWith('whatsapp:') ? telNettoye : toTwilioWhatsappAddress(telNettoye))
    let { data } = await supabaseAdmin.from('whatsapp_conversations').select('tel, messages').eq('tel', cle).maybeSingle()
    if (!data) {
      const fin = cle.replace(/\D/g, '').slice(-8)
      if (fin.length === 8) {
        const { data: proches } = await supabaseAdmin
          .from('whatsapp_conversations')
          .select('tel, messages')
          .ilike('tel', `%${fin}`)
          .order('updated_at', { ascending: false })
          .limit(1)
        data = proches?.[0] ?? null
      }
    }
    if (!data) {
      // Conversation effacée (30 jours) ou jamais ouverte : on la crée, sinon le bot ne voit pas
      // le message automatique auquel la patiente répond et l'accueille comme une inconnue
      // (Sophietall, 2026-11-07, ••35).
      await supabaseAdmin.from('whatsapp_conversations').insert({ tel: cle, messages: [{ role: 'assistant', content: text }] })
      return
    }
    const messages = Array.isArray(data.messages) ? data.messages : []
    await supabaseAdmin
      .from('whatsapp_conversations')
      .update({ messages: [...messages, { role: 'assistant', content: text }] })
      .eq('tel', data.tel)
  } catch (err) {
    console.error('[whatsapp] message envoyé mais non ajouté à la conversation', err)
  }
}

// Vérifie l'en-tête X-Twilio-Signature envoyé sur chaque webhook POST, pour s'assurer
// que la requête vient bien de Twilio et non d'un tiers.
export function verifyTwilioSignature(
  url: string,
  params: Record<string, string>,
  signatureHeader: string | undefined,
): boolean {
  const authToken = process.env.TWILIO_AUTH_TOKEN
  if (!authToken || !signatureHeader) return false
  return twilio.validateRequest(authToken, signatureHeader, url, params)
}

// Lien de parrainage — même numéro Amanii que celui utilisé pour envoyer les messages
// (TWILIO_WHATSAPP_NUMBER), avec un texte pré-rempli, pour qu'une patiente satisfaite
// puisse partager Amanii à un proche en un tap. Format validé par l'équipe (retrouvé dans
// les échanges réels : https://wa.me/2250585233233?text=Je%20veux%20parler...).
// Lien de parrainage : le numéro public d'Amanii (+225 05 85 233 233, celui des visuels),
// pas le numéro technique du bot — Sophietall, 2026-10-10 : « sinon trop de mélange ».
const NUMERO_PUBLIC_AMANII = '2250585233233'

export function getAmaniiReferralLink(): string {
  const digits = NUMERO_PUBLIC_AMANII
  const texte = encodeURIComponent('Je veux parler à une sage-femme')
  return `https://wa.me/${digits}?text=${texte}`
}

// Twilio fournit le numéro entrant au format "whatsapp:+2250700000000" (E.164 complet).
// On normalise pour rester cohérent avec les numéros saisis manuellement par la
// coordinatrice (locaux sans indicatif pour la Côte d'Ivoire, "+" pour l'international).
// Historique des messages reçus par le numéro expéditeur (rattrapage des avis patientes,
// voir avisPatientes.ts). Twilio conserve les journaux de messages environ 400 jours.
export async function listerMessagesRecus(depuis: Date): Promise<Array<{ de: string; texte: string; recuLe: Date }>> {
  const from = process.env.TWILIO_WHATSAPP_NUMBER
  if (!from) throw new Error('TWILIO_WHATSAPP_NUMBER manquant')
  const numero = from.startsWith('whatsapp:') ? from : `whatsapp:${from}`
  const messages = await getClient().messages.list({ to: numero, dateSentAfter: depuis, pageSize: 1000 })
  return messages
    .filter(m => m.direction === 'inbound')
    .map(m => ({ de: m.from, texte: m.body ?? '', recuLe: m.dateSent ?? m.dateCreated }))
}

// Messages envoyés par le numéro Amanii à une patiente (modèles automatiques compris : « la
// sage-femme X va t'appeler », « Comment ça s'est passé ? », etc.), du plus ancien au plus
// récent. `to` est l'adresse Twilio brute de la patiente ("whatsapp:+225…").
export async function listerMessagesEnvoyesA(to: string, depuis: Date): Promise<Array<{ texte: string; envoyeLe: Date }>> {
  const from = process.env.TWILIO_WHATSAPP_NUMBER
  if (!from) throw new Error('TWILIO_WHATSAPP_NUMBER manquant')
  const numero = from.startsWith('whatsapp:') ? from : `whatsapp:${from}`
  const messages = await getClient().messages.list({ from: numero, to, dateSentAfter: depuis, limit: 20 })
  return messages
    .filter(m => m.direction.startsWith('outbound'))
    .map(m => ({ texte: (m.body ?? '').trim(), envoyeLe: m.dateSent ?? m.dateCreated }))
    .filter(m => m.texte && m.envoyeLe.getTime() >= depuis.getTime())
    .sort((a, b) => a.envoyeLe.getTime() - b.envoyeLe.getTime())
}

export function normalizeWhatsappTel(fromField: string): string {
  const digits = fromField.replace('whatsapp:', '').replace(/\D/g, '')
  if (digits.startsWith('225')) {
    const local = digits.slice(3)
    return local.startsWith('0') ? local : `0${local}`
  }
  return `+${digits}`
}
