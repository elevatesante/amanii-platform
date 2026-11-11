import { randomUUID } from 'node:crypto'
import { supabaseAdmin } from './supabaseAdmin'
import { sendPushToRoles } from './pushNotifications'

// Photos, audios et vidéos envoyés par les patientes (Sophietall, 2026-10-18, migration 079).
// Volume faible (≈ 20 / mois) : pas d'analyse automatique. Le fichier est copié depuis
// Twilio vers le bucket privé medias-patientes, joint à la demande ouverte s'il y en a une
// (sinon le trigger de la migration 079 le joindra à la prochaine demande créée), et la
// coordinatrice + l'admin sont alertées pour le traiter à la main.

export type TypeMedia = 'image' | 'audio' | 'video' | 'autre'

// WhatsApp plafonne les médias à 16 Mo (100 Mo pour les documents) : au-delà on ne
// télécharge pas, la coordinatrice verra quand même l'alerte et le message.
const TAILLE_MAX_OCTETS = 20 * 1024 * 1024

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/aac': 'aac',
  'audio/amr': 'amr',
  'video/mp4': 'mp4',
  'video/3gpp': '3gp',
  'application/pdf': 'pdf',
}

function typeDepuisContentType(contentType: string): TypeMedia {
  if (contentType.startsWith('image/')) return 'image'
  if (contentType.startsWith('audio/')) return 'audio'
  if (contentType.startsWith('video/')) return 'video'
  return 'autre'
}

export function nombreDeMedias(params: Record<string, string>): number {
  const n = parseInt(params.NumMedia ?? '0', 10)
  return Number.isFinite(n) && n > 0 ? n : 0
}

// Les autocollants WhatsApp arrivent comme des images WebP : ce ne sont pas des photos à
// traiter, on ne les enregistre pas et on n'alerte personne.
export function seulementAutocollants(params: Record<string, string>): boolean {
  const n = nombreDeMedias(params)
  if (n === 0) return false
  for (let i = 0; i < n; i++) {
    if ((params[`MediaContentType${i}`] ?? '').toLowerCase() !== 'image/webp') return false
  }
  return true
}

// « 🎤 Audio », « 📷 Photo », « 📷 2 photos »… — libellé écrit dans l'historique de la
// conversation (vu par l'équipe et par Claude) et dans l'alerte.
export function libelleMedias(types: TypeMedia[]): string {
  const compte = (t: TypeMedia) => types.filter(x => x === t).length
  const parties: string[] = []
  const ajouter = (n: number, icone: string, un: string, plusieurs: string) => {
    if (n === 1) parties.push(`${icone} ${un}`)
    else if (n > 1) parties.push(`${icone} ${n} ${plusieurs}`)
  }
  ajouter(compte('audio'), '🎤', 'Audio', 'audios')
  ajouter(compte('image'), '📷', 'Photo', 'photos')
  ajouter(compte('video'), '🎬', 'Vidéo', 'vidéos')
  ajouter(compte('autre'), '📎', 'Fichier', 'fichiers')
  return parties.join(' + ') || '📎 Fichier'
}

// Accusé de réception quand la patiente n'envoie QUE le fichier, sans texte. La patiente
// n'a pas à savoir que sa demande passe à une personne de l'équipe (Sophietall,
// 2026-10-19) : la coordinatrice répond ensuite depuis le même numéro, dans la même
// conversation — le message reste donc vrai sans parler d'escalade.
export function accuseReceptionMedia(types: TypeMedia[]): string {
  const nbPhotos = types.filter(t => t === 'image').length
  const objet = types.includes('audio')
    ? 'Ton vocal est bien reçu'
    : types.includes('video')
      ? 'Ta vidéo est bien reçue'
      : nbPhotos > 1
        ? 'Tes photos sont bien reçues'
        : nbPhotos === 1
          ? 'Ta photo est bien reçue'
          : 'Ton fichier est bien reçu'
  // Plus de « je l'écoute et je reviens vers toi » (relecture du 2026-10-22) : promesse non
  // tenue quand personne de l'équipe n'est dispo. On lui demande plutôt quelques mots écrits.
  return `${objet} 💜 Si tu peux, écris-moi aussi en quelques mots ce qui se passe : comme ça je te réponds tout de suite.`
}

