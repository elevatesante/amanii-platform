import type { VercelRequest, VercelResponse } from '@vercel/node'
import { supabaseAdmin } from '../_lib/supabaseAdmin'
import { sendWhatsappMessage } from '../_lib/whatsapp'
import { runClaudeTurn, corrigerPhraseSageFemmeInterdite, retirerPromesseTransmission, type StatutConversation } from './webhook'

// Bug découvert le 2026-09-17 : « Rendre la main » (useRendreAuBot) ne faisait que
// repasser whatsapp_conversations.statut à 'bot' côté client — si la patiente avait
// écrit pendant la prise en main (message enregistré mais jamais transmis à Claude, par
// design : voir processIncoming/webhook.ts), rien ne relançait jamais de réponse tant
// qu'elle n'envoyait pas un TOUT nouveau message. La conversation restait bloquée en
// silence, indéfiniment. Ce endpoint remplace l'update client direct : si le dernier
// message est de la patiente sans réponse, on relance immédiatement un tour Claude
// (même logique que processIncoming) avant de rendre la main.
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

  const { tel } = req.body as { tel?: string }
  if (!tel) {
    res.status(400).json({ error: 'tel requis' })
    return
  }

  const { data: conversation, error: convError } = await supabaseAdmin
    .from('whatsapp_conversations')
    .select('messages, demande_id, paiement_patiente_id, statut, numero_confirmation_demandee')
    .eq('tel', tel)
    .maybeSingle()

  if (convError || !conversation) {
    res.status(404).json({ error: 'Conversation introuvable' })
    return
  }

  const messages = (conversation.messages ?? []) as Array<{ role: 'user' | 'assistant'; content: unknown }>
  const dernierMessage = messages[messages.length - 1]
  const reponseEnAttente = dernierMessage?.role === 'user'

  if (!reponseEnAttente) {
    await supabaseAdmin
      .from('whatsapp_conversations')
      .update({ statut: 'bot', assignee_id: null, assigned_at: null, notifie_a_prendre_en_charge_at: null })
      .eq('tel', tel)
    res.status(200).json({ ok: true, relance: false })
    return
  }

  try {
    const { replyText, updatedMessages, createdDemandeId, createdPaiementId, numeroConfirmationDemandee, avisTransmis } = await runClaudeTurn(
      messages as never,
      tel,
      conversation.demande_id as string | null,
      conversation.paiement_patiente_id as string | null,
      conversation.numero_confirmation_demandee as boolean,
    )

    const nouveauStatut: StatutConversation = createdDemandeId || createdPaiementId ? 'a_prendre_en_charge' : 'bot'

    await supabaseAdmin
      .from('whatsapp_conversations')
      .update({
        messages: updatedMessages,
        demande_id: createdDemandeId ?? conversation.demande_id,
        paiement_patiente_id: createdPaiementId ?? conversation.paiement_patiente_id,
        numero_confirmation_demandee: numeroConfirmationDemandee,
        statut: nouveauStatut,
        assignee_id: null,
        assigned_at: null,
        notifie_a_prendre_en_charge_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq('tel', tel)

    await sendWhatsappMessage(tel, await corrigerPhraseSageFemmeInterdite(retirerPromesseTransmission(avisTransmis, replyText), tel))

    res.status(200).json({ ok: true, relance: true })
  } catch (err) {
    console.error('[whatsapp/rendre-la-main] échec relance Claude', err)
    // Même en cas d'échec de la relance, on rend la main : mieux vaut laisser la main au
    // bot pour le prochain message que de la laisser bloquée sur l'ancien assignee.
    await supabaseAdmin
      .from('whatsapp_conversations')
      .update({ statut: 'bot', assignee_id: null, assigned_at: null, notifie_a_prendre_en_charge_at: null })
      .eq('tel', tel)
    res.status(502).json({ error: "La relance du bot a échoué, mais la main a été rendue." })
  }
}
