import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth,
  subMonths, startOfYear, endOfYear, parseISO, format,
} from 'date-fns'
import { fr } from 'date-fns/locale'
import { EmptyState, StatusBadge, STATUS_CONFIG, Modal } from '@/components/ui'
import { useAdminConsultations } from '@/features/admin/hooks/useAdminConsultations'
import { useDeleteDemande } from '@/features/admin/hooks/useDeleteDemande'
import type { AdminConsultation } from '@/features/admin/types'
import {
  CANAL_LABELS,
  MOTIF_ANNULATION_LABELS,
  STATUT_FILTRE_ANNULE_NON_REALISE,
  matchStatutFiltre,
  formatSourceDecouverte,
  SERVICE_PATIENTE_LABELS,
} from '@/features/coordination/types'
import type { MotifAnnulation, CanalContact } from '@/features/coordination/types'
import { exportToCsv, exportToExcel } from '@/lib/exportTable'
import { normaliserLibelle } from '@/lib/utils'
import { EditDemandeModal } from '@/features/coordination/components/EditDemandeModal'
import { EditRapportModal } from '@/features/admin/components/EditRapportModal'
import { DemandeStatutPanel } from '@/features/coordination/components/DemandeStatutPanel'
import type { DemandeStatutEditable } from '@/features/coordination/components/DemandeStatutPanel'

function IconPencil(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
      <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
    </svg>
  )
}

function IconDocument(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
      <path d="M14 2v6h6" />
      <line x1="9" y1="13" x2="15" y2="13" />
      <line x1="9" y1="17" x2="15" y2="17" />
    </svg>
  )
}

function IconTrash(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
      <line x1="10" y1="11" x2="10" y2="17" />
      <line x1="14" y1="11" x2="14" y2="17" />
    </svg>
  )
}

function IconStatus(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M22 11.08V12a10 10 0 11-5.93-9.14" />
      <polyline points="22 4 12 14.01 9 11.01" />
    </svg>
  )
}

function IconChevronDown(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M4 6l4 4 4-4" />
    </svg>
  )
}

const RESULTAT_LABELS: Record<string, string> = {
  resolu: 'Résolu',
  orientation_centre: 'Orientation centre',
  necessite_suivi: 'Nécessite un suivi',
  non_resolu: 'Non résolu',
  en_cours: 'En cours',
  conseil_donne: 'Conseil donné',
  sans_suite: 'Sans suite',
}

type FiltreAge = 'tout' | '<15' | '15-24' | '25-34' | '35-44' | '≥45' | 'personnalisee'
type FiltreSexe = 'tout' | 'Féminin' | 'Masculin'

const TRANCHE_RANGES: Record<string, [number, number]> = {
  '<15': [0, 14], '15-24': [15, 24], '25-34': [25, 34], '35-44': [35, 44], '≥45': [45, 999],
}

