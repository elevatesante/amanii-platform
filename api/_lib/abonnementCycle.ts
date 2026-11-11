import { supabaseAdmin } from './supabaseAdmin'
import { sendWhatsappMessageJournalise as sendWhatsappMessage } from './whatsapp'
import { obtenirEstimationCycle } from './cycles'

// Abonnement au compagnon de cycle (Sophietall avec John/PM, 2026-09-24 — migration 072) :
// gratuit les 2 premiers mois de suivi de chaque patiente, puis 500 F / mois ou 1 200 F /
// 3 mois. 7 jours avant l'échéance : résumé de son cycle + tarifs ; à l'échéance sans
// paiement : rappels en pause (historique et bot gardés) + résumé à conserver. Numéros hors
// Côte d'Ivoire : aucun moyen d'encaisser, compagnon gratuit sans limite.

export type StatutAbonnement = 'essai' | 'actif' | 'pause' | 'gratuit' | 'aucun'

interface AbonnementRow {
  tel: string
  debut_essai: string
  fin_essai: string
  actif_jusqua: string | null
  prevenue_j7_at: string | null
  pause_notifiee_at: string | null
}

const JOUR_MS = 24 * 60 * 60 * 1000

function estIvoirien(tel: string): boolean {
  // normalizeWhatsappTel : numéro local (0XXXXXXXXX) pour la Côte d'Ivoire, "+…" sinon.
  return !tel.startsWith('+')
}

function echeance(a: AbonnementRow): Date {
  const fin = new Date(a.fin_essai).getTime()
  const paye = a.actif_jusqua ? new Date(a.actif_jusqua).getTime() : 0
  return new Date(Math.max(fin, paye))
}

function dateCourte(d: Date | string): string {
  const date = typeof d === 'string' ? new Date(`${d.slice(0, 10)}T00:00:00Z`) : d
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' })
}

// Crée l'abonnement au premier cycle enregistré (appelé par demarrer_suivi_cycle).
export async function assurerAbonnement(tel: string): Promise<void> {
  const maintenant = new Date()
  const finEssai = new Date(maintenant)
  finEssai.setUTCMonth(finEssai.getUTCMonth() + 2)
  await supabaseAdmin
    .from('abonnements_cycle')
    .upsert(
      { tel, debut_essai: maintenant.toISOString(), fin_essai: finEssai.toISOString() },
      { onConflict: 'tel', ignoreDuplicates: true },
    )
}

export async function statutAbonnement(tel: string): Promise<{ statut: StatutAbonnement; echeance: Date | null }> {
  if (!estIvoirien(tel)) return { statut: 'gratuit', echeance: null }
  const { data } = await supabaseAdmin.from('abonnements_cycle').select('*').eq('tel', tel).maybeSingle()
  if (!data) return { statut: 'aucun', echeance: null }
  const a = data as AbonnementRow
  const fin = echeance(a)
  if (fin.getTime() <= Date.now()) return { statut: 'pause', echeance: fin }
  return { statut: a.actif_jusqua && new Date(a.actif_jusqua) > new Date(a.fin_essai) ? 'actif' : 'essai', echeance: fin }
}

// Contexte ajouté au prompt du bot à chaque message d'une patiente qui suit son cycle.
export async function contexteAbonnementPourClaude(tel: string): Promise<string | null> {
  const { statut, echeance: fin } = await statutAbonnement(tel)
  if (statut === 'aucun') return null
  if (statut === 'gratuit') return 'Suivi du cycle : gratuit pour cette patiente (numéro hors Côte d\'Ivoire). Ne parle jamais de prix ni d\'abonnement.'
  if (statut === 'pause') {
    return `Suivi du cycle : EN PAUSE depuis le ${dateCourte(fin!)} (période gratuite ou payée terminée, pas de renouvellement). Ses rappels ne partent plus. Tu peux toujours discuter avec elle et enregistrer ses dates (logger_cycle, terminer_regles), et lui donner son estimation si elle la demande. Rappelle-lui une seule fois, simplement, qu'elle peut réactiver ses rappels pour 500 F par mois ou 1 200 F pour 3 mois.`
  }
  const libelle = statut === 'essai' ? 'période gratuite' : 'abonnement payé'
  return `Suivi du cycle : actif (${libelle}) jusqu'au ${dateCourte(fin!)}. Ne parle de prix que si elle pose la question.`
}

