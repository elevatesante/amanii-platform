import { supabaseAdmin } from './supabaseAdmin'
import { sendPushToUser } from './pushNotifications'

const DELAI_ACCEPTATION_MS = 15 * 60 * 1000

// Désactivé par défaut (Sophietall, 2026-09-19, juste après avoir demandé le feu vert
// initial) : les sages-femmes ne suivent pas encore assez leur appli, trop de manuel à ce
// stade pour compter sur des push automatiques sans supervision humaine — même principe
// que FREEMIUM_PAIEMENT_ACTIF (webhook.ts) ou CYCLE_RAPPELS_PROACTIFS_ACTIFS
// (cron/check-delais.ts) : le code reste prêt, rien ne se déclenche tant que ce n'est pas
// explicitement activé sur Vercel.
const DISPATCH_AUTOMATIQUE_ACTIF = process.env.DISPATCH_AUTOMATIQUE_ACTIF === 'true'

// Horaires d'ouverture Amanii réels : 8h-23h (voir api/_lib/systemPrompt.ts). Abidjan est
// en UTC+0 toute l'année — l'heure serveur Vercel (UTC) est directement l'heure locale.
export function creneauActuel(): 'matin' | 'apres_midi' | 'soir' | null {
  const heure = new Date().getUTCHours()
  if (heure >= 8 && heure < 12) return 'matin'
  if (heure >= 12 && heure < 17) return 'apres_midi'
  if (heure >= 17 && heure < 23) return 'soir'
  return null
}

interface UserDispoRow {
  id: string
  indisponible: boolean
  disponibilites: Array<{ date: string; creneau: string }> | null
}

// Diffuse une demande "à faire" à toutes les sages-femmes actives, non indisponibles, et
// disponibles sur le créneau en cours — première à accepter (accept_teleconseil, migration
// 062) l'obtient, les autres sont automatiquement annulées. Diffusion plutôt qu'un tirage
// séquentiel : avec seulement 14 SF connues, pas besoin d'un algorithme de round-robin
// (Sophietall, 2026-09-19, feu vert donné après l'audit du soir sur le vrai goulot
// d'étranglement du dispatch manuel). Idempotent — sûr à appeler plusieurs fois pour la
// même demande (au moment de sa création ET depuis le cron en filet de sécurité).
export async function dispatcherAutomatiquement(demandeId: string): Promise<number> {
  if (!DISPATCH_AUTOMATIQUE_ACTIF) return 0

  const { data: demande } = await supabaseAdmin
    .from('demandes')
    .select('id, statut, message_patiente')
    .eq('id', demandeId)
    .maybeSingle()
  if (!demande || demande.statut !== 'a_faire') return 0

  const { count: dejaEnCours } = await supabaseAdmin
    .from('teleconseils')
    .select('id', { count: 'exact', head: true })
    .eq('demande_id', demandeId)
    .eq('statut', 'en_attente_sf')
  if (dejaEnCours && dejaEnCours > 0) return 0

  const creneau = creneauActuel()
  if (!creneau) return 0 // hors horaires : la demande reste "à faire", rediffusée à la réouverture

  const today = new Date().toISOString().slice(0, 10)
  const { data: sfs } = await supabaseAdmin
    .from('users')
    .select('id, indisponible, disponibilites!sf_id(date, creneau)')
    .eq('role', 'sage_femme')
    .eq('actif', true)

  const candidats = ((sfs ?? []) as unknown as UserDispoRow[]).filter(sf => {
    if (sf.indisponible) return false
    return (sf.disponibilites ?? []).some(d => d.date === today && d.creneau === creneau)
  })
  if (candidats.length === 0) return 0

  const heureExpiration = new Date(Date.now() + DELAI_ACCEPTATION_MS).toISOString()
  const { error: insertError } = await supabaseAdmin.from('teleconseils').insert(
    candidats.map(sf => ({
      demande_id: demandeId,
      sf_id: sf.id,
      statut: 'en_attente_sf' as const,
      heure_expiration: heureExpiration,
      message_patiente: demande.message_patiente,
    })),
  )
  if (insertError) {
    console.error('[dispatch] échec insertion diffusion', insertError)
    return 0
  }

  await supabaseAdmin
    .from('demandes')
    .update({ statut: 'en_attente_sf', updated_at: new Date().toISOString() })
    .eq('id', demandeId)
    .eq('statut', 'a_faire')

  await Promise.all(
    candidats.map(sf =>
      sendPushToUser(sf.id, {
        title: 'Nouvelle demande',
        body: "Coucou ma sage 💜 Une nouvelle demande vient d'arriver, premier arrivé premier servi.",
        url: '/sf/teleconseils',
      }),
    ),
  )

  return candidats.length
}
