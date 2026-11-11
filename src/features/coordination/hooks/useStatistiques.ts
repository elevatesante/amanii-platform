import { useQuery } from '@tanstack/react-query'
import { differenceInMinutes, parseISO, startOfWeek, format, getDay, getHours } from 'date-fns'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'
import type { StatsDemande, StatsKPIs, StatItem, SfStat, TendancesTemporelles, Croisement, Croisements } from '../types'
import { CANAL_LABELS, SOURCE_DECOUVERTE_LABELS, MOTIF_ANNULATION_LABELS } from '../types'

const SEUIL_ECOUTE_MIN = 21 // > 21 min = "Écoute", même règle que la facturation SF

// Sarah Adélaïde : compte de test confirmé (aucune vraie patiente), à exclure des statistiques.
const SF_TEST_ID = 'f413c517-b64a-406c-9695-be1ebb8972d3'

const ABIDJAN_COMMUNES = [
  'abidjan', 'yopougon', 'abobo', 'cocody', 'koumassi', 'port-bouet', 'marcory',
  'treichville', 'plateau', 'adjame', 'attecoube', 'songon', 'anyama', 'bingerville',
]
const INTERIEUR_VILLES = [
  'bouake', 'daloa', 'man', 'yamoussoukro', 'bondoukou', 'korhogo', 'san-pedro', 'san pedro',
  'gagnoa', 'divo', 'duekoue', 'abengourou', 'dabou', 'grand-bassam', 'sinfra', 'katiola', 'odienne',
]

function normVille(v: string): string {
  return v.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
}

function classifyZone(ville: string | null | undefined): string {
  if (!ville || !ville.trim()) return 'Non renseigné'
  const v = normVille(ville)
  if (ABIDJAN_COMMUNES.some(c => v.includes(c))) return 'Abidjan'
  if (INTERIEUR_VILLES.some(c => v.includes(c))) return 'Intérieur (autres villes CI)'
  return 'International'
}

const TRANCHE_LABELS: { label: string; min: number; max: number }[] = [
  { label: '< 15 ans',  min: 0,  max: 14 },
  { label: '15–24 ans', min: 15, max: 24 },
  { label: '25–34 ans', min: 25, max: 34 },
  { label: '35–44 ans', min: 35, max: 44 },
  { label: '≥ 45 ans',  min: 45, max: 999 },
]

const RESULTAT_LABELS: Record<string, string> = {
  resolu: 'Résolu',
  orientation_centre: 'Orientation centre',
  necessite_suivi: 'Nécessite un suivi',
  non_resolu: 'Non résolu',
  en_cours: 'En cours',
}

function moyenneMin(values: (number | null | undefined)[], diviseur = 1): number | null {
  const valids = values.filter((v): v is number => v !== null && v !== undefined && v > 0)
  if (valids.length === 0) return null
  return Math.round(valids.reduce((a, b) => a + b, 0) / valids.length / diviseur)
}