// Résumé en une ligne (une variable de modèle WhatsApp ne peut pas contenir de retour à la
// ligne, règle Meta).
export async function resumeCycle(tel: string): Promise<string | null> {
  const estimation = await obtenirEstimationCycle(tel)
  if (!estimation) return null
  const morceaux = [
    `cycle d'environ ${estimation.dureeCycleMoyenneJours} jours`,
    `règles d'environ ${estimation.dureeReglesMoyenneJours} jours`,
    `prochaines règles autour du ${dateCourte(estimation.prochaineDateEstimee)}`,
    `période fertile autour du ${dateCourte(estimation.fenetreFertiliteDebut)} au ${dateCourte(estimation.fenetreFertiliteFin)}`,
  ]
  const { data: profil } = await supabaseAdmin.from('cycles_profil').select('douleur, autres_symptomes').eq('tel', tel).maybeSingle()
  const symptomes = [profil?.douleur, ...((profil?.autres_symptomes as string[] | null) ?? [])]
    .filter((s): s is string => !!s && !/^(aucun|aucune|non|rien)/i.test(s))
  if (symptomes.length > 0) morceaux.push(`à surveiller : ${symptomes.join(', ')}`)
  return morceaux.join(' · ')
}

// Rappels de cycle : uniquement pendant l'essai ou une période payée (ou toujours, hors
// Côte d'Ivoire). Utilisé par le cron avant chaque rappel.
export async function rappelsAutorises(tel: string): Promise<boolean> {
  const { statut } = await statutAbonnement(tel)
  return statut !== 'pause'
}

