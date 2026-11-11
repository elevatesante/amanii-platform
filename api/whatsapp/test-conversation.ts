import type { VercelRequest, VercelResponse } from '@vercel/node'
import { supabaseAdmin } from '../_lib/supabaseAdmin'
import { loadOrCreateConversation, runClaudeTurn } from './webhook'

// Point de test SANS Twilio/Meta : exécute la vraie logique de conversation (Claude +
// création de demande en base), pour vérifier le flux bout en bout pendant que le
// compte WhatsApp Business est bloqué en vérification. Protégé par un secret partagé
// (BOT_SIM_SECRET) — jamais déployé sur `main`/production, uniquement sur les previews
// de test. Ne passe jamais par Twilio (pas d'envoi réel de message).
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'POST uniquement' })
    return
  }

  const expectedSecret = process.env.BOT_SIM_SECRET
  const providedSecret = req.headers['x-test-secret']
  if (!expectedSecret || providedSecret !== expectedSecret) {
    res.status(401).json({ error: 'non autorisé' })
    return
  }

  const { tel, message } = (req.body ?? {}) as { tel?: string; message?: string }
  if (!tel || !message) {
    res.status(400).json({ error: 'tel et message requis' })
    return
  }

  try {
    const conversation = await loadOrCreateConversation(tel)
    const messages = [...conversation.messages, { role: 'user' as const, content: message }]

    const { replyText, updatedMessages, createdDemandeId, createdPaiementId } = await runClaudeTurn(
      messages,
      tel,
      conversation.demande_id,
      conversation.paiement_patiente_id,
    )

    const nouveauStatut =
      createdDemandeId || createdPaiementId
        ? 'a_prendre_en_charge'
        : conversation.statut === 'terminee'
          ? 'bot'
          : conversation.statut

    await supabaseAdmin
      .from('whatsapp_conversations')
      .update({
        messages: updatedMessages,
        demande_id: createdDemandeId ?? conversation.demande_id,
        paiement_patiente_id: createdPaiementId ?? conversation.paiement_patiente_id,
        statut: nouveauStatut,
        updated_at: new Date().toISOString(),
      })
      .eq('tel', tel)

    res.status(200).json({ reply: replyText, demandeId: createdDemandeId, paiementId: createdPaiementId })
  } catch (err) {
    console.error('[whatsapp/test-conversation] erreur', err)
    res.status(500).json({ error: err instanceof Error ? err.message : 'erreur inconnue' })
  }
}
