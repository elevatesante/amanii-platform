import type { VercelRequest, VercelResponse } from '@vercel/node'
import { notifierApresConsultation } from '../_lib/postConsultation'

// Appelé (fire-and-forget) par le navigateur de la SF juste après la soumission réussie
// du rapport (src/features/sf/hooks/useReportForm.ts). Recharge tout côté serveur plutôt
// que de faire confiance à des données envoyées par le client.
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

  // On attend la fin complète avant de répondre : sur le runtime serverless de
  // Vercel, du code exécuté après res.end() n'a aucune garantie de continuer à
  // tourner. Le fetch() côté SF n'attend de toute façon pas cette réponse.
  try {
    await notifierApresConsultation(teleconseilId)
  } catch (err) {
    console.error('[whatsapp/notify-post-consultation] échec', err)
  }
  res.status(202).end()
}
