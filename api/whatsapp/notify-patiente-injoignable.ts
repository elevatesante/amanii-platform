import type { VercelRequest, VercelResponse } from '@vercel/node'
import { supabaseAdmin } from '../_lib/supabaseAdmin'
import { sendWhatsappMessageJournalise as sendWhatsappMessage } from '../_lib/whatsapp'

// Appelé (fire-and-forget) par le navigateur de la SF juste après avoir signalé
// "patiente ne répond pas" (src/features/sf/hooks/useTeleconseilActions.ts,
// signaler_patiente_ne_repond_pas, migration 061). Message ACTIF (Sophietall, 2026-09-17,
// avant le lancement) — pas juste "dis-nous quand tu es dispo" : on demande une réponse
// immédiate, captée par api/whatsapp/webhook.ts::traiterReponsePatienteRelanceSf pendant
// les 15 minutes où la demande reste dans la file de cette SF (au-delà, le cron
// check-delais.ts::verifierAttenteReponsePatiente libère la demande vers la file générale).
// Même principe que notify-post-consultation.ts : tout est rechargé côté serveur, jamais
// fait confiance à ce qu'envoie le client.
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).end()
    return
  }

  const teleconseilId = req.body?.teleconseil_id
  if (typeof teleconseilId !== 'string' || !teleconseilId) {
    res.status(400).json({ error: 'teleconseil_id requis' })
    return
  }

  try {
    await notifierPatienteInjoignable(teleconseilId)
  } catch (err) {
    console.error('[whatsapp/notify-patiente-injoignable] échec', err)
  }
  res.status(202).end()
}

async function notifierPatienteInjoignable(teleconseilId: string): Promise<void> {
  const { data: teleconseil, error: teleconseilError } = await supabaseAdmin
    .from('teleconseils')
    .select('demande_id')
    .eq('id', teleconseilId)
    .single()
  if (teleconseilError || !teleconseil?.demande_id) {
    throw new Error(teleconseilError?.message ?? 'téléconseil introuvable')
  }

  const { data: demande, error: demandeError } = await supabaseAdmin
    .from('demandes')
    .select('tel, canal')
    .eq('id', teleconseil.demande_id)
    .single()
  if (demandeError || !demande) throw new Error(demandeError?.message ?? 'demande introuvable')

  // N'a de sens que pour les patientes contactées via WhatsApp (même règle que
  // notify-post-consultation.ts) — les autres canaux n'ont pas de conversation à reprendre.
  if (demande.canal !== 'whatsapp') return

  const tel = demande.tel as string

  await sendWhatsappMessage(
    tel,
    "La sage-femme vient d'essayer de t'appeler mais n'a pas réussi à te joindre 💜 Si tu es disponible là maintenant, réponds-moi et elle te rappelle tout de suite ! Sinon pas de souci, dis-nous quand tu seras dispo — nous sommes là de 8h à 23h en semaine, et de 9h à 23h le week-end 😊",
    { cle: 'patiente_injoignable' },
  )

  // Remet le bot en position d'accueillir sa réponse (au cas où la conversation avait été
  // laissée sur un statut de suivi humain qui bloquerait sinon toute réponse automatique),
  // et pose le marqueur que webhook.ts::traiterReponsePatienteRelanceSf va intercepter si
  // elle répond dans les 15 minutes (fenêtre posée par signaler_patiente_ne_repond_pas).
  await supabaseAdmin
    .from('whatsapp_conversations')
    .update({ statut: 'bot', verification_en_attente: 'patiente_relance_sf' })
    .eq('tel', tel)
}
