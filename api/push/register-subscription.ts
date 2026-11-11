import type { VercelRequest, VercelResponse } from '@vercel/node'
import { supabaseAdmin } from '../_lib/supabaseAdmin'

// Enregistre un abonnement push côté serveur plutôt que par upsert direct du client
// (Sophietall, 2026-08-28) : un même endpoint (= un même appareil/navigateur) peut avoir
// appartenu à un autre compte auparavant (test, changement d'utilisatrice sur le même
// téléphone...) — dans ce cas la policy RLS "push_subscriptions_own_update" bloque l'upsert
// côté client (erreur Postgres 42501, "new row violates row-level security policy"), sans
// aucun moyen de la contourner avec la clé anon. Le service_role n'est pas soumis à RLS et
// peut donc réassigner proprement l'abonnement au bon compte.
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

  const { endpoint, p256dh, authKey } = req.body ?? {}
  if (typeof endpoint !== 'string' || !endpoint || typeof p256dh !== 'string' || typeof authKey !== 'string') {
    res.status(400).json({ error: 'endpoint, p256dh, authKey requis' })
    return
  }

  try {
    // Supprime l'éventuel ancien propriétaire de cet endpoint avant de réinsérer — un
    // endpoint push est intrinsèquement lié à UN appareil/navigateur, jamais à plusieurs
    // comptes en même temps.
    await supabaseAdmin.from('push_subscriptions').delete().eq('endpoint', endpoint)
    const { error } = await supabaseAdmin.from('push_subscriptions').insert({
      user_id: userData.user.id,
      endpoint,
      p256dh,
      auth_key: authKey,
    })
    if (error) throw error
  } catch (err) {
    console.error('[push/register-subscription] échec', err)
    res.status(500).json({ error: 'échec enregistrement abonnement' })
    return
  }

  res.status(200).json({ ok: true })
}