function normSexe(s: string | null | undefined): string {
  return (s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
}
const SEXE_NORM: Record<FiltreSexe, string> = {
  tout: '', Féminin: 'feminin', Masculin: 'masculin',
}

type PeriodeConsultations = 'tout' | 'jour' | 'semaine' | 'mois' | '3mois' | 'annee' | 'personnalisee'

const PERIOD_LABELS: Record<PeriodeConsultations, string> = {
  tout: 'Tout le temps',
  jour: "Aujourd'hui",
  semaine: 'Cette semaine',
  mois: 'Ce mois-ci',
  '3mois': '3 derniers mois',
  annee: 'Cette année',
  personnalisee: 'Personnalisée',
}
const PERIOD_KEYS = Object.keys(PERIOD_LABELS) as PeriodeConsultations[]

function getPeriodDates(
  periode: PeriodeConsultations,
  dateDebut: string,
  dateFin: string,
): { start: string | null; end: string | null } {
  const now = new Date()
  switch (periode) {
    case 'tout':
      return { start: null, end: null }
    case 'jour':
      return { start: startOfDay(now).toISOString(), end: endOfDay(now).toISOString() }
    case 'semaine':
      return { start: startOfWeek(now, { weekStartsOn: 1 }).toISOString(), end: endOfWeek(now, { weekStartsOn: 1 }).toISOString() }
    case 'mois':
      return { start: startOfMonth(now).toISOString(), end: endOfMonth(now).toISOString() }
    case '3mois':
      return { start: subMonths(now, 3).toISOString(), end: now.toISOString() }
    case 'annee':
      return { start: startOfYear(now).toISOString(), end: endOfYear(now).toISOString() }
    case 'personnalisee':
      if (dateDebut && dateFin) {
        return { start: parseISO(dateDebut + 'T00:00:00').toISOString(), end: parseISO(dateFin + 'T23:59:59').toISOString() }
      }
      if (dateDebut) return { start: parseISO(dateDebut + 'T00:00:00').toISOString(), end: null }
      if (dateFin) return { start: null, end: parseISO(dateFin + 'T23:59:59').toISOString() }
      return { start: null, end: null }
  }
}

const EXPORT_HEADERS = [
  'ID consultation',
  'Statut',
  'SF',
  'Prise en charge (coordination)',
  'Canal de contact',
  'Service payé',
  "Heure d'arrivée patiente",
  'Heure de saisie système',
  'Heure de complétion rapport',
  'Durée totale prise en charge (min)',
  'Message / motif initial',
  'Motif de consultation',
  'Symptôme(s)',
  'Diagnostic de la consultation',
  "Durée de l'appel (min)",
  'Résultat',
  'Âge',
  'Sexe',
  'Profession',
  'Ville patiente',
  'Centres orientés',
  'Source de découverte',
  "Motif d'annulation",
  'Commentaires SF',
  'Réponse satisfaction patiente',
]

function buildExportRows(consultations: AdminConsultation[]): (string | number)[][] {
  return consultations.map(c => [
    c.identifiantUnique,
    STATUS_CONFIG[c.statut].label,
    `${c.sfPrenom} ${c.sfNom}`.trim(),
    c.priseEnCharge,
    CANAL_LABELS[c.canal as keyof typeof CANAL_LABELS] ?? c.canal,
    c.urgence ? 'Urgence (gratuit)' : c.servicePatiente ? SERVICE_PATIENTE_LABELS[c.servicePatiente] : '',
    c.heureArriveePatiente
      ? format(parseISO(c.heureArriveePatiente), 'dd/MM/yyyy HH:mm', { locale: fr })
      : '',
    c.heureSaisieSysteme
      ? format(parseISO(c.heureSaisieSysteme), 'dd/MM/yyyy HH:mm', { locale: fr })
      : '',
    c.heureCompletion
      ? format(parseISO(c.heureCompletion), 'dd/MM/yyyy HH:mm', { locale: fr })
      : '',
    c.dureeTotalePriseEnChargeS != null
      ? Math.round(c.dureeTotalePriseEnChargeS / 60).toString()
      : '',
    c.messagePatiente ?? '',
    c.service.split(' | ').map(normaliserLibelle).filter(Boolean).join(' | '),
    c.motifs.map(normaliserLibelle).filter(Boolean).join(', '),
    c.diagnostic ?? '',
    c.dureeAppel != null ? c.dureeAppel.toString() : '',
    RESULTAT_LABELS[c.resultat] ?? c.resultat,
    c.age?.toString() ?? '',
    c.sexe ?? '',
    c.profession ?? '',
    c.villePatiente ?? '',
    c.centresOrientes?.map(ce => ce.nom).join(', ') ?? '',
    formatSourceDecouverte(c.sourceDecouverte),
    c.motifAnnulation ? MOTIF_ANNULATION_LABELS[c.motifAnnulation] : '',
    c.commentaires ?? '',
    c.satisfactionReponse ?? '',
  ])
}

function BarChart({ items }: { items: { label: string; count: number; percent: number }[] }) {
  const maxCount = Math.max(...items.map(i => i.count), 1)
  return (
    <div className="space-y-2.5" role="list" aria-label="Répartition">
      {items.map(({ label, count, percent }) => (
        <div key={label} className="flex items-center gap-3" role="listitem">
          <span className="w-36 shrink-0 font-body text-scale-sm text-text-secondary truncate" title={label}>
            {label}
          </span>
          <div className="flex-1 bg-surface-lavender rounded-full h-2" aria-hidden="true">
            <div className="bg-brand-primary h-2 rounded-full" style={{ width: `${(count / maxCount) * 100}%` }} />
          </div>
          <span className="w-20 text-right font-body text-scale-sm text-text-secondary whitespace-nowrap">
            <span className="font-bold text-brand-primary">{count}</span>
            <span className="text-text-hint ml-1">({percent}%)</span>
          </span>
        </div>
      ))}
    </div>
  )
}

function WordCloud({ motifs }: { motifs: string[] }) {
  const freq: Record<string, number> = {}
  for (const mBrut of motifs) {
    const m = normaliserLibelle(mBrut ?? '')
    if (!m) continue
    freq[m] = (freq[m] ?? 0) + 1
  }
  const sorted = Object.entries(freq).sort(([, a], [, b]) => b - a)
  const maxCount = sorted[0]?.[1] ?? 1
  if (sorted.length === 0)
    return (
      <p className="text-text-secondary font-body text-scale-sm">Aucun motif disponible.</p>
    )
  return (
    <div className="flex flex-wrap gap-3 p-2">
      {sorted.map(([mot, count]) => (
        <span
          key={mot}
          className="text-brand-primary font-display font-bold"
          style={{ fontSize: `${Math.max(0.75, (count / maxCount) * 2)}rem` }}
          title={`${mot} : ${count} fois`}
        >
          {mot}
        </span>
      ))}
    </div>
  )
}

function EvolutionChart({ consultations }: { consultations: AdminConsultation[] }) {
  const byMonth = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const c of consultations) {
      const dateRef = c.heureCompletion ?? c.heureArriveePatiente
      if (!dateRef) continue
      const mois = format(parseISO(dateRef), 'yyyy-MM')
      counts[mois] = (counts[mois] ?? 0) + 1
    }
    return Object.entries(counts)
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-12)
  }, [consultations])
  const maxCount = Math.max(...byMonth.map(([, c]) => c), 1)
  if (byMonth.length === 0)
    return (
      <p className="text-text-secondary font-body text-scale-sm">Aucune donnée disponible.</p>
    )
  return (
    <div className="flex items-end gap-2 h-36 overflow-x-auto pb-6">
      {byMonth.map(([mois, count]) => (
        <div key={mois} className="flex flex-col items-center gap-1 min-w-[2.5rem]">
          <span className="font-body text-scale-xs text-brand-primary font-bold">{count}</span>
          <div
            className="w-8 bg-brand-primary rounded-t"
            style={{ height: `${Math.max(4, (count / maxCount) * 120)}px` }}
            title={`${format(parseISO(mois + '-01'), 'MMMM yyyy', { locale: fr })} : ${count}`}
          />
          <span
            className="font-body text-scale-xs text-text-secondary text-center"
            style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)', height: '3.5rem' }}
          >
            {format(parseISO(mois + '-01'), 'MMM yyyy', { locale: fr })}
          </span>
        </div>
      ))}
    </div>
  )
}