function compter(
  items: (string | null | undefined)[],
  total: number,
  labelMap?: Record<string, string>,
): StatItem[] {
  const counts: Record<string, number> = {}
  items.forEach(item => {
    if (!item) return
    counts[item] = (counts[item] ?? 0) + 1
  })
  return Object.entries(counts)
    .map(([key, count]) => ({
      label: labelMap?.[key] ?? key,
      count,
      percent: total > 0 ? Math.round((count / total) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count)
}

export function computeKPIs(demandes: StatsDemande[]): StatsKPIs {
  const totalDemandes = demandes.length
  const totalRealisees = demandes.filter(d => d.statut === 'realise').length
  const totalNonAbouties = demandes.filter(d =>
    ['non_realise', 'annule', 'timeout_sf'].includes(d.statut)
  ).length

  const rapports = demandes.map(d => d.rapport).filter(Boolean) as NonNullable<StatsDemande['rapport']>[]
  const nRapports = rapports.length

  // Temps moyens
  const tempsMoyenPriseEnChargeMin = moyenneMin(
    rapports.map(r => r.duree_totale_prise_en_charge_s), 60
  )
  const tempsMoyenAttributionMin = moyenneMin(
    demandes.map(d => differenceInMinutes(parseISO(d.heure_saisie_systeme), parseISO(d.heure_arrivee_patiente)))
  )
  const tempsMoyenConsultationMin = moyenneMin(rapports.map(r => r.duree_appel))

  // Âge moyen
  const ages = rapports.map(r => r.age).filter((a): a is number => a !== null && a !== undefined && a > 0)
  const ageMoyen = ages.length > 0 ? Math.round(ages.reduce((a, b) => a + b, 0) / ages.length) : null

  // Tranches d'âge
  const repartitionParTranche: StatItem[] = TRANCHE_LABELS.map(({ label, min, max }) => {
    const count = ages.filter(a => a >= min && a <= max).length
    return { label, count, percent: ages.length > 0 ? Math.round((count / ages.length) * 100) : 0 }
  }).filter(t => t.count > 0)

  // Symptômes (motifs) — flatten
  const allSymptomes = rapports.flatMap(r => r.motifs)
  const repartitionParSymptome = compter(allSymptomes, allSymptomes.length)

  // Résultats
  const repartitionParResultat = compter(
    rapports.map(r => r.resultat), nRapports, RESULTAT_LABELS
  )

  // Service (stored as "Motif1 | Motif2 | ...")
  const allServices = rapports.flatMap(r =>
    r.service ? r.service.split(' | ').map(s => s.trim()).filter(Boolean) : []
  )
  const repartitionParService = compter(allServices, allServices.length)

  // Source de découverte (stored as "Source1 | Source2 | ...")
  const allSources = rapports.flatMap(r =>
    r.source_decouverte ? r.source_decouverte.split(' | ').map(s => s.trim()).filter(Boolean) : []
  )
  const repartitionParSource = compter(allSources, allSources.length, SOURCE_DECOUVERTE_LABELS)

  // Répartition par motif d'annulation — demandes annulées ou non réalisées (statuts fusionnés)
  const demandesAnnulees = demandes.filter(d => d.statut === 'annule' || d.statut === 'non_realise')
  const repartitionParMotifAnnulation = compter(
    demandesAnnulees.map(d => d.motif_annulation), demandesAnnulees.length, MOTIF_ANNULATION_LABELS
  )

  const tauxResolution = nRapports > 0
    ? Math.round((rapports.filter(r => r.resultat === 'resolu').length / nRapports) * 100)
    : null

  const repartitionParSexe = compter(rapports.map(r => r.sexe), nRapports)
  const repartitionParZone = compter(rapports.map(r => classifyZone(r.ville)), nRapports)

  const rapportsAvecDuree = rapports.filter(r => r.duree_appel != null && r.duree_appel > 0)
  const repartitionParTypeReclasse = compter(
    rapportsAvecDuree.map(r => (r.duree_appel! > SEUIL_ECOUTE_MIN ? 'ecoute' : 'conseil')),
    rapportsAvecDuree.length,
    { conseil: `Conseil (≤ ${SEUIL_ECOUTE_MIN} min)`, ecoute: `Écoute (> ${SEUIL_ECOUTE_MIN} min)` },
  )

  return {
    totalDemandes,
    totalRealisees,
    totalNonAbouties,
    tauxResolution,
    tempsMoyenPriseEnChargeMin,
    tempsMoyenAttributionMin,
    tempsMoyenConsultationMin,
    ageMoyen,
    repartitionParService,
    repartitionParLocalisation: compter(rapports.map(r => r.ville), nRapports),
    repartitionParSource,
    repartitionParCanal: compter(demandes.map(d => d.canal), totalDemandes, CANAL_LABELS),
    repartitionParSymptome,
    repartitionParTranche,
    repartitionParResultat,
    repartitionParMotifAnnulation,
    repartitionParSexe,
    repartitionParZone,
    repartitionParTypeReclasse,
  }
}

// ── Sages-femmes : une ligne par SF assignée ──────────────────────────────────

export function computeSfStats(demandes: StatsDemande[]): SfStat[] {
  const map = new Map<string, StatsDemande[]>()
  for (const d of demandes) {
    if (!d.sf_assignee) continue
    const key = `${d.sf_assignee.prenom}|${d.sf_assignee.nom}`
    map.set(key, [...(map.get(key) ?? []), d])
  }
  return Array.from(map.entries())
    .map(([key, ds]): SfStat => {
      const [prenom, nom] = key.split('|')
      const realisees = ds.filter(d => d.statut === 'realise').length
      const rapports = ds.map(d => d.rapport).filter(Boolean) as NonNullable<StatsDemande['rapport']>[]
      return {
        nom, prenom,
        total: ds.length,
        realisees,
        tauxResolution: ds.length > 0 ? Math.round((realisees / ds.length) * 100) : 0,
        dureeAppelMoyenne: moyenneMin(rapports.map(r => r.duree_appel)),
        tempsPriseEnChargeMoyen: moyenneMin(rapports.map(r => r.duree_totale_prise_en_charge_s), 60),
      }
    })
    .sort((a, b) => b.total - a.total)
}

// ── Tendances temporelles : volume hebdo, jour de semaine, heure de la journée ─

const JOURS_ORDRE = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']

export function computeTendances(demandes: StatsDemande[]): TendancesTemporelles {
  const dates = demandes.map(d => parseISO(d.heure_arrivee_patiente))

  const hebdoMap = new Map<string, number>()
  for (const date of dates) {
    const semaine = format(startOfWeek(date, { weekStartsOn: 1 }), 'yyyy-MM-dd')
    hebdoMap.set(semaine, (hebdoMap.get(semaine) ?? 0) + 1)
  }
  const hebdo = Array.from(hebdoMap.entries())
    .map(([semaine, count]) => ({ semaine, count }))
    .sort((a, b) => a.semaine.localeCompare(b.semaine))

  const jourCounts = new Array(7).fill(0) // index 0 = Lun (getDay renvoie 0 = Dim)
  for (const date of dates) {
    const jsDay = getDay(date) // 0=Dim..6=Sam
    const idx = jsDay === 0 ? 6 : jsDay - 1
    jourCounts[idx]++
  }
  const total = dates.length
  const parJour: StatItem[] = JOURS_ORDRE.map((label, i) => ({
    label, count: jourCounts[i], percent: total > 0 ? Math.round((jourCounts[i] / total) * 100) : 0,
  }))

  const heureCounts = new Array(24).fill(0)
  for (const date of dates) heureCounts[getHours(date)]++
  const parHeure = heureCounts.map((count, heure) => ({ heure, count }))

  return { hebdo, parJour, parHeure }
}

interface UseStatistiquesParams {
  dateDebut: string | null
  dateFin: string | null
}

interface UseStatistiquesResult {
  demandes: StatsDemande[]
  kpis: StatsKPIs
  truncated: boolean
}

const PAGE_SIZE = 1000
// Filet de sécurité : au-delà de 30 pages (30 000 demandes), on arrête pour ne pas
// bloquer le navigateur — ce cas ne s'est encore jamais présenté en pratique.
const MAX_PAGES = 30

export function useStatistiques({ dateDebut, dateFin }: UseStatistiquesParams) {
  return useQuery({
    queryKey: ['statistiques', { dateDebut, dateFin }] as const,
    staleTime: 3 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: 0,
    queryFn: async (): Promise<UseStatistiquesResult> => {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 30_000)
      try {
        const selectClause = `
            id,
            identifiant_unique,
            canal,
            heure_arrivee_patiente,
            heure_saisie_systeme,
            statut,
            type,
            est_historique,
            motif_annulation,
            sf_assignee:users!sf_assignee_id(nom, prenom),
            teleconseils!demande_id(
              statut,
              rapports_conseil!teleconseil_id(
                service,
                diagnostic,
                ville,
                source_decouverte,
                duree_totale_prise_en_charge_s,
                heure_completion,
                resultat,
                motifs,
                age,
                sexe,
                duree_appel
              )
            )
          `

        // La base ne renvoie jamais plus de 1000 lignes en une requête (limite serveur) :
        // on paginue avec .range() jusqu'à épuisement pour récupérer l'intégralité de la période.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- select() dynamique, cf. selectClause
        const rows: any[] = []
        let truncated = false
        for (let page = 0; page < MAX_PAGES; page++) {
          let query = supabase
            .from('demandes')
            .select(selectClause)
            // neq seul exclurait aussi les demandes non encore assignées (sf_assignee_id NULL) —
            // neq('col', x) sur une colonne nullable ne matche jamais les NULL en SQL.
            .or(`sf_assignee_id.is.null,sf_assignee_id.neq.${SF_TEST_ID}`)
            .order('heure_arrivee_patiente', { ascending: false })
            .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1)
            .abortSignal(controller.signal)

          if (dateDebut) query = query.gte('heure_arrivee_patiente', dateDebut)
          if (dateFin) query = query.lte('heure_arrivee_patiente', dateFin)

          const { data, error } = await query

          if (error) {
            toast.error(mapErrorToFrench(error))
            throw error
          }

          rows.push(...(data ?? []))
          if ((data ?? []).length < PAGE_SIZE) break
          if (page === MAX_PAGES - 1) truncated = true
        }

        const demandes: StatsDemande[] = rows.map(row => {
          const rapport =
            (row.teleconseils as { rapports_conseil: StatsDemande['rapport'] | null }[])
              ?.find(t => t.rapports_conseil !== null)
              ?.rapports_conseil ?? null

          return {
            id: row.id,
            identifiant_unique: row.identifiant_unique,
            canal: row.canal,
            heure_arrivee_patiente: row.heure_arrivee_patiente,
            heure_saisie_systeme: row.heure_saisie_systeme,
            statut: row.statut,
            type: row.type,
            est_historique: row.est_historique,
            motif_annulation: row.motif_annulation,
            sf_assignee: row.sf_assignee as { nom: string; prenom: string } | null,
            rapport,
          }
        })

        return { demandes, kpis: computeKPIs(demandes), truncated }
      } finally {
        clearTimeout(timeoutId)
      }
    },
  })
}

// ── Analyses croisées : % de colLabels parmi chaque rowLabels (calculé par ligne) ─────

function trancheDe(age: number): string | null {
  return TRANCHE_LABELS.find(t => age >= t.min && age <= t.max)?.label ?? null
}

function crossTab(
  rowHeader: string,
  entries: { row: string | null; cols: string[] }[],
  rowOrder: string[],
  colOrder: string[],
): Croisement | null {
  const valid = entries.filter((e): e is { row: string; cols: string[] } => e.row !== null && rowOrder.includes(e.row))
  if (valid.length === 0) return null
  const counts = rowOrder.map(() => colOrder.map(() => 0))
  const nParRow = rowOrder.map(() => 0)
  for (const e of valid) {
    const ri = rowOrder.indexOf(e.row)
    nParRow[ri]++
    for (const c of e.cols) {
      const ci = colOrder.indexOf(c)
      if (ci !== -1) counts[ri][ci]++
    }
  }
  const pct = counts.map((row, ri) => row.map(v => nParRow[ri] > 0 ? Math.round((v / nParRow[ri]) * 100) : 0))
  return { rowHeader, rowLabels: rowOrder, colLabels: colOrder, counts, pct, nParRow }
}

export function computeCroisements(demandes: StatsDemande[]): Croisements {
  const rapports = demandes.map(d => d.rapport).filter(Boolean) as NonNullable<StatsDemande['rapport']>[]

  const ageRows = rapports
    .filter(r => r.age != null && r.age > 0)
    .map(r => ({ row: trancheDe(r.age!), resultat: r.resultat, motifs: r.service ? r.service.split(' | ').map(s => s.trim()).filter(Boolean) : [] }))

  const zoneRows = rapports.map(r => ({
    row: classifyZone(r.ville),
    resultat: r.resultat,
    motifs: r.service ? r.service.split(' | ').map(s => s.trim()).filter(Boolean) : [],
  })).filter(r => r.row !== 'Non renseigné')

  const resultatOrder = Object.values(RESULTAT_LABELS)
  const resultatKeyToLabel = RESULTAT_LABELS

  // Top motifs globaux (limité pour garder un tableau lisible)
  const allMotifsCount: Record<string, number> = {}
  for (const r of rapports) {
    if (!r.service) continue
    for (const s of r.service.split(' | ').map(s => s.trim()).filter(Boolean)) {
      allMotifsCount[s] = (allMotifsCount[s] ?? 0) + 1
    }
  }
  const motifOrder = Object.entries(allMotifsCount).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => k)

  const ageOrder = TRANCHE_LABELS.map(t => t.label)

  return {
    ageResultat: crossTab(
      "Tranche d'âge",
      ageRows.map(r => ({ row: r.row, cols: r.resultat ? [resultatKeyToLabel[r.resultat] ?? r.resultat] : [] })),
      ageOrder, resultatOrder,
    ),
    zoneResultat: crossTab(
      'Zone',
      zoneRows.map(r => ({ row: r.row, cols: r.resultat ? [resultatKeyToLabel[r.resultat] ?? r.resultat] : [] })),
      ['Abidjan', 'Intérieur (autres villes CI)', 'International'], resultatOrder,
    ),
    ageMotif: crossTab(
      "Tranche d'âge",
      ageRows.map(r => ({ row: r.row, cols: r.motifs })),
      ageOrder, motifOrder,
    ),
    zoneMotif: crossTab(
      'Zone',
      zoneRows.map(r => ({ row: r.row, cols: r.motifs })),
      ['Abidjan', 'Intérieur (autres villes CI)', 'International'], motifOrder,
    ),
  }
}
