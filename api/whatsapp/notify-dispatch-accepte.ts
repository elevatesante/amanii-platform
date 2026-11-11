import type { VercelRequest, VercelResponse } from '@vercel/node'
import { supabaseAdmin } from '../_lib/supabaseAdmin'
import { sendWhatsappMessageJournalise as sendWhatsappMessage } from '../_lib/whatsapp'

// Appelé (fire-and-forget) par le navigateur de la SF juste après avoir accepté un
// téléconseil (src/features/sf/hooks/useTeleconseilActions.ts::useAcceptTeleconseil).
// Jusqu'ici la patiente n'apprenait jamais qui allait l'appeler (demande de Sophietall,
// 2026-08-21) — utile aussi pour qu'elle puisse redemander "la même sage-femme que la
// dernière fois" plus tard (voir chercher_disponibilite_sage_femme, api/whatsapp/webhook.ts).
// Se redéclenche naturellement en cas de réattribution (la coordinatrice annule
// l'acceptation via useArreterDispatch, une autre SF accepte ensuite) — pas de logique de
// "correction" séparée à écrire, le même message part simplement une seconde fois avec le
// nouveau prénom.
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
    await notifierDispatchAccepte(teleconseilId)
  } catch (err) {
    console.error('[whatsapp/notify-dispatch-accepte] échec', err)
  }
  res.status(202).end()
}

async function notifierDispatchAccepte(teleconseilId: string): Promise<void> {
  const { data: teleconseil, error: teleconseilError } = await supabaseAdmin
    .from('teleconseils')
    .select('demande_id, sf_id')
    .eq('id', teleconseilId)
    .single()
  if (teleconseilError || !teleconseil?.demande_id || !teleconseil?.sf_id) {
    throw new Error(teleconseilError?.message ?? 'téléconseil introuvable')
  }

  const { data: demande, error: demandeError } = await supabaseAdmin
    .from('demandes')
    .select('tel, canal, type')
    .eq('id', teleconseil.demande_id)
    .single()
  if (demandeError || !demande) throw new Error(demandeError?.message ?? 'demande introuvable')

  // N'a de sens que pour les patientes contactées via WhatsApp (même règle que les autres
  // notifications de ce dossier).
  if (demande.canal !== 'whatsapp') return

  const { data: sf, error: sfError } = await supabaseAdmin
    .from('users')
    .select('prenom, nom')
    .eq('id', teleconseil.sf_id)
    .single()
  if (sfError || !sf?.prenom) throw new Error(sfError?.message ?? 'sage-femme introuvable')

  // Côté patiente, une sage-femme est toujours désignée par son NOM de famille (« la sage
  // N'guessan »), jamais par son prénom : ce sont des professionnelles, pas des amies
  // (Sophietall, 2026-10-13). Le modèle WhatsApp approuvé dit « La sage-femme {{1}} ».
  const nomComplet = sf.nom?.trim() || sf.prenom
  await sendWhatsappMessage(
    demande.tel as string,
    `C'est noté 💜 La sage-femme ${nomComplet} va t'appeler très bientôt.`,
    // Suivi demandé par la sage-femme lors d'une consultation précédente : message dédié.
    { cle: demande.type === 'suivi' ? 'suivi_sf_confirmee' : 'sf_confirmee', variables: { 1: nomComplet } },
  )
}