function SfMultiSelect({
  options,
  selected,
  onChange,
}: {
  options: string[]
  selected: string[]
  onChange: (next: string[]) => void
}) {
  const [open, setOpen] = useState(false)

  function toggle(name: string) {
    onChange(selected.includes(name) ? selected.filter(n => n !== name) : [...selected, name])
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary flex items-center gap-1.5"
        aria-label="Filtrer par sage-femme"
        aria-expanded={open}
      >
        {selected.length === 0 ? 'Toutes les SF' : `${selected.length} SF sélectionnée${selected.length > 1 ? 's' : ''}`}
        <IconChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} aria-hidden="true" />
          <div className="absolute z-20 mt-1 w-64 max-h-72 overflow-y-auto rounded-lg border border-border bg-surface-base shadow-lg py-1">
            {options.length === 0 ? (
              <p className="px-3 py-2 font-body text-scale-sm text-text-hint">Aucune sage-femme</p>
            ) : (
              <>
                {selected.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onChange([])}
                    className="w-full text-left px-3 py-1.5 font-body text-scale-xs text-brand-primary hover:bg-surface-lavender"
                  >
                    Effacer la sélection
                  </button>
                )}
                {options.map(name => (
                  <label
                    key={name}
                    className="flex items-center gap-2 px-3 py-1.5 font-body text-scale-sm text-text-primary hover:bg-surface-lavender cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selected.includes(name)}
                      onChange={() => toggle(name)}
                      className="accent-brand-primary"
                    />
                    {name}
                  </label>
                ))}
              </>
            )}
          </div>
        </>
      )}
    </div>
  )
}

