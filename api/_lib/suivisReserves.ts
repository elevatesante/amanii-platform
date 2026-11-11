import { supabaseAdmin } from './supabaseAdmin'
import { sendPushToUser } from './pushNotifications'
import { creneauActuel } from './dispatch'

const DELAI_ACCEPTATION_MS = 15 * 60 * 1000
const RATTRAPAGE_JOURS = 3 // une réservation manquée (pas de dispo ce jour-là) reste tentée 3 jours

// Attribution automatique des suivis réservés (Sophietall, 2026-10-19) : la coordinatrice
// réserve le suivi sur la prochaine dispo de la sage-femme initiale (rappel_prevu_le +
// sf_prevue_id, migration 081). Le jour venu, dès que la sage-femme est sur un créneau où
// elle s'est déclarée dispo, le rappel lui est envoyé comme une attribution manuelle
// (useAttribuerSuivi.ts). Si elle n'a pas de dispo ce jour-là, rien ne part : le suivi reste
// visible « à envoyer » sur la page Suivi.
export async function attribuerSuivisReserves(): Promise<void> {
  const creneau = creneauActuel()
  if (!creneau) return

  const aujourdHui = new Date().toISOString().slice(0, 10)
  const depuis = new Date(Date.now() - RATTRAPAGE_JOURS * 86_400_000).toISOString().slice(0, 10)
  const { data: suivis, error } = await supabaseAdmin
    .from('suivis')
    .select('id, tel, sf_prevue_id')
    .eq('statut', 'a_attribuer')
    .not('sf_prevue_id', 'is', null)
    .lte('rappel_prevu_le', aujourdHui)
    .gte('rappel_prevu_le', depuis)
  if (error || !suivis?.length) {
    if (error) console.error('[suivisReserves] échec lecture', error)
    return
  }

  for (const suivi of suivis as { id: string; tel: string; sf_prevue_id: string }[]) {
    const { data: sf } = await supabaseAdmin
      .from('users')
      .select('id, actif, indisponible, disponibilites!sf_id(date, creneau)')
      .eq('id', suivi.sf_prevue_id)
      .maybeSingle()
    const dispos = ((sf?.disponibilites ?? []) as Array<{ date: string; creneau: string }>)
    const dispoMaintenant = sf?.actif && !sf.indisponible && dispos.some((d) => d.date === aujourdHui && d.creneau === creneau)
    if (!dispoMaintenant) continue

    // Verrou : un seul passage du cron peut prendre ce suivi.
    const { data: pris } = await supabaseAdmin
      .from('suivis')
      .update({ statut: 'attribue', sf_assignee_id: suivi.sf_prevue_id, updated_at: new Date().toISOString() })
      .eq('id', suivi.id)
      .eq('statut', 'a_attribuer')
      .select('id')
    if (!pris?.length) continue

    try {
      const { data: demande, error: errDemande } = await supabaseAdmin
        .from('demandes')
        .insert({
          tel: suivi.tel,
          type: 'suivi',
          canal: 'whatsapp',
          heure_arrivee_patiente: new Date().toISOString(),
          sf_assignee_id: suivi.sf_prevue_id,
          statut: 'en_attente_sf',
        })
        .select('id')
        .single()
      if (errDemande) throw errDemande

      const { data: teleconseil, error: errTele } = await supabaseAdmin
        .from('teleconseils')
        .insert({
          demande_id: demande.id,
          sf_id: suivi.sf_prevue_id,
          statut: 'en_attente_sf',
          ordre_dispatch: 1,
          heure_expiration: new Date(Date.now() + DELAI_ACCEPTATION_MS).toISOString(),
          message_patiente: null,
        })
        .select('id')
        .single()
      if (errTele) throw errTele

      await supabaseAdmin.from('suivis').update({ teleconseil_id: teleconseil.id }).eq('id', suivi.id)
      await sendPushToUser(suivi.sf_prevue_id, {
        title: 'Suivi à faire',
        body: "Coucou ma sage 💜 C'est le jour du suivi de ta patiente, il t'attend dans l'appli.",
        url: `/sf/teleconseils?teleconseil=${teleconseil.id}`,
      })
    } catch (err) {
      console.error('[suivisReserves] échec attribution', suivi.id, err)
      await supabaseAdmin
        .from('suivis')
        .update({ statut: 'a_attribuer', sf_assignee_id: null, updated_at: new Date().toISOString() })
        .eq('id', suivi.id)
    }
  }
}