// Contexte ajouté au message pour Claude quand un fichier accompagne un texte : il ne peut
// pas l'ouvrir, et ne doit pas révéler que l'équipe a été alertée.
export function noteMediaPourClaude(types: TypeMedia[]): string {
  return `[${libelleMedias(types)} joint au message. Tu ne peux pas l'ouvrir. Réponds au texte. Ne dis jamais que tu transmets le fichier ni que quelqu'un d'autre va le regarder ; si elle te demande ton avis sur le fichier, demande-lui de te décrire en quelques mots ce qu'elle voit ou ressent.]`
}

async function demandeOuvertePourTel(tel: string): Promise<string | null> {
  const depuis = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
  const { data } = await supabaseAdmin
    .from('demandes')
    .select('id')
    .eq('tel', tel)
    .not('statut', 'in', '(realise,non_realise,annule)')
    .gte('created_at', depuis)
    .order('created_at', { ascending: false })
    .limit(1)
  return (data?.[0]?.id as string | undefined) ?? null
}

async function copierDepuisTwilio(url: string, contentType: string): Promise<string> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID
  const authToken = process.env.TWILIO_AUTH_TOKEN
  if (!accountSid || !authToken) throw new Error('TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN manquants')

  // Twilio redirige vers un lien de stockage temporaire : fetch suit la redirection et ne
  // renvoie pas l'en-tête Authorization vers l'autre domaine.
  const res = await fetch(url, {
    headers: { Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}` },
  })
  if (!res.ok) throw new Error(`téléchargement Twilio ${res.status}`)
  const taille = Number(res.headers.get('content-length') ?? 0)
  if (taille > TAILLE_MAX_OCTETS) throw new Error(`fichier trop lourd (${taille} octets)`)
  const contenu = Buffer.from(await res.arrayBuffer())
  if (contenu.length > TAILLE_MAX_OCTETS) throw new Error(`fichier trop lourd (${contenu.length} octets)`)

  const typeSimple = contentType.split(';')[0].trim().toLowerCase()
  const extension = EXTENSIONS[typeSimple] ?? 'bin'
  const chemin = `${new Date().toISOString().slice(0, 7)}/${randomUUID()}.${extension}`
  const { error } = await supabaseAdmin.storage
    .from('medias-patientes')
    .upload(chemin, contenu, { contentType: typeSimple, upsert: false })
  if (error) throw error
  return chemin
}

// Conservation 30 jours max (Sophietall, 2026-10-19) : Twilio garderait sinon sa propre
// copie indéfiniment. Appelé seulement une fois notre copie enregistrée ET référencée.
async function supprimerCopieTwilio(url: string): Promise<void> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID
  const authToken = process.env.TWILIO_AUTH_TOKEN
  if (!accountSid || !authToken) return
  const res = await fetch(url, {
    method: 'DELETE',
    headers: { Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}` },
  }).catch(err => {
    console.error('[mediasPatientes] échec suppression copie Twilio', err)
    return null
  })
  if (res && !res.ok) console.error('[mediasPatientes] suppression copie Twilio refusée', res.status)
}

