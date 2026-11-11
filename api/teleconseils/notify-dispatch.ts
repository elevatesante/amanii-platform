import type { VercelRequest, VercelResponse } from '@vercel/node'
import { supabaseAdmin } from '../_lib/supabaseAdmin'
import { sendPushToUser } from '../_lib/pushNotifications'

// Appelé (fire-and-forget) par le navigateur de la coordinatrice juste après l'attribution
// d'une demande à une sage-femme (src/features/coordination/hooks/useDispatcherSf.ts) OU
// d'un suivi (src/features/coordination/hooks/useAttribuerSuivi.ts — même endpoint, le
// téléconseil créé dans les deux cas se retrouve de la même façon). La SF n'a aucune
// visibilité sur une demande tant qu'elle ne lui est pas attribuée — contrairement à la
// CC/l'admin, elle n'est donc notifiée qu'à ce moment-là, pas à la création brute de la
// demande. L'id du téléconseil créé n'est pas renvoyé par la mutation côté client — on le
// retrouve ici via demande_id + sf_id + statut en_attente_sf.
//
// Ne notifie pas CC/admin ici (tranché par Sophietall le 2026-08-28) : c'est elle-même qui
// vient de faire l'attribution, une notification pour sa propre action n'a aucun sens (même
// raison que dans api/demandes/notify-new.ts).
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).end()
    return
  }

  const demandeId = req.body?.demande_id
  const sfId = req.body?.sf_id
  if (typeof demandeId !== 'string' || !demandeId || typeof sfId !== 'string' || !sfId) {
    res.status(400).json({ error: 'demande_id et sf_id requis' })
    return
  }

  try {
    const { data: teleconseil, error } = await supabaseAdmin
      .from('teleconseils')
      .select('id')
      .eq('demande_id', demandeId)
      .eq('sf_id', sfId)
      .eq('statut', 'en_attente_sf')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error || !teleconseil) throw new Error(error?.message ?? 'téléconseil introuvable')

    await sendPushToUser(sfId, {
      title: 'Nouvelle demande',
      body: 'Coucou ma sage 💜 Une demande vient de t\'être attribuée.',
      url: `/sf/teleconseils?teleconseil=${teleconseil.id}`,
    })
  } catch (err) {
    console.error('[teleconseils/notify-dispatch] échec', err)
  }
  res.status(202).end()
}
