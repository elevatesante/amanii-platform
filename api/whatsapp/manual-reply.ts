import type { VercelRequest, VercelResponse } from '@vercel/node'
import { supabaseAdmin } from '../_lib/supabaseAdmin'
import { randomUUID } from 'node:crypto'
import { sendWhatsappAudio, sendWhatsappMessage } from '../_lib/whatsapp'
import { formaterDureeVocal } from '../_lib/mediasPatientes'

// Envoi manuel d'un message par un·e admin/coordinatrice ayant "pris la main" sur une
// conversation WhatsApp (Sophietall, 2026-08-16) — seul endroit où le contenu d'un
// message part vers Twilio en dehors du bot lui-même. Vérifie le rôle de l'appelant via
// son JWT Supabase (aucune session côté fonction serverless, contrairement au client).
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).end()
    return
  }

  const authHeader = req.headers.authorization
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null
  if (!token) {
    res.status(401).json({ error: 'Non authentifié' })
    return
  }

  const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(token)
  if (userError || !userData.user) {
    res.status(401).json({ error: 'Session invalide' })
    return
  }

  const { data: profil, error: profilError } = await supabaseAdmin
    .from('users')
    .select('role')
    .eq('id', userData.user.id)
    .maybeSingle()

  if (profilError || !profil || !['admin', 'coordinatrice'].includes(profil.role as string)) {
    res.status(403).json({ error: 'Accès refusé' })
    return
  }

  const { tel, texte, audio, contentType, dureeS } = req.body as {
    tel?: string
    texte?: string
    audio?: string // vocal en base64 (Sophietall, 2026-11-05)
    contentType?: string
    dureeS?: number
  }
  if (!tel || (!texte?.trim() && !audio)) {
    res.status(400).json({ error: 'tel et texte (ou vocal) requis' })
    return
  }

  const { data: conversation, error: convError } = await supabaseAdmin
    .from('whatsapp_conversations')
    .select('messages, statut')
    .eq('tel', tel)
    .maybeSingle()

  if (convError || !conversation) {
    res.status(404).json({ error: 'Conversation introuvable' })
    return
  }

  if (!['assignee', 'en_cours'].includes(conversation.statut as string)) {
    res.status(409).json({ error: 'La conversation doit être prise en main avant de répondre manuellement.' })
    return
  }

  if (audio) {
    await envoyerVocal(res, tel, conversation.messages as unknown[], audio, contentType, dureeS)
    return
  }
  const texteEnvoye = texte!.trim()

  // Même message que le dernier envoyé : c'est un double envoi, on ne le renvoie pas.
  const historique = conversation.messages as { role?: string; content?: unknown }[]
  const dernier = historique[historique.length - 1]
  if (dernier?.role === 'assistant' && dernier.content === texteEnvoye) {
    res.status(200).json({ ok: true, doublon: true })
    return
  }

  try {
    await sendWhatsappMessage(tel, texteEnvoye)
  } catch (err) {
    console.error('[whatsapp/manual-reply] échec envoi Twilio', err)
    res.status(502).json({ error: "L'envoi WhatsApp a échoué." })
    return
  }

  await supabaseAdmin
    .from('whatsapp_conversations')
    .update({
      messages: [...(conversation.messages as unknown[]), { role: 'assistant', content: texteEnvoye }],
      statut: 'en_cours',
      updated_at: new Date().toISOString(),
    })
    .eq('tel', tel)

  res.status(200).json({ ok: true })
}

// Vocal enregistré dans l'appli (Sophietall, 2026-11-05 : admin et coordinatrices
// seulement, déjà vérifié plus haut). Le fichier est rangé dans le bucket privé
// medias-patientes (dossier envoyes/, purgé après 30 jours comme les fichiers reçus) et
// Twilio le récupère par un lien signé d'une heure.
const FORMATS_VOCAL: Record<string, string> = { 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3' } // audio/mp4 de Safari refusé par WhatsApp (63021)
const TAILLE_MAX_VOCAL = 3 * 1024 * 1024

async function envoyerVocal(
  res: VercelResponse,
  tel: string,
  messages: unknown[],
  audioBase64: string,
  contentType: string | undefined,
  dureeS: number | undefined,
) {
  const extension = contentType ? FORMATS_VOCAL[contentType] : undefined
  if (!extension) {
    res.status(400).json({ error: 'Format de vocal non pris en charge.' })
    return
  }
  const contenu = Buffer.from(audioBase64, 'base64')
  console.info('[whatsapp/manual-reply] vocal reçu', { contentType, octets: contenu.length, dureeS })
  if (contenu.length === 0 || contenu.length > TAILLE_MAX_VOCAL) {
    res.status(400).json({ error: 'Vocal vide ou trop long (2 minutes maximum).' })
    return
  }

  const chemin = `envoyes/${randomUUID()}.${extension}`
  const stockage = supabaseAdmin.storage.from('medias-patientes')
  const { error: errEnvoi } = await stockage.upload(chemin, contenu, { contentType, upsert: false })
  const { data: lien } = errEnvoi ? { data: null } : await stockage.createSignedUrl(chemin, 3600)
  if (lien?.signedUrl) {
    // Twilio doit pouvoir télécharger le fichier : on vérifie le lien avant de le lui confier.
    const essai = await fetch(lien.signedUrl, { method: 'GET' }).catch(() => null)
    console.info('[whatsapp/manual-reply] lien du vocal', {
      hote: new URL(lien.signedUrl).host,
      statut: essai?.status,
      type: essai?.headers.get('content-type'),
      taille: essai?.headers.get('content-length'),
    })
  }
  if (errEnvoi || !lien?.signedUrl) {
    console.error('[whatsapp/manual-reply] échec stockage du vocal', errEnvoi)
    res.status(500).json({ error: "Le vocal n'a pas pu être préparé. Réessaie." })
    return
  }

  try {
    await sendWhatsappAudio(tel, lien.signedUrl)
  } catch (err) {
    console.error('[whatsapp/manual-reply] échec envoi du vocal', err)
    await stockage.remove([chemin]).catch(() => {})
    res.status(502).json({ error: `Le vocal n'est pas parti (${err instanceof Error ? err.message : 'erreur WhatsApp'}).` })
    return
  }

  await supabaseAdmin
    .from('whatsapp_conversations')
    .update({
      messages: [...messages, { role: 'assistant', content: `🎤 Vocal envoyé (${formaterDureeVocal(dureeS)})` }],
      statut: 'en_cours',
      updated_at: new Date().toISOString(),
    })
    .eq('tel', tel)

  res.status(200).json({ ok: true })
}