export function ConsultationsPage() {
  const [onglet, setOnglet] = useState<'tableau' | 'dashboard'>('tableau')
  const navigate = useNavigate()
  const [periode, setPeriode] = useState<PeriodeConsultations>('mois')
  const [dateDebut, setDateDebut] = useState('')
  const [dateFin, setDateFin] = useState('')
  const [showSkeleton, setShowSkeleton] = useState(false)
  const [editingDemande, setEditingDemande] = useState<AdminConsultation | null>(null)
  const [editingRapport, setEditingRapport] = useState<AdminConsultation | null>(null)
  const [editingStatut, setEditingStatut] = useState<AdminConsultation | null>(null)
  const [deletingDemande, setDeletingDemande] = useState<AdminConsultation | null>(null)
  const deleteDemande = useDeleteDemande()

  // Filtres partagés tableau + dashboard
  const [filterStatut, setFilterStatut] = useState('')
  const [filterMotifAnnulation, setFilterMotifAnnulation] = useState<MotifAnnulation | ''>('')
  const [filterCanal, setFilterCanal] = useState<CanalContact | ''>('')
  const [filterRecherche, setFilterRecherche] = useState('')
  const [filterSf, setFilterSf] = useState<string[]>([])

  // Filtres démographiques — dashboard uniquement (viennent du rapport)
  const [filtreAge, setFiltreAge] = useState<FiltreAge>('tout')
  const [ageMin, setAgeMin] = useState('')
  const [ageMax, setAgeMax] = useState('')
  const [filtreSexe, setFiltreSexe] = useState<FiltreSexe>('tout')

  const { start, end } = useMemo(
    () => getPeriodDates(periode, dateDebut, dateFin),
    [periode, dateDebut, dateFin],
  )

  const { data, isLoading, isError } = useAdminConsultations({ dateDebut: start, dateFin: end })

  useEffect(() => {
    if (!isLoading) {
      setShowSkeleton(false)
      return
    }
    const t = setTimeout(() => setShowSkeleton(true), 300)
    return () => clearTimeout(t)
  }, [isLoading])

  const consultations = data ?? []

  const sfOptions = useMemo(() => {
    const names = new Set<string>()
    consultations.forEach(c => {
      if (c.sfPrenom || c.sfNom) names.add(`${c.sfPrenom} ${c.sfNom}`.trim())
    })
    return Array.from(names).sort()
  }, [consultations])

  const hasFiltresPartages = !!(filterStatut || filterCanal || filterRecherche || filterSf.length > 0)

  // Filtres partagés (statut fusionné, motif d'annulation, canal, SF, recherche ID/tél) —
  // appliqués au tableau ET au dashboard, avant les filtres démographiques propres au dashboard.
  const displayConsultations = useMemo(() => {
    return consultations.filter(c => {
      if (!matchStatutFiltre(c.statut, filterStatut)) return false
      if (filterMotifAnnulation && c.motifAnnulation !== filterMotifAnnulation) return false
      if (filterCanal && c.canal !== filterCanal) return false
      if (filterSf.length > 0 && !filterSf.includes(`${c.sfPrenom} ${c.sfNom}`.trim())) return false
      if (filterRecherche.trim()) {
        const q = filterRecherche.trim().toLowerCase()
        // Recherche par identifiant uniquement — le numéro patiente ne doit pas être
        // interrogeable depuis l'onglet Téléconseil (il ne vit que dans l'onglet Patientes).
        if (!c.identifiantUnique.toLowerCase().includes(q)) return false
      }
      return true
    })
  }, [consultations, filterStatut, filterMotifAnnulation, filterCanal, filterSf, filterRecherche])

  // Filtres démographiques (âge/sexe) — dashboard uniquement, en plus des filtres partagés
  const hasFiltresDemo = filtreSexe !== 'tout' || filtreAge !== 'tout'

  const consultationsFiltrees = useMemo(() => {
    if (!hasFiltresDemo) return displayConsultations
    return displayConsultations.filter(c => {
      if (filtreSexe !== 'tout') {
        const s = normSexe(c.sexe)
        if (!s || s !== SEXE_NORM[filtreSexe]) return false
      }
      if (filtreAge !== 'tout') {
        const age = c.age
        if (age === null || age === undefined) return false
        if (filtreAge === 'personnalisee') {
          const min = ageMin ? parseInt(ageMin, 10) : 0
          const max = ageMax ? parseInt(ageMax, 10) : 999
          if (age < min || age > max) return false
        } else {
          const [min, max] = TRANCHE_RANGES[filtreAge]!
          if (age < min || age > max) return false
        }
      }
      return true
    })
  }, [displayConsultations, filtreSexe, filtreAge, ageMin, ageMax, hasFiltresDemo])

  // Dataset affiché par l'onglet courant — sert aussi de base à l'export
  const datasetOnglet = onglet === 'dashboard' ? consultationsFiltrees : displayConsultations

  // Calculs dashboard
  const repartitionResultat = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const c of consultationsFiltrees) {
      if (!c.resultat) continue
      counts[c.resultat] = (counts[c.resultat] ?? 0) + 1
    }
    const total = Object.values(counts).reduce((a, b) => a + b, 0)
    return Object.entries(counts)
      .sort(([, a], [, b]) => b - a)
      .map(([key, count]) => ({
        label: RESULTAT_LABELS[key] ?? key,
        count,
        percent: total > 0 ? Math.round((count / total) * 100) : 0,
      }))
  }, [consultationsFiltrees])

  const repartitionService = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const c of consultationsFiltrees) {
      if (!c.service) continue
      for (const s of c.service.split(' | ').map(normaliserLibelle).filter(Boolean)) {
        counts[s] = (counts[s] ?? 0) + 1
      }
    }
    const total = Object.values(counts).reduce((a, b) => a + b, 0)
    return Object.entries(counts)
      .sort(([, a], [, b]) => b - a)
      .map(([label, count]) => ({
        label,
        count,
        percent: total > 0 ? Math.round((count / total) * 100) : 0,
      }))
  }, [consultationsFiltrees])

  const repartitionSymptome = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const c of consultationsFiltrees) {
      for (const mBrut of c.motifs) {
        const m = normaliserLibelle(mBrut ?? '')
        if (!m) continue
        counts[m] = (counts[m] ?? 0) + 1
      }
    }
    const total = Object.values(counts).reduce((a, b) => a + b, 0)
    return Object.entries(counts)
      .sort(([, a], [, b]) => b - a)
      .map(([label, count]) => ({
        label,
        count,
        percent: total > 0 ? Math.round((count / total) * 100) : 0,
      }))
  }, [consultationsFiltrees])

  const repartitionSource = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const c of consultationsFiltrees) {
      if (!c.sourceDecouverte) continue
      for (const s of c.sourceDecouverte.split(' | ').map(normaliserLibelle).filter(Boolean)) {
        counts[s] = (counts[s] ?? 0) + 1
      }
    }
    const total = Object.values(counts).reduce((a, b) => a + b, 0)
    return Object.entries(counts)
      .sort(([, a], [, b]) => b - a)
      .map(([key, count]) => ({
        label: formatSourceDecouverte(key) || key,
        count,
        percent: total > 0 ? Math.round((count / total) * 100) : 0,
      }))
  }, [consultationsFiltrees])

  const repartitionMotifAnnulation = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const c of consultationsFiltrees) {
      if (!c.motifAnnulation) continue
      counts[c.motifAnnulation] = (counts[c.motifAnnulation] ?? 0) + 1
    }
    const total = Object.values(counts).reduce((a, b) => a + b, 0)
    return Object.entries(counts)
      .sort(([, a], [, b]) => b - a)
      .map(([key, count]) => ({
        label: MOTIF_ANNULATION_LABELS[key as MotifAnnulation] ?? key,
        count,
        percent: total > 0 ? Math.round((count / total) * 100) : 0,
      }))
  }, [consultationsFiltrees])

  const tousMotifs = useMemo(
    () => consultationsFiltrees.flatMap(c => c.motifs),
    [consultationsFiltrees],
  )

  function handleExport(type: 'csv' | 'excel') {
    const filenameBase = `amanii-teleconseils-${format(new Date(), 'yyyy-MM-dd')}`
    const rows = buildExportRows(datasetOnglet)
    if (type === 'csv') exportToCsv(EXPORT_HEADERS, rows, filenameBase)
    else exportToExcel(EXPORT_HEADERS, rows, filenameBase, 'Téléconseils')
  }

  return (
    <div data-testid="consultations-page">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <h1 className="font-display font-bold text-scale-xl text-text-primary">Téléconseil</h1>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          {/* Sélecteur de période */}
          <select
            className="px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
            value={periode}
            onChange={e => {
              setPeriode(e.target.value as PeriodeConsultations)
              setDateDebut('')
              setDateFin('')
            }}
            aria-label="Filtrer par période"
          >
            {PERIOD_KEYS.map(key => (
              <option key={key} value={key}>{PERIOD_LABELS[key]}</option>
            ))}
          </select>

          {periode === 'personnalisee' && (
            <>
              <input
                type="date"
                className="px-3 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
                value={dateDebut}
                onChange={e => setDateDebut(e.target.value)}
                aria-label="Date de début"
                placeholder="Du…"
              />
              <input
                type="date"
                className="px-3 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
                value={dateFin}
                onChange={e => setDateFin(e.target.value)}
                aria-label="Date de fin"
                placeholder="Au…"
              />
            </>
          )}
        </div>
      </div>

      {/* Onglets */}
      <div className="flex gap-2 mb-4">
        <button
          onClick={() => setOnglet('tableau')}
          className={`px-4 py-2 rounded-lg font-body text-scale-sm font-bold transition-colors focus:outline-none focus:ring-2 focus:ring-brand-primary ${
            onglet === 'tableau'
              ? 'bg-brand-primary text-white'
              : 'bg-surface-lavender text-text-secondary'
          }`}
          aria-pressed={onglet === 'tableau'}
        >
          Tableau
        </button>
        <button
          onClick={() => setOnglet('dashboard')}
          className={`px-4 py-2 rounded-lg font-body text-scale-sm font-bold transition-colors focus:outline-none focus:ring-2 focus:ring-brand-primary ${
            onglet === 'dashboard'
              ? 'bg-brand-primary text-white'
              : 'bg-surface-lavender text-text-secondary'
          }`}
          aria-pressed={onglet === 'dashboard'}
        >
          Dashboard analytique
        </button>
      </div>

      {/* Filtres partagés (tableau + dashboard) */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <select
          value={filterStatut}
          onChange={e => {
            setFilterStatut(e.target.value)
            if (e.target.value !== STATUT_FILTRE_ANNULE_NON_REALISE) setFilterMotifAnnulation('')
          }}
          className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
          aria-label="Filtrer par statut"
        >
          <option value="">Tous les statuts</option>
          {(Object.keys(STATUS_CONFIG) as (keyof typeof STATUS_CONFIG)[])
            .filter(s => s !== 'non_realise')
            .map(s => (
              <option key={s} value={s === 'annule' ? STATUT_FILTRE_ANNULE_NON_REALISE : s}>
                {STATUS_CONFIG[s].label}
              </option>
            ))}
        </select>

        {filterStatut === STATUT_FILTRE_ANNULE_NON_REALISE && (
          <select
            value={filterMotifAnnulation}
            onChange={e => setFilterMotifAnnulation((e.target.value as MotifAnnulation) || '')}
            className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
            aria-label="Filtrer par motif d'annulation"
          >
            <option value="">Tous les motifs</option>
            {(Object.keys(MOTIF_ANNULATION_LABELS) as MotifAnnulation[]).map(m => (
              <option key={m} value={m}>{MOTIF_ANNULATION_LABELS[m]}</option>
            ))}
          </select>
        )}

        <select
          value={filterCanal}
          onChange={e => setFilterCanal((e.target.value as CanalContact) || '')}
          className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
          aria-label="Filtrer par canal"
        >
          <option value="">Tous les canaux</option>
          {(Object.keys(CANAL_LABELS) as CanalContact[]).map(c => (
            <option key={c} value={c}>{CANAL_LABELS[c]}</option>
          ))}
        </select>

        <SfMultiSelect options={sfOptions} selected={filterSf} onChange={setFilterSf} />

        <input
          type="search"
          value={filterRecherche}
          onChange={e => setFilterRecherche(e.target.value)}
          placeholder="Rechercher (ID)…"
          className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary min-w-0 flex-1 max-w-xs"
          aria-label="Rechercher par identifiant"
        />

        {hasFiltresPartages && (
          <button
            type="button"
            onClick={() => { setFilterStatut(''); setFilterMotifAnnulation(''); setFilterCanal(''); setFilterRecherche(''); setFilterSf([]) }}
            className="h-9 px-3 rounded-lg border border-border text-text-hint font-body text-scale-xs hover:text-brand-primary hover:border-brand-primary transition-colors"
          >
            Effacer filtres
          </button>
        )}

        <div className="flex gap-2 ml-auto">
          <button
            onClick={() => handleExport('csv')}
            disabled={isLoading || datasetOnglet.length === 0}
            className="px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary hover:bg-surface-lavender disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-brand-primary"
          >
            Exporter CSV
          </button>
          <button
            onClick={() => handleExport('excel')}
            disabled={isLoading || datasetOnglet.length === 0}
            className="px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary hover:bg-surface-lavender disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-brand-primary"
          >
            Exporter Excel
          </button>
        </div>
      </div>

      {/* Onglet Tableau */}
      {onglet === 'tableau' && (
        <div className="bg-surface-base border border-border rounded-lg shadow-[0_1px_4px_rgba(100,42,133,0.08)] overflow-x-auto">
          <table
            className="w-full font-body text-scale-sm"
            data-testid="consultations-table"
          >
            <thead>
              <tr className="border-b border-border">
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">ID consultation</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">Statut</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">SF</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">Canal</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">Service payé</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">Arrivée patiente</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">Saisie système</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">Complétion rapport</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">Durée totale</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">Message / motif initial</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">Motif de consultation</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">Symptômes</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">Diagnostic</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">Durée appel</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">Résultat</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">Âge</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">Sexe</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">Profession</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">Ville patiente</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">Centres orientés</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">Source de découverte</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">Motif d'annulation</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">Commentaires SF</th>
                <th className="text-left px-4 py-3 font-display font-bold text-text-primary whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isError ? (
                <tr>
                  <td colSpan={22} className="px-4 py-8 text-center">
                    <EmptyState title="Erreur lors du chargement des téléconseils." />
                  </td>
                </tr>
              ) : showSkeleton ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i} className="border-b border-border">
                    {Array.from({ length: 22 }).map((_, j) => (
                      <td key={j} className="px-4 py-3">
                        <div className="animate-pulse bg-surface-lavender rounded h-4 w-20" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : !isLoading && displayConsultations.length === 0 ? (
                <tr>
                  <td colSpan={22} className="px-4 py-8 text-center text-text-secondary">
                    Aucun téléconseil trouvé pour ces filtres.
                  </td>
                </tr>
              ) : (
                displayConsultations.map(c => {
                  const dureeMin =
                    c.dureeTotalePriseEnChargeS != null
                      ? Math.round(c.dureeTotalePriseEnChargeS / 60)
                      : null
                  const depasse60 =
                    c.dureeTotalePriseEnChargeS != null && c.dureeTotalePriseEnChargeS > 3600
                  return (
                    <tr
                      key={c.id}
                      // Clic sur la ligne → la conversation WhatsApp de la patiente (Sophietall, 2026-11-04).
                      onClick={() => navigate(`/admin/whatsapp?tel=${encodeURIComponent(c.tel)}`)}
                      title="Ouvrir la conversation WhatsApp"
                      className="border-b border-border last:border-0 hover:bg-surface-lavender/30 cursor-pointer"
                    >
                      <td className="px-4 py-3 text-text-primary font-body whitespace-nowrap">
                        {c.identifiantUnique}
                        {c.estHistorique && (
                          <span className="ml-1.5 inline-flex px-1.5 py-0.5 rounded-full bg-surface-lavender text-brand-primary font-body text-scale-xs align-middle">
                            Historique
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusBadge status={c.statut} />
                        {c.motifAnnulation && (
                          <div className="font-body text-scale-xs text-text-hint mt-0.5">
                            {MOTIF_ANNULATION_LABELS[c.motifAnnulation]}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-text-secondary whitespace-nowrap">
                        {`${c.sfPrenom} ${c.sfNom}`.trim()}
                        {c.priseEnCharge && (
                          <div className="font-body text-scale-xs text-text-hint">{c.priseEnCharge}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-text-secondary whitespace-nowrap">
                        {CANAL_LABELS[c.canal as keyof typeof CANAL_LABELS] ?? c.canal}
                        {c.canal === 'whatsapp' && c.notifiePostConsultationAt && (
                          <span
                            className="ml-1.5 inline-flex px-1.5 py-0.5 rounded-full bg-success/10 text-success font-body text-scale-xs align-middle"
                            title={`Message post-consultation envoyé le ${format(parseISO(c.notifiePostConsultationAt), 'dd/MM/yyyy HH:mm', { locale: fr })}${c.satisfactionReponse ? ` — réponse : "${c.satisfactionReponse}"` : ' — pas encore de réponse'}`}
                          >
                            {c.satisfactionReponse ? '✓ envoyé · répondu' : '✓ envoyé'}
                          </span>
                        )}
                        {c.canal === 'whatsapp' && !c.notifiePostConsultationAt && c.echecNotificationPostConsultationAt && (
                          <span
                            className="ml-1.5 inline-flex px-1.5 py-0.5 rounded-full bg-error/10 text-error font-body text-scale-xs align-middle"
                            title={`Échec d'envoi le ${format(parseISO(c.echecNotificationPostConsultationAt), 'dd/MM/yyyy HH:mm', { locale: fr })}${c.echecNotificationPostConsultationDetail ? ` — ${c.echecNotificationPostConsultationDetail}` : ''} — le numéro est probablement invalide, à reconfirmer avec la patiente.`}
                          >
                            ✗ échec d'envoi
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {c.urgence ? (
                          <span className="inline-flex px-2 py-0.5 rounded-full bg-error/10 text-error font-body text-scale-xs">
                            🚨 Urgence (gratuit)
                          </span>
                        ) : c.servicePatiente ? (
                          <span className="inline-flex px-2 py-0.5 rounded-full bg-surface-lavender text-brand-primary font-body text-scale-xs">
                            {SERVICE_PATIENTE_LABELS[c.servicePatiente]}
                          </span>
                        ) : (
                          <span className="text-text-hint">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-text-secondary whitespace-nowrap">
                        {c.heureArriveePatiente
                          ? format(parseISO(c.heureArriveePatiente), 'dd/MM/yyyy HH:mm', {
                              locale: fr,
                            })
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-text-secondary whitespace-nowrap">
                        {c.heureSaisieSysteme
                          ? format(parseISO(c.heureSaisieSysteme), 'dd/MM/yyyy HH:mm', {
                              locale: fr,
                            })
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-text-secondary whitespace-nowrap">
                        {c.heureCompletion
                          ? format(parseISO(c.heureCompletion), 'dd/MM/yyyy HH:mm', {
                              locale: fr,
                            })
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-text-secondary whitespace-nowrap">
                        {dureeMin != null ? `${dureeMin} min` : '—'}
                        {depasse60 && (
                          <span className="ml-1 px-1.5 py-0.5 text-scale-xs font-bold bg-orange-100 text-orange-700 rounded">
                            &gt;60 min
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-text-secondary max-w-xs whitespace-normal">
                        {c.messagePatiente || '—'}
                      </td>
                      <td className="px-4 py-3 text-text-secondary">{c.service || '—'}</td>
                      <td className="px-4 py-3 text-text-secondary">
                        {c.motifs.length > 0 ? c.motifs.join(', ') : '—'}
                      </td>
                      <td className="px-4 py-3 text-text-secondary">{c.diagnostic || '—'}</td>
                      <td className="px-4 py-3 text-text-secondary whitespace-nowrap">
                        {c.dureeAppel != null ? `${c.dureeAppel} min` : '—'}
                      </td>
                      <td className="px-4 py-3 text-text-secondary whitespace-nowrap">
                        {(RESULTAT_LABELS[c.resultat] ?? c.resultat) || '—'}
                      </td>
                      <td className="px-4 py-3 text-text-secondary whitespace-nowrap">
                        {c.age != null ? `${c.age} ans` : '—'}
                      </td>
                      <td className="px-4 py-3 text-text-secondary whitespace-nowrap">
                        {c.sexe ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-text-secondary whitespace-nowrap">
                        {c.profession ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-text-secondary whitespace-nowrap">
                        {c.villePatiente ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-text-secondary">
                        {c.centresOrientes?.map(ce => ce.nom).join(', ') || '—'}
                      </td>
                      <td className="px-4 py-3 text-text-secondary whitespace-nowrap">
                        {formatSourceDecouverte(c.sourceDecouverte) || '—'}
                      </td>
                      <td className="px-4 py-3 text-text-secondary whitespace-nowrap">
                        {c.motifAnnulation ? MOTIF_ANNULATION_LABELS[c.motifAnnulation] : '—'}
                      </td>
                      <td className="px-4 py-3 text-text-secondary">
                        {c.commentaires ?? '—'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingDemande(c)}
                            className="p-1.5 rounded text-text-hint hover:text-brand-primary hover:bg-surface-lavender transition-colors"
                            aria-label="Modifier la demande"
                            title="Modifier canal/heure/motif"
                          >
                            <IconPencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingStatut(c)}
                            className="p-1.5 rounded text-text-hint hover:text-brand-primary hover:bg-surface-lavender transition-colors"
                            aria-label="Modifier le statut"
                            title="Modifier le statut de la consultation"
                          >
                            <IconStatus className="w-4 h-4" />
                          </button>
                          {c.rapportId && (
                            <button
                              type="button"
                              onClick={() => setEditingRapport(c)}
                              className="p-1.5 rounded text-text-hint hover:text-brand-primary hover:bg-surface-lavender transition-colors"
                              aria-label="Modifier le rapport"
                              title="Modifier le rapport de consultation"
                            >
                              <IconDocument className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeletingDemande(c)}
                            className="p-1.5 rounded text-text-hint hover:text-red-600 hover:bg-red-50 transition-colors"
                            aria-label="Supprimer la demande"
                            title="Supprimer définitivement"
                          >
                            <IconTrash className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Onglet Dashboard analytique */}
      {onglet === 'dashboard' && (
        <div className="space-y-4">
          {/* Filtres démographiques */}
          <div className="flex flex-wrap items-center gap-3 pb-2">
            <span className="font-body text-scale-sm text-text-secondary shrink-0">Filtres démographiques :</span>

            {/* Âge */}
            <select
              value={filtreAge}
              onChange={e => { setFiltreAge(e.target.value as FiltreAge); setAgeMin(''); setAgeMax('') }}
              className="px-3 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
              aria-label="Filtrer par âge"
            >
              <option value="tout">Tous âges</option>
              <option value="<15">Moins de 15 ans</option>
              <option value="15-24">15 – 24 ans</option>
              <option value="25-34">25 – 34 ans</option>
              <option value="35-44">35 – 44 ans</option>
              <option value="≥45">45 ans et plus</option>
              <option value="personnalisee">Tranche personnalisée…</option>
            </select>
            {filtreAge === 'personnalisee' && (
              <div className="flex items-center gap-1.5">
                <input
                  type="number" min={0} max={120} placeholder="De"
                  value={ageMin} onChange={e => setAgeMin(e.target.value)}
                  className="w-16 px-2 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
                  aria-label="Âge minimum"
                />
                <span className="text-text-hint font-body text-scale-sm">–</span>
                <input
                  type="number" min={0} max={120} placeholder="À"
                  value={ageMax} onChange={e => setAgeMax(e.target.value)}
                  className="w-16 px-2 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
                  aria-label="Âge maximum"
                />
                <span className="text-text-hint font-body text-scale-xs">ans</span>
              </div>
            )}

            {/* Sexe */}
            <div className="flex rounded-lg border border-border overflow-hidden" role="group" aria-label="Filtrer par sexe">
              {(['tout', 'Féminin', 'Masculin'] as FiltreSexe[]).map(s => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setFiltreSexe(s)}
                  className={`px-3 py-2 font-body text-scale-sm transition-colors ${
                    filtreSexe === s
                      ? 'bg-brand-primary text-white'
                      : 'bg-surface-base text-text-secondary hover:bg-surface-lavender'
                  }`}
                >
                  {s === 'tout' ? 'Tous' : s}
                </button>
              ))}
            </div>

            {hasFiltresDemo && (
              <button
                type="button"
                onClick={() => { setFiltreAge('tout'); setAgeMin(''); setAgeMax(''); setFiltreSexe('tout') }}
                className="font-body text-scale-sm text-text-hint hover:text-text-secondary underline"
              >
                Réinitialiser
              </button>
            )}
            {hasFiltresDemo && (
              <span className="font-body text-scale-xs text-text-hint ml-auto">
                {consultationsFiltrees.length} consultation{consultationsFiltrees.length > 1 ? 's' : ''} sur {displayConsultations.length}
              </span>
            )}
          </div>

          {/* 1. Répartition par motif de consultation */}
          <div className="bg-surface-base border border-border rounded-lg p-4 shadow-[0_1px_4px_rgba(100,42,133,0.08)]">
            <h2 className="font-display font-bold text-scale-md text-text-primary mb-4">
              Répartition par motif de consultation
            </h2>
            {repartitionService.length === 0 ? (
              <p className="text-text-secondary font-body text-scale-sm">Aucune donnée disponible.</p>
            ) : (
              <BarChart items={repartitionService} />
            )}
          </div>

          {/* 2. Répartition par symptôme */}
          <div className="bg-surface-base border border-border rounded-lg p-4 shadow-[0_1px_4px_rgba(100,42,133,0.08)]">
            <h2 className="font-display font-bold text-scale-md text-text-primary mb-4">
              Répartition par symptôme
            </h2>
            {repartitionSymptome.length === 0 ? (
              <p className="text-text-secondary font-body text-scale-sm">Aucune donnée disponible.</p>
            ) : (
              <BarChart items={repartitionSymptome} />
            )}
          </div>

          {/* 3. Répartition par résultat */}
          <div className="bg-surface-base border border-border rounded-lg p-4 shadow-[0_1px_4px_rgba(100,42,133,0.08)]">
            <h2 className="font-display font-bold text-scale-md text-text-primary mb-4">
              Répartition par résultat
            </h2>
            {repartitionResultat.length === 0 ? (
              <p className="text-text-secondary font-body text-scale-sm">Aucune donnée disponible.</p>
            ) : (
              <BarChart items={repartitionResultat} />
            )}
          </div>

          {/* 4. Répartition par source de découverte */}
          <div className="bg-surface-base border border-border rounded-lg p-4 shadow-[0_1px_4px_rgba(100,42,133,0.08)]">
            <h2 className="font-display font-bold text-scale-md text-text-primary mb-4">
              Répartition par source de découverte
            </h2>
            {repartitionSource.length === 0 ? (
              <p className="text-text-secondary font-body text-scale-sm">Aucune donnée disponible.</p>
            ) : (
              <BarChart items={repartitionSource} />
            )}
          </div>

          {/* 5. Répartition par motif d'annulation */}
          <div className="bg-surface-base border border-border rounded-lg p-4 shadow-[0_1px_4px_rgba(100,42,133,0.08)]">
            <h2 className="font-display font-bold text-scale-md text-text-primary mb-4">
              Répartition par motif d'annulation
            </h2>
            {repartitionMotifAnnulation.length === 0 ? (
              <p className="text-text-secondary font-body text-scale-sm">Aucune donnée disponible.</p>
            ) : (
              <BarChart items={repartitionMotifAnnulation} />
            )}
          </div>

          {/* 6. Nuage de mots des symptômes */}
          <div className="bg-surface-base border border-border rounded-lg p-4 shadow-[0_1px_4px_rgba(100,42,133,0.08)]">
            <h2 className="font-display font-bold text-scale-md text-text-primary mb-4">
              Nuage de mots — symptômes
            </h2>
            <WordCloud motifs={tousMotifs} />
          </div>

          {/* 7. Évolution du volume mois par mois */}
          <div className="bg-surface-base border border-border rounded-lg p-4 shadow-[0_1px_4px_rgba(100,42,133,0.08)]">
            <h2 className="font-display font-bold text-scale-md text-text-primary mb-4">
              Évolution du volume mois par mois
            </h2>
            <EvolutionChart consultations={consultationsFiltrees} />
          </div>
        </div>
      )}

      <EditDemandeModal
        showTel={false}
        demande={editingDemande && {
          id: editingDemande.id,
          identifiant_unique: editingDemande.identifiantUnique,
          tel: editingDemande.tel,
          canal: editingDemande.canal as CanalContact,
          heure_arrivee_patiente: editingDemande.heureArriveePatiente,
          message_patiente: editingDemande.messagePatiente,
        }}
        onClose={() => setEditingDemande(null)}
      />

      <DemandeStatutPanel
        demande={editingStatut && ({
          id: editingStatut.id,
          identifiant_unique: editingStatut.identifiantUnique,
          tel: editingStatut.tel,
          canal: editingStatut.canal as CanalContact,
          heure_arrivee_patiente: editingStatut.heureArriveePatiente,
          statut: editingStatut.statut,
          notes: editingStatut.notes,
          motif_annulation: editingStatut.motifAnnulation,
          motif_annulation_autre: editingStatut.motifAnnulationAutre,
          justificatif_depassement: editingStatut.justificatifDepassement,
          justificatif_depassement_autre: editingStatut.justificatifDepassementAutre,
          sf_assignee: editingStatut.sfNom !== '—' ? { prenom: editingStatut.sfPrenom, nom: editingStatut.sfNom } : null,
        } satisfies DemandeStatutEditable)}
        onClose={() => setEditingStatut(null)}
      />

      <EditRapportModal
        consultation={editingRapport}
        onClose={() => setEditingRapport(null)}
      />

      <Modal
        isOpen={deletingDemande !== null}
        title={`Supprimer ${deletingDemande?.identifiantUnique ?? ''} ?`}
        onClose={() => setDeletingDemande(null)}
        onConfirm={() => {
          if (!deletingDemande) return
          deleteDemande.mutate(deletingDemande.id, {
            onSuccess: () => setDeletingDemande(null),
          })
        }}
        confirmLabel={deleteDemande.isPending ? 'Suppression…' : 'Supprimer'}
        cancelLabel="Annuler"
        variant="danger"
        loading={deleteDemande.isPending}
      >
        <p>
          Cette action est irréversible et supprimera définitivement cette demande ainsi que son
          rapport et son suivi éventuel. Impossible si une rémunération a déjà été générée pour
          la sage-femme.
        </p>
      </Modal>
    </div>
  )
}
