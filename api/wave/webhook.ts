import type { VercelRequest, VercelResponse } from '@vercel/node'
import { supabaseAdmin } from '../_lib/supabaseAdmin'
import { verifyWaveWebhookSignature } from '../_lib/wave'
import { sendWhatsappMessageJournalise as sendWhatsappMessage } from '../_lib/whatsapp'
import { notifyNouvelleDemande } from '../_lib/pushNotifications'

// Corps brut requis pour vérifier la signature Wave, même principe que
// api/whatsapp/webhook.ts avec Twilio. Format d'événement vérifié le 2026-08-11 contre
// https://docs.wave.com/webhook (accessible publiquement, sans compte Wave Business).
export const config = {
  api: { bodyParser: false },
}

// Le paiement confirmé est la SEULE source de vérité qui déclenche la création d'une
// demande — jamais une déclaration de la patiente dans le chat WhatsApp (voir
// api/_lib/systemPrompt.ts). Ce webhook doit rester idempotent : Wave peut retenter
// l'envoi d'un même événement.

// Types d'événements réels (vérifiés le 2026-08-11 contre https://docs.wave.com/webhook) :
// "checkout.session.completed" et "checkout.session.payment_failed" — pas de troisième
// type pour une session expirée à ce jour côté Wave.
interface WaveWebhookPayload {
  type?: 'checkout.session.completed' | 'checkout.session.payment_failed' | string
  data?: {
    id?: string
    client_reference?: string
  }
}

async function readRawBody(req: VercelRequest): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).end()
    return
  }

  const rawBody = await readRawBody(req)
  const signature = req.headers['wave-signature']

  if (!verifyWaveWebhookSignature(rawBody, typeof signature === 'string' ? signature : undefined)) {
    console.error('[wave/webhook] signature invalide')
    res.status(401).end()
    return
  }

  let payload: WaveWebhookPayload
  try {
    payload = JSON.parse(rawBody)
  } catch {
    res.status(400).end()
    return
  }

  try {
    await processEvent(payload)
  } catch (err) {
    console.error('[wave/webhook] échec traitement événement', err)
  }
  res.status(200).end()
}

async function processEvent(payload: WaveWebhookPayload): Promise<void> {
  const sessionId = payload.data?.id
  const paiementId = payload.data?.client_reference
  if (!paiementId) return // événement inexploitable, rien à faire

  const { data: paiement, error } = await supabaseAdmin
    .from('paiements_patientes')
    .select('id, tel, service, montant, statut, motif, demande_id')
    .eq('id', paiementId)
    .maybeSingle()

  if (error || !paiement) {
    console.error('[wave/webhook] paiement introuvable', paiementId, error)
    return
  }

  // Idempotence : un état déjà terminal n'est jamais retraité.
  if (paiement.statut !== 'en_attente') return

  if (sessionId) {
    await supabaseAdmin.from('paiements_patientes').update({ wave_session_id: sessionId }).eq('id', paiementId).is('wave_session_id', null)
  }

  if (payload.type === 'checkout.session.completed') {
    await confirmerPaiement(paiement)
  } else if (payload.type === 'checkout.session.payment_failed') {
    await supabaseAdmin.from('paiements_patientes').update({ statut: 'echoue' }).eq('id', paiementId)
    await sendWhatsappMessage(
      paiement.tel,
      "Le paiement n'a pas abouti 💜 Pas de souci, écris-nous à nouveau quand tu veux réessayer.",
    )
  }
}

async function confirmerPaiement(paiement: {
  id: string
  tel: string
  service: 'conseil' | 'ecoute' | 'echange'
  motif: string | null
}): Promise<void> {
  const botUserId = process.env.WHATSAPP_BOT_USER_ID
  if (!botUserId) throw new Error('WHATSAPP_BOT_USER_ID manquant')

  const { data: demande, error: demandeError } = await supabaseAdmin
    .from('demandes')
    .insert({
      tel: paiement.tel,
      type: 'nouvelle_demande',
      canal: 'whatsapp',
      heure_arrivee_patiente: new Date().toISOString(),
      message_patiente: paiement.motif,
      service_type: paiement.service,
      paiement_patiente_id: paiement.id,
      created_by: botUserId,
    })
    .select('id')
    .single()

  if (demandeError || !demande) {
    console.error('[wave/webhook] échec création demande après paiement', demandeError)
    throw new Error(demandeError?.message ?? 'création de la demande échouée')
  }

  await supabaseAdmin
    .from('paiements_patientes')
    .update({ statut: 'paye', confirmed_at: new Date().toISOString(), demande_id: demande.id })
    .eq('id', paiement.id)

  await notifyNouvelleDemande(demande.id as string, false)

  // Aligne l'état de la conversation WhatsApp (si elle existe) sur la demande créée —
  // évite que le bot tente de reproposer une mise en relation si la patiente réécrit.
  await supabaseAdmin.from('whatsapp_conversations').update({ demande_id: demande.id }).eq('tel', paiement.tel)

  await sendWhatsappMessage(
    paiement.tel,
    'Paiement confirmé 💜 Merci de ta confiance. Une sage-femme va te rappeler très bientôt.',
  )
}
