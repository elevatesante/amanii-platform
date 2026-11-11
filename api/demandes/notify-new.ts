import type { VercelRequest, VercelResponse } from '@vercel/node'
import { sendPushToRoles } from '../_lib/pushNotifications'
import { supabaseAdmin } from '../_lib/supabaseAdmin'
import { sendWhatsappMessageJournalise as sendWhatsappMessage } from '../_lib/whatsapp'

// Appelé (fire-and-forget) par le navigateur de la coordinatrice juste après la création
// manuelle d'une demande (src/features/coordination/hooks/useCreerDemande.ts) — les demandes
// créées côté bot WhatsApp/Wave notifient déjà directement en serveur à serveur, sans passer
// par cette route (voir api/whatsapp/webhook.ts, api/wave/webhook.ts).
//
// Notifie seulement l'admin, pas la coordinatrice : une notification pour sa propre action
// n'a aucun sens (elle vient de créer la demande elle-même).
//
// Sert aussi, avec { paiement_id }, après la vérification manuelle d'un paiement Wave
// (migration 067, valider_paiement_manuel) : prévient la patiente sur WhatsApp. Regroupé
// ici plutôt que dans une nouvelle route, le plan Vercel Hobby étant limité à 12 fonctions.
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).end()
    return
  }

  if (typeof req.body?.paiement_id === 'string') {
    await notifierPatientePaiement(req, res, req.body.paiement_id)
    return
  }

  const demandeId = req.body?.demande_id
  const urgence = req.body?.urgence === true
  if (typeof demandeId !== 'string' || !demandeId) {
    res.status(400).json({ error: 'demande_id requis' })
    return
  }

  try {
    await sendPushToRoles(['admin'], {
      title: urgence ? '🚨 Urgence : consultation demandée' : '🚨 Consultation demandée',
      body: urgence
        ? "Une patiente a besoin d'une prise en charge prioritaire."
        : 'Une nouvelle demande vient d\'arriver.',
      url: `/admin/file-attente?demande=${demandeId}`,
    })
  } catch (err) {
    console.error('[demandes/notify-new] échec', err)
  }
  res.status(202).end()
}

async function notifierPatientePaiement(req: VercelRequest, res: VercelResponse, paiementId: string) {
  // Contrairement à la notification admin ci-dessus, cette branche envoie un message à une
  // patiente : réservée à la coordinatrice/l'admin connectée.
  const authHeader = req.headers.authorization
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null
  const { data: userData } = token ? await supabaseAdmin.auth.getUser(token) : { data: { user: null } }
  if (!userData.user) {
    res.status(401).json({ error: 'Non authentifié' })
    return
  }
  const { data: profil } = await supabaseAdmin.from('users').select('role').eq('id', userData.user.id).maybeSingle()
  if (!profil || !['admin', 'coordinatrice'].includes(profil.role as string)) {
    res.status(403).json({ error: 'Accès refusé' })
    return
  }

  const { data: paiement } = await supabaseAdmin
    .from('paiements_patientes')
    .select('id, tel, statut, service, patiente_notifiee_at')
    .eq('id', paiementId)
    .maybeSingle()
  // Idempotent : un seul message par paiement, et seulement une fois la décision prise.
  if (!paiement || paiement.patiente_notifiee_at || !['paye', 'echoue'].includes(paiement.statut as string)) {
    res.status(202).end()
    return
  }

  // Jamais "une sage-femme va t'appeler" à ce stade : aucune sage-femme n'a encore accepté
  // (le message avec son prénom part à l'acceptation, api/whatsapp/notify-dispatch-accepte.ts).
  // Abonnement au suivi du cycle (migration 072) : pas de sage-femme à chercher, on annonce
  // jusqu'à quand ses rappels sont actifs.
  const estAbonnement = String(paiement.service).startsWith('cycle_')
  let finAbonnement = ''
  if (estAbonnement && paiement.statut === 'paye') {
    const { data: abonnement } = await supabaseAdmin.from('abonnements_cycle').select('actif_jusqua').eq('tel', paiement.tel).maybeSingle()
    if (abonnement?.actif_jusqua) {
      finAbonnement = new Date(abonnement.actif_jusqua as string).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' })
    }
  }
  const message = paiement.statut !== 'paye'
    ? "On n'a pas retrouvé ton paiement 💜 Si tu as bien payé, écris-moi « c'est payé » avec le numéro Wave utilisé, et l'équipe revérifie."
    : estAbonnement
      ? `Paiement bien reçu, merci 💜 Tes rappels de cycle sont actifs jusqu'au ${finAbonnement || 'prochain renouvellement'}. Je te préviens avant tes prochaines règles et ta période fertile.`
      : 'Paiement bien reçu, merci 💜 On cherche une sage-femme disponible et on te revient très vite.'
  const modele = paiement.statut !== 'paye'
    ? { cle: 'paiement_introuvable' }
    : estAbonnement
      ? { cle: 'paiement_cycle_recu', variables: { 1: finAbonnement || 'prochain renouvellement' } }
      : { cle: 'paiement_recu' }

  try {
    await sendWhatsappMessage(paiement.tel as string, message, modele)
    await supabaseAdmin
      .from('paiements_patientes')
      .update({ patiente_notifiee_at: new Date().toISOString() })
      .eq('id', paiement.id)
  } catch (err) {
    console.error('[demandes/notify-new] échec message paiement', err)
  }
  res.status(202).end()
}