// Cron (check-delais, toutes les 5 min) : message J-7 et message de mise en pause.
export async function traiterAbonnementsCycle(): Promise<void> {
  const heure = new Date().getUTCHours() // Abidjan = UTC+0
  if (heure < 9 || heure >= 20) return

  const { data, error } = await supabaseAdmin.from('abonnements_cycle').select('*')
  if (error || !data) {
    if (error) console.error('[abonnementCycle] lecture impossible', error)
    return
  }

  for (const a of data as AbonnementRow[]) {
    if (!estIvoirien(a.tel)) continue
    // Respect du STOP : une patiente qui a refusé les messages proactifs n'en reçoit aucun.
    const { data: consentement } = await supabaseAdmin
      .from('cycles_journal')
      .select('rappels_actives')
      .eq('tel', a.tel)
      .not('rappels_actives', 'is', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (consentement?.rappels_actives === false) continue

    const fin = echeance(a)
    const maintenant = Date.now()
    try {
      if (!a.prevenue_j7_at && maintenant >= fin.getTime() - 7 * JOUR_MS && maintenant < fin.getTime()) {
        const resume = (await resumeCycle(a.tel)) ?? 'pas encore assez de dates pour un résumé'
        await sendWhatsappMessage(
          a.tel,
          `Petit point sur ton cycle 💜\n\nTon résumé : ${resume}.\n\nTon suivi se termine le ${dateCourte(fin)}. Pour continuer à recevoir tes rappels, c'est 500 F par mois ou 1 200 F pour 3 mois : réponds-moi « je continue » et je t'envoie le lien.`,
          { cle: 'cycle_fin_j7', variables: { 1: resume, 2: dateCourte(fin) } },
        )
        await supabaseAdmin.from('abonnements_cycle').update({ prevenue_j7_at: new Date().toISOString() }).eq('tel', a.tel)
      } else if (!a.pause_notifiee_at && maintenant >= fin.getTime()) {
        const resume = (await resumeCycle(a.tel)) ?? 'pas encore assez de dates pour un résumé'
        await sendWhatsappMessage(
          a.tel,
          `Ta période de suivi est terminée 💜 Voici ton résumé à garder : ${resume}.\n\nFais une capture ou note la date de tes prochaines règles pour te préparer chaque mois. Tes rappels sont en pause : écris « je continue » quand tu veux les relancer (500 F par mois ou 1 200 F pour 3 mois).`,
          { cle: 'cycle_pause', variables: { 1: resume } },
        )
        await supabaseAdmin.from('abonnements_cycle').update({ pause_notifiee_at: new Date().toISOString() }).eq('tel', a.tel)
      }
    } catch (err) {
      console.error('[abonnementCycle] envoi impossible', a.tel, err)
    }
  }
}

function trancheAge(age: number | null): string | null {
  if (age == null) return null
  if (age < 18) return '<18'
  if (age < 25) return '18-24'
  if (age < 35) return '25-34'
  return '35+'
}

// Suppression (à la demande de la patiente) ou anonymisation (12 mois sans aucun message) :
// on ne garde qu'une ligne de statistiques sans numéro, sans texte libre ni date exacte, et
// sans aucune table de correspondance avec la patiente. Les consultations (demandes,
// rapports) ne sont pas concernées : ce sont des dossiers de soin et de comptabilité.
export async function anonymiserDonneesCycle(tel: string, motif: 'demande_patiente' | 'inactivite_12_mois'): Promise<void> {
  const [estimation, { data: profil }, { data: abonnement }] = await Promise.all([
    obtenirEstimationCycle(tel),
    supabaseAdmin.from('cycles_profil').select('age, regularite, flux, douleur, autres_symptomes').eq('tel', tel).maybeSingle(),
    supabaseAdmin.from('abonnements_cycle').select('debut_essai').eq('tel', tel).maybeSingle(),
  ])

  if (estimation || profil) {
    await supabaseAdmin.from('cycles_stats_anonymes').insert({
      tranche_age: trancheAge((profil?.age as number | null) ?? null),
      duree_cycle_jours: estimation?.dureeCycleMoyenneJours ?? null,
      duree_regles_jours: estimation?.dureeReglesMoyenneJours ?? null,
      nb_cycles: estimation?.nombreCyclesEnregistres ?? null,
      regularite: profil?.regularite ?? null,
      flux: profil?.flux ?? null,
      douleur: profil?.douleur ?? null,
      autres_symptomes: profil?.autres_symptomes ?? null,
      mois_debut_suivi: (abonnement?.debut_essai as string | undefined)?.slice(0, 7) ?? null,
      motif,
    })
  }

  await Promise.all([
    supabaseAdmin.from('cycles_rappels_envoyes').delete().eq('tel', tel),
    supabaseAdmin.from('cycles_journal').delete().eq('tel', tel),
    supabaseAdmin.from('cycles_profil').delete().eq('tel', tel),
    supabaseAdmin.from('abonnements_cycle').delete().eq('tel', tel),
  ])
  // La conversation elle-même (textes libres) : effacée, la patiente repart de zéro.
  await supabaseAdmin
    .from('whatsapp_conversations')
    .update({ messages: [], source: null, campagne: null, updated_at: new Date().toISOString() })
    .eq('tel', tel)
}

// Une fois par jour (vers 3 h) : anonymise les suivis sans aucun message depuis 12 mois.
export async function anonymiserInactifs(): Promise<void> {
  const maintenant = new Date()
  if (maintenant.getUTCHours() !== 3 || maintenant.getUTCMinutes() >= 5) return
  const seuil = new Date(maintenant.getTime() - 365 * JOUR_MS).toISOString()

  const { data: abonnements } = await supabaseAdmin.from('abonnements_cycle').select('tel')
  for (const { tel } of (abonnements ?? []) as { tel: string }[]) {
    const { data: conversation } = await supabaseAdmin.from('whatsapp_conversations').select('updated_at').eq('tel', tel).maybeSingle()
    const { data: dernierCycle } = await supabaseAdmin
      .from('cycles_journal')
      .select('created_at')
      .eq('tel', tel)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    const derniere = [conversation?.updated_at, dernierCycle?.created_at].filter(Boolean).sort().pop()
    if (derniere && derniere < seuil) await anonymiserDonneesCycle(tel, 'inactivite_12_mois')
  }
}