// Copie chaque fichier du message, l'enregistre et alerte l'équipe. Ne lève jamais : un
// fichier qui n'a pas pu être copié est signalé dans l'alerte (la coordinatrice demandera
// à la patiente de le renvoyer) plutôt que de faire échouer la réponse du bot.
export async function enregistrerMediasEntrants(
  tel: string,
  params: Record<string, string>,
  legende: string | null,
  messageSid: string,
): Promise<TypeMedia[]> {
  const nombre = nombreDeMedias(params)
  const types: TypeMedia[] = []
  let echecs = 0

  // Relivraison Twilio du même message : déjà enregistré, on ne réalerte pas.
  const { count } = await supabaseAdmin
    .from('medias_patientes')
    .select('id', { count: 'exact', head: true })
    .eq('message_sid', messageSid)
  const dejaEnregistre = (count ?? 0) > 0

  const demandeId = await demandeOuvertePourTel(tel).catch(() => null)

  for (let i = 0; i < nombre; i++) {
    const url = params[`MediaUrl${i}`]
    const contentType = params[`MediaContentType${i}`] ?? 'application/octet-stream'
    const type = typeDepuisContentType(contentType)
    types.push(type)
    if (dejaEnregistre || !url) continue
    try {
      const chemin = await copierDepuisTwilio(url, contentType)
      const { error } = await supabaseAdmin.from('medias_patientes').insert({
        tel,
        demande_id: demandeId,
        type,
        content_type: contentType.split(';')[0].trim().toLowerCase(),
        storage_path: chemin,
        legende,
        message_sid: messageSid,
      })
      if (error) throw error
      await supprimerCopieTwilio(url)
    } catch (err) {
      echecs++
      console.error('[mediasPatientes] échec enregistrement fichier', { i, contentType, err })
    }
  }

  if (!dejaEnregistre) {
    const libelle = libelleMedias(types)
    const body = [
      legende ? 'Envoyé avec un message, le bot y répond.' : 'Envoyé sans texte : à prendre en charge.',
      echecs > 0 ? `⚠️ ${echecs} fichier(s) non récupéré(s) : demande-lui de renvoyer.` : '',
    ].filter(Boolean).join(' ')
    // Titre = ce qu'il faut faire, et la notification ouvre directement la conversation
    // (Sophietall, 2026-10-22 : « on sait pas trop où commencer »).
    const title = legende
      ? `${libelle} reçu (le bot répond)`
      : `${libelle} à ${types.includes('audio') ? 'écouter' : 'regarder'}`
    const conversation = `whatsapp?tel=${encodeURIComponent(tel)}`
    await Promise.all([
      sendPushToRoles(['coordinatrice'], { title, body, url: `/coordination/${conversation}` }),
      sendPushToRoles(['admin'], { title, body, url: `/admin/${conversation}` }),
    ]).catch(err => console.error('[mediasPatientes] échec alerte', err))
  }

  return types
}

// Conservation 30 jours max (Sophietall, 2026-10-19) : appelé par le cron toutes les 5 min.
// Ne lève jamais (le cron lance toutes ses tâches dans un même Promise.all).
const CONSERVATION_MS = 30 * 24 * 60 * 60 * 1000

export async function purgerMediasAnciens(): Promise<void> {
  try {
    const { data, error } = await supabaseAdmin
      .from('medias_patientes')
      .select('id, storage_path')
      .lt('created_at', new Date(Date.now() - CONSERVATION_MS).toISOString())
      .limit(100)
    if (error || !data || data.length === 0) return
    const { error: errStockage } = await supabaseAdmin.storage
      .from('medias-patientes')
      .remove(data.map(m => m.storage_path as string))
    if (errStockage) throw errStockage
    await supabaseAdmin.from('medias_patientes').delete().in('id', data.map(m => m.id as string))
  } catch (err) {
    console.error('[mediasPatientes] échec purge 30 jours', err)
  }
}

// Vocaux envoyés depuis l'appli (dossier envoyes/, voir api/whatsapp/manual-reply.ts) :
// même conservation de 30 jours. Ils n'ont pas de ligne en base, on lit le dossier.
export async function purgerVocauxEnvoyes(): Promise<void> {
  try {
    const stockage = supabaseAdmin.storage.from('medias-patientes')
    const { data, error } = await stockage.list('envoyes', { limit: 100, sortBy: { column: 'created_at', order: 'asc' } })
    if (error || !data) return
    const limite = Date.now() - CONSERVATION_MS
    const anciens = data
      .filter(f => f.id && f.created_at && Date.parse(f.created_at) < limite)
      .map(f => `envoyes/${f.name}`)
    if (anciens.length > 0) await stockage.remove(anciens)
  } catch (err) {
    console.error('[mediasPatientes] échec purge des vocaux envoyés', err)
  }
}

export function formaterDureeVocal(dureeS: number | undefined): string {
  const total = Number.isFinite(dureeS) ? Math.max(0, Math.round(dureeS as number)) : 0
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
