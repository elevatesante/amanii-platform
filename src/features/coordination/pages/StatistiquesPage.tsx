import { useState, useEffect, useMemo } from 'react'
import {
  startOfMonth, endOfMonth, startOfWeek, endOfWeek,
  startOfDay, endOfDay, parseISO, format,
} from 'date-fns'
import { fr } from 'date-fns/locale'
import { Button, EmptyState, Skeleton, STATUS_CONFIG } from '@/components/ui'
import { useStatistiques, computeKPIs, computeSfStats, computeTendances, computeCroisements } from '../hooks/useStatistiques'
import { CANAL_LABELS, MOTIF_ANNULATION_LABELS, formatSourceDecouverte } from '../types'
import type { StatsDemande, StatItem, SfStat, Croisement } from '../types'

// ── Palette catégorielle validée (6 teintes, CVD-safe, contraste ≥3:1 sur fond clair) ──
// cf. skill dataviz — assignation fixe, jamais recyclée pour un "statut" (succès/échec).
const CATEGORICAL_PALETTE = ['#ab1d79', '#c96a00', '#1f8a6f', '#6a3fd1', '#b8302f', '#1f6fb8']
import { buildCsv, exportToCsv } from '@/lib/exportTable'

type PeriodeFiltre = 'tout' | 'jour' | 'mois' | 'semaine' | 'personnalisee'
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

function getPeriodDates(
  periode: PeriodeFiltre,
  dateDebut: string,
  dateFin: string,
): { start: string | null; end: string | null } {
  const now = new Date()
  if (periode === 'tout') return { start: null, end: null }
  if (periode === 'jour')    return { start: startOfDay(now).toISOString(), end: endOfDay(now).toISOString() }
  if (periode === 'mois')    return { start: startOfMonth(now).toISOString(), end: endOfMonth(now).toISOString() }
  if (periode === 'semaine') return {
    start: startOfWeek(now, { weekStartsOn: 1 }).toISOString(),
    end: endOfWeek(now, { weekStartsOn: 1 }).toISOString(),
  }
  if (dateDebut && dateFin) return {
    start: parseISO(dateDebut + 'T00:00:00').toISOString(),
    end: parseISO(dateFin + 'T23:59:59').toISOString(),
  }
  if (dateDebut) return { start: parseISO(dateDebut + 'T00:00:00').toISOString(), end: null }
  if (dateFin)   return { start: null, end: parseISO(dateFin + 'T23:59:59').toISOString() }
  return { start: null, end: null }
}

// ── BarChart avec count + % ────────────────────────────────────────────────────

function BarChart({ items, maxItems = 10 }: { items: StatItem[]; maxItems?: number }) {
  const visible = items.slice(0, maxItems)
  const maxCount = Math.max(...visible.map(i => i.count), 1)
  return (
    <div className="space-y-2.5" role="list">
      {visible.map(({ label, count, percent }, idx) => (
        <div key={idx} className="flex items-center gap-3" role="listitem">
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

// ── CSV Export ─────────────────────────────────────────────────────────────────

function buildCsvRows(demandes: StatsDemande[]): { headers: string[]; rows: (string | number)[][] } {
  const headers = [
    'ID consultation', 'Canal', 'Heure arrivée patiente', 'Statut', 'SF assignée',
    'Service', 'Localisation', 'Source de découverte', 'Durée prise en charge (min)',
    'Durée appel (min)', 'Résultat', 'Âge patiente', 'Sexe', "Motif d'annulation",
  ]
  const rows = demandes.map(d => [
    d.identifiant_unique,
    CANAL_LABELS[d.canal] ?? d.canal,
    format(parseISO(d.heure_arrivee_patiente), 'dd/MM/yyyy HH:mm', { locale: fr }),
    STATUS_CONFIG[d.statut].label,
    d.sf_assignee ? `${d.sf_assignee.prenom} ${d.sf_assignee.nom}` : '',
    d.rapport?.service ?? '',
    d.rapport?.ville ?? '',
    formatSourceDecouverte(d.rapport?.source_decouverte),
    d.rapport?.duree_totale_prise_en_charge_s != null ? Math.round(d.rapport.duree_totale_prise_en_charge_s / 60).toString() : '',
    d.rapport?.duree_appel?.toString() ?? '',
    d.rapport?.resultat ?? '',
    d.rapport?.age?.toString() ?? '',
    d.rapport?.sexe ?? '',
    d.motif_annulation ? MOTIF_ANNULATION_LABELS[d.motif_annulation] : '',
  ])
  return { headers, rows }
}

export function buildCsvContent(demandes: StatsDemande[]): string {
  const { headers, rows } = buildCsvRows(demandes)
  return buildCsv(headers, rows)
}

export function exportCSV(demandes: StatsDemande[]) {
  const { headers, rows } = buildCsvRows(demandes)
  exportToCsv(headers, rows, `amanii-stats-${format(new Date(), 'yyyy-MM-dd')}`)
}

function TodayKpiCard({ label, value, accent }: { label: string; value: string | number; accent?: 'green' | 'amber' }) {
  const accentClass = accent === 'green' ? 'text-green-600' : accent === 'amber' ? 'text-amber-600' : 'text-brand-primary'
  return (
    <div className="bg-surface-base border border-border rounded-lg p-3 shadow-[0_1px_4px_rgba(100,42,133,0.08)]">
      <p className="font-body text-scale-xs text-text-hint mb-1">{label}</p>
      <p className={`font-display font-bold text-scale-xl ${accentClass}`}>{value}</p>
    </div>
  )
}

// ── Carte section répartition ─────────────────────────────────────────────────

function SectionCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-surface-base border border-border rounded-lg p-4 shadow-[0_1px_4px_rgba(100,42,133,0.08)]">
      <h2 className="font-display font-bold text-scale-md text-text-primary mb-4">{title}</h2>
      {children}
    </div>
  )
}

// ── Carte cliquable avec détail complet ───────────────────────────────────────

function ChartCard({
  title,
  items,
  maxItems = 10,
  onDetail,
}: {
  title: string
  items: StatItem[]
  maxItems?: number
  onDetail: (section: { title: string; items: StatItem[] }) => void
}) {
  const hasMore = items.length > maxItems
  function openDetail() { onDetail({ title, items }) }
  return (
    <div className="bg-surface-base border border-border rounded-lg p-4 shadow-[0_1px_4px_rgba(100,42,133,0.08)]">
      <div className="flex items-start justify-between gap-2 mb-4">
        <h2 className="font-display font-bold text-scale-md text-text-primary">{title}</h2>
        {hasMore && (
          <button
            type="button"
            onClick={openDetail}
            className="shrink-0 font-body text-scale-xs text-brand-primary hover:underline focus:outline-none"
          >
            Voir tout ({items.length})
          </button>
        )}
      </div>
      <div
        className={hasMore ? 'cursor-pointer' : undefined}
        onClick={hasMore ? openDetail : undefined}
        role={hasMore ? 'button' : undefined}
        aria-label={hasMore ? `Voir le détail de ${title}` : undefined}
        tabIndex={hasMore ? 0 : undefined}
        onKeyDown={hasMore ? e => { if (e.key === 'Enter' || e.key === ' ') openDetail() } : undefined}
      >
        <BarChart items={items} maxItems={maxItems} />
      </div>
    </div>
  )
}

// ── Modal détail complet ───────────────────────────────────────────────────────

function DetailModal({
  section,
  onClose,
}: {
  section: { title: string; items: StatItem[] } | null
  onClose: () => void
}) {
  useEffect(() => {
    if (!section) return
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [section, onClose])

  if (!section) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ backgroundColor: 'rgba(26,10,46,0.5)' }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
      role="dialog"
      aria-modal="true"
      aria-label={section.title}
    >
      <div className="bg-surface-base w-full sm:max-w-lg sm:rounded-xl rounded-t-xl shadow-xl flex flex-col max-h-[85vh]">
        {/* En-tête */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
          <h3 className="font-display font-bold text-scale-md text-text-primary">{section.title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-text-secondary hover:bg-surface-lavender transition-colors"
            aria-label="Fermer"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth={2}>
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        {/* Contenu scrollable */}
        <div className="overflow-y-auto px-5 py-4 flex-1">
          <p className="font-body text-scale-xs text-text-hint mb-4">{section.items.length} catégorie{section.items.length > 1 ? 's' : ''}</p>
          <BarChart items={section.items} maxItems={section.items.length} />
        </div>
      </div>
    </div>
  )
}

// ── Encadré d'analyse (façon "insight") ────────────────────────────────────────

function InsightBox({ children, tone = 'info' }: { children: React.ReactNode; tone?: 'info' | 'warn' }) {
  return (
    <div
      className={`rounded-lg border px-4 py-3 font-body text-scale-sm leading-relaxed text-text-primary ${
        tone === 'warn' ? 'bg-warning-light border-warning/30' : 'bg-surface-lavender border-border'
      }`}
    >
      {children}
    </div>
  )
}

// ── Graphique en barres verticales (séries temporelles) ────────────────────────

function VerticalBarChart({
  items,
  height = 140,
}: {
  items: { label: string; count: number }[]
  height?: number
}) {
  const max = Math.max(...items.map(i => i.count), 1)
  return (
    <div className="flex items-end gap-1" style={{ height }} role="img" aria-label="Graphique en barres">
      {items.map((it, i) => (
        <div key={i} className="flex-1 flex flex-col items-center justify-end h-full min-w-0">
          <span className="font-body text-[10px] text-text-hint mb-0.5 tabular-nums">{it.count > 0 ? it.count : ''}</span>
          <div
            className="w-full bg-brand-primary rounded-t"
            style={{ height: `${it.count > 0 ? Math.max((it.count / max) * 100, 4) : 0}%` }}
          />
          <span className="mt-1 font-body text-[10px] text-text-hint truncate w-full text-center" title={it.label}>
            {it.label}
          </span>
        </div>
      ))}
    </div>
  )
}

// ── Graphique en anneau (répartitions à faible nombre de catégories) ───────────

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) }
}

function describeArc(cx: number, cy: number, rOuter: number, rInner: number, startAngle: number, endAngle: number): string {
  const startOuter = polarToCartesian(cx, cy, rOuter, endAngle)
  const endOuter = polarToCartesian(cx, cy, rOuter, startAngle)
  const startInner = polarToCartesian(cx, cy, rInner, startAngle)
  const endInner = polarToCartesian(cx, cy, rInner, endAngle)
  const largeArc = endAngle - startAngle <= 180 ? 0 : 1
  return [
    `M ${startOuter.x} ${startOuter.y}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 0 ${endOuter.x} ${endOuter.y}`,
    `L ${startInner.x} ${startInner.y}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 1 ${endInner.x} ${endInner.y}`,
    'Z',
  ].join(' ')
}

function DoughnutChart({ items }: { items: StatItem[] }) {
  const total = items.reduce((s, i) => s + i.count, 0)
  let cursor = 0
  const slices = items.map((it, i) => {
    const angle = total > 0 ? (it.count / total) * 360 : 0
    const start = cursor
    const end = cursor + angle
    cursor = end
    return { ...it, start, end, color: CATEGORICAL_PALETTE[i % CATEGORICAL_PALETTE.length] }
  })
  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <svg viewBox="0 0 100 100" className="w-40 h-40 shrink-0" role="img" aria-label="Graphique en anneau">
        {slices.map((s, i) => <path key={i} d={describeArc(50, 50, 45, 28, s.start, s.end)} fill={s.color} />)}
        {slices.map((s, i) => {
          const pct = total > 0 ? Math.round(((s.end - s.start) / 360) * 100) : 0
          if (pct < 5) return null
          const pos = polarToCartesian(50, 50, 36.5, (s.start + s.end) / 2)
          return (
            <text key={i} x={pos.x} y={pos.y} textAnchor="middle" dominantBaseline="middle" fontSize="7" fontWeight="700" fill="#fff">
              {pct}%
            </text>
          )
        })}
      </svg>
      <div className="flex-1 flex flex-col gap-1.5 min-w-0 w-full">
        {slices.map((s, i) => (
          <div key={i} className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
            <span className="font-body text-scale-sm text-text-secondary truncate flex-1" title={s.label}>{s.label}</span>
            <span className="font-body text-scale-sm text-text-primary font-semibold tabular-nums shrink-0">{s.count}</span>
            <span className="font-body text-scale-xs text-text-hint tabular-nums shrink-0 w-10 text-right">{s.percent}%</span>
          </div>
        ))}
      </div>
    </div>
  )
}

// ── Tableau croisé (heatmap) ─────────────────────────────────────────────────────

function HeatmapTable({ croisement }: { croisement: Croisement }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="bg-surface-soft">
            <th className="px-3 py-2 font-body text-scale-xs text-text-hint uppercase tracking-wide border-b border-border whitespace-nowrap">{croisement.rowHeader}</th>
            {croisement.colLabels.map((c, i) => (
              <th key={i} className="px-2 py-2 font-body text-scale-xs text-text-hint uppercase tracking-wide border-b border-border text-center whitespace-nowrap">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {croisement.rowLabels.map((r, ri) => (
            <tr key={ri}>
              <td className="px-3 py-2 font-body text-scale-sm text-text-primary font-medium whitespace-nowrap border-b border-border">
                {r}<br /><span className="font-body text-scale-xs text-text-hint font-normal">n={croisement.nParRow[ri]}</span>
              </td>
              {croisement.colLabels.map((_, ci) => {
                const pct = croisement.pct[ri][ci]
                const alpha = Math.min(pct / 45, 1)
                return (
                  <td
                    key={ci}
                    className="px-2 py-2 text-center border-b border-border font-body text-scale-sm font-semibold tabular-nums"
                    style={{ backgroundColor: `rgba(171,29,121,${alpha.toFixed(2)})`, color: alpha > 0.5 ? '#fff' : 'var(--color-text-primary)' }}
                  >
                    {pct}%
                    <div className="font-normal text-[10px] opacity-80">{croisement.counts[ri][ci]}</div>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ── Tableau détaillé par sage-femme ─────────────────────────────────────────────

function SfStatsTable({ stats }: { stats: SfStat[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-left">
        <thead>
          <tr className="border-b border-border bg-surface-soft">
            <th className="px-3 py-2 font-body text-scale-xs text-text-hint uppercase tracking-wide">Sage-femme</th>
            <th className="px-3 py-2 font-body text-scale-xs text-text-hint uppercase tracking-wide text-right">Total</th>
            <th className="px-3 py-2 font-body text-scale-xs text-text-hint uppercase tracking-wide text-right">Taux résolution</th>
            <th className="px-3 py-2 font-body text-scale-xs text-text-hint uppercase tracking-wide text-right">Durée moy. appel</th>
            <th className="px-3 py-2 font-body text-scale-xs text-text-hint uppercase tracking-wide text-right">Temps moy. prise en charge</th>
          </tr>
        </thead>
        <tbody>
          {stats.map((s, i) => (
            <tr key={i} className="border-b border-border last:border-0">
              <td className="px-3 py-2 font-body text-scale-sm text-text-primary whitespace-nowrap">{s.prenom} {s.nom}</td>
              <td className="px-3 py-2 font-body text-scale-sm text-text-primary text-right tabular-nums">{s.total}</td>
              <td className="px-3 py-2 font-body text-scale-sm text-text-primary text-right tabular-nums">{s.tauxResolution}%</td>
              <td className="px-3 py-2 font-body text-scale-sm text-text-primary text-right tabular-nums">{s.dureeAppelMoyenne != null ? `${s.dureeAppelMoyenne} min` : '—'}</td>
              <td className="px-3 py-2 font-body text-scale-sm text-text-primary text-right tabular-nums">{s.tempsPriseEnChargeMoyen != null ? `${s.tempsPriseEnChargeMoyen} min` : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ── Navigation par onglets ───────────────────────────────────────────────────────

type Onglet = 'apercu' | 'demographie' | 'motifs' | 'croise' | 'sf' | 'temps' | 'qualite'

const ONGLETS: { id: Onglet; label: string }[] = [
  { id: 'apercu',      label: "Vue d'ensemble" },
  { id: 'demographie', label: 'Démographie' },
  { id: 'motifs',      label: 'Motifs & Résultats' },
  { id: 'croise',      label: 'Analyses croisées' },
  { id: 'sf',          label: 'Sages-femmes' },
  { id: 'temps',       label: 'Tendances' },
  { id: 'qualite',     label: 'Qualité & durée' },
]

function TabNav({ active, onChange }: { active: Onglet; onChange: (o: Onglet) => void }) {
  return (
    <div className="flex flex-wrap gap-1 border-b border-border mb-5" role="tablist" aria-label="Sections des statistiques">
      {ONGLETS.map(o => (
        <button
          key={o.id}
          type="button"
          role="tab"
          aria-selected={active === o.id}
          onClick={() => onChange(o.id)}
          className={`px-4 py-2.5 font-body text-scale-sm font-semibold rounded-t-lg -mb-px border-b-2 transition-colors ${
            active === o.id
              ? 'border-brand-primary text-brand-primary'
              : 'border-transparent text-text-hint hover:text-text-secondary hover:bg-surface-soft'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export function StatistiquesPage() {
  const [periode, setPeriode] = useState<PeriodeFiltre>('tout')
  const [dateDebut, setDateDebut] = useState('')
  const [dateFin, setDateFin] = useState('')
  const [showSkeleton, setShowSkeleton] = useState(false)
  const [detailSection, setDetailSection] = useState<{ title: string; items: StatItem[] } | null>(null)
  const [filtreAge, setFiltreAge] = useState<FiltreAge>('tout')
  const [ageMin, setAgeMin] = useState('')
  const [ageMax, setAgeMax] = useState('')
  const [filtreSexe, setFiltreSexe] = useState<FiltreSexe>('tout')
  const [inclureHistorique, setInclureHistorique] = useState(false)
  const [activeTab, setActiveTab] = useState<Onglet>('apercu')

  const { start, end } = useMemo(
    () => getPeriodDates(periode, dateDebut, dateFin),
    [periode, dateDebut, dateFin],
  )

  const { data, isLoading } = useStatistiques({ dateDebut: start, dateFin: end })

  const toutesDemandes = data?.demandes ?? []
  const nbHistorique = useMemo(
    () => toutesDemandes.filter(d => d.est_historique).length,
    [toutesDemandes],
  )
  const demandes = useMemo(
    () => inclureHistorique ? toutesDemandes : toutesDemandes.filter(d => !d.est_historique),
    [toutesDemandes, inclureHistorique],
  )
  const truncated = data?.truncated ?? false
  const kpis = computeKPIs(demandes)

  const hasFilters = filtreSexe !== 'tout' || filtreAge !== 'tout'

  // Nombre de demandes avec questionnaire complété (rapport non null) dans la période
  const nbAvecRapport = useMemo(
    () => demandes.filter(d => d.rapport !== null).length,
    [demandes],
  )

  const demandesFiltrees = useMemo(() => {
    if (!hasFilters) return demandes
    return demandes.filter(d => {
      if (!d.rapport) return false  // les filtres démographiques nécessitent un questionnaire
      if (filtreSexe !== 'tout') {
        const s = normSexe(d.rapport.sexe)
        if (!s || s !== SEXE_NORM[filtreSexe]) return false
      }
      if (filtreAge !== 'tout') {
        const age = d.rapport.age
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
  }, [demandes, filtreSexe, filtreAge, ageMin, ageMax, hasFilters])

  const kpisAffiches = useMemo(
    () => hasFilters ? computeKPIs(demandesFiltrees) : kpis,
    [hasFilters, demandesFiltrees, kpis],
  )

  const demandesActives = hasFilters ? demandesFiltrees : demandes
  const sfStats = useMemo(() => computeSfStats(demandesActives), [demandesActives])
  const tendances = useMemo(() => computeTendances(demandesActives), [demandesActives])
  const croisements = useMemo(() => computeCroisements(demandesActives), [demandesActives])

  const resolutionParType = useMemo(() => {
    const rapports = demandesActives.map(d => d.rapport).filter(Boolean) as NonNullable<StatsDemande['rapport']>[]
    const conseil = rapports.filter(r => r.duree_appel != null && r.duree_appel > 0 && r.duree_appel <= 21)
    const ecoute = rapports.filter(r => r.duree_appel != null && r.duree_appel > 21)
    const tauxPct = (list: typeof rapports) =>
      list.length > 0 ? Math.round((list.filter(r => r.resultat === 'resolu').length / list.length) * 100) : null
    return {
      conseil: { n: conseil.length, tauxResolution: tauxPct(conseil) },
      ecoute: { n: ecoute.length, tauxResolution: tauxPct(ecoute) },
    }
  }, [demandesActives])

  useEffect(() => {
    if (!isLoading) { setShowSkeleton(false); return }
    const t = setTimeout(() => setShowSkeleton(true), 300)
    return () => clearTimeout(t)
  }, [isLoading])

  return (
    <div data-testid="statistiques-page">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <h1 className="font-display font-bold text-scale-xl text-text-primary">Statistiques</h1>
        <div className="flex flex-wrap items-center gap-2 ml-auto">
          <select
            className="px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
            value={periode}
            onChange={e => { setPeriode(e.target.value as PeriodeFiltre); setDateDebut(''); setDateFin('') }}
            aria-label="Filtrer par période"
          >
            <option value="tout">Tout le temps</option>
            <option value="jour">Aujourd'hui</option>
            <option value="semaine">Cette semaine</option>
            <option value="mois">Ce mois-ci</option>
            <option value="personnalisee">Personnalisée</option>
          </select>
          {periode === 'personnalisee' && (
            <>
              <input type="date" className="px-3 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary" value={dateDebut} onChange={e => setDateDebut(e.target.value)} aria-label="Date de début" />
              <input type="date" className="px-3 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary" value={dateFin} onChange={e => setDateFin(e.target.value)} aria-label="Date de fin" />
            </>
          )}
          <Button variant="ghost" size="sm" disabled={isLoading || kpisAffiches.totalDemandes === 0} onClick={() => exportCSV(hasFilters ? demandesFiltrees : demandes)} style={{ minHeight: 44 }}>
            Exporter CSV
          </Button>
        </div>
      </div>

      {/* Historique pré-app — masqué et exclu par défaut pour ne pas mélanger avec le direct */}
      {nbHistorique > 0 && (
        <label className="flex items-center gap-2 mb-4 font-body text-scale-sm text-text-secondary cursor-pointer w-fit">
          <input
            type="checkbox"
            checked={inclureHistorique}
            onChange={e => setInclureHistorique(e.target.checked)}
            className="w-4 h-4 accent-brand-primary"
          />
          Inclure les {nbHistorique} consultation{nbHistorique > 1 ? 's' : ''} importée{nbHistorique > 1 ? 's' : ''} (avant l'app) sur cette période
        </label>
      )}

      {/* Filtres démographiques */}
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <span className="font-body text-scale-sm text-text-secondary shrink-0">Filtres :</span>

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

        {hasFilters && (
          <button
            type="button"
            onClick={() => { setFiltreAge('tout'); setAgeMin(''); setAgeMax(''); setFiltreSexe('tout') }}
            className="font-body text-scale-sm text-text-hint hover:text-text-secondary underline"
          >
            Réinitialiser
          </button>
        )}
        {hasFilters && !isLoading && (
          <span className="font-body text-scale-xs text-text-hint ml-auto">
            {nbAvecRapport === 0
              ? 'Aucun questionnaire complété cette période'
              : `Base : ${nbAvecRapport} questionnaire${nbAvecRapport > 1 ? 's' : ''} complété${nbAvecRapport > 1 ? 's' : ''}`}
          </span>
        )}
      </div>

      {truncated && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4 font-body text-scale-sm text-amber-700">
          Plus de 30 000 demandes sur cette période — les statistiques peuvent être incomplètes. Appliquez un filtre de période.
        </div>
      )}

      <TabNav active={activeTab} onChange={setActiveTab} />

      {/* Contenu de l'onglet actif */}
      {showSkeleton ? (
        <div className="space-y-4">
          <Skeleton className="h-40 rounded-lg" />
          <Skeleton className="h-40 rounded-lg" />
        </div>
      ) : !isLoading && kpisAffiches.totalDemandes === 0 ? (
        hasFilters && nbAvecRapport === 0 ? (
          <div className="bg-surface-lavender border border-border rounded-lg p-5 text-center space-y-3">
            <p className="font-display font-bold text-scale-md text-text-primary">Aucun questionnaire complété cette période</p>
            <p className="font-body text-scale-sm text-text-secondary">
              Les filtres démographiques (âge, sexe) s'appliquent uniquement aux consultations dont le questionnaire SF a été rempli.
              Cette période n'en contient aucune.
            </p>
            <button
              type="button"
              onClick={() => { setPeriode('tout'); setDateDebut(''); setDateFin('') }}
              className="inline-block px-4 py-2 rounded-lg bg-brand-primary text-white font-body text-scale-sm font-medium hover:opacity-90 transition-opacity"
            >
              Voir toutes les périodes
            </button>
          </div>
        ) : (
          <EmptyState
            title="Aucune donnée"
            description={hasFilters ? 'Aucune consultation ne correspond aux filtres sélectionnés.' : 'Aucune donnée pour cette période.'}
          />
        )
      ) : (
        <div className="flex flex-col gap-5">

          {activeTab === 'apercu' && (
            <>
              <section>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <TodayKpiCard label="Demandes"     value={kpisAffiches.totalDemandes} />
                  <TodayKpiCard label="Réalisées"    value={kpisAffiches.totalRealisees} accent="green" />
                  <TodayKpiCard label="Non abouties" value={kpisAffiches.totalNonAbouties} accent="amber" />
                  <TodayKpiCard label="Âge moyen"    value={kpisAffiches.ageMoyen != null ? `${kpisAffiches.ageMoyen} ans` : '—'} />
                </div>
              </section>

              <InsightBox>
                Sur la période sélectionnée, Amanii a traité <strong className="text-brand-primary">{kpisAffiches.totalDemandes} consultation{kpisAffiches.totalDemandes > 1 ? 's' : ''}</strong>,
                {' '}dont {kpisAffiches.totalRealisees} réalisée{kpisAffiches.totalRealisees > 1 ? 's' : ''}. Amanii joue un double rôle : résoudre par téléphone quand c'est possible, et orienter vers le bon professionnel ou centre quand ce n'est pas le cas — voir la répartition détaillée des résultats dans l'onglet <b>Motifs &amp; Résultats</b>.
              </InsightBox>

              {tendances.hebdo.length > 1 && (
                <SectionCard title="Volume hebdomadaire">
                  <VerticalBarChart height={180} items={tendances.hebdo.map(h => ({ label: format(parseISO(h.semaine), 'dd/MM', { locale: fr }), count: h.count }))} />
                </SectionCard>
              )}
            </>
          )}

          {activeTab === 'demographie' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {kpisAffiches.repartitionParTranche.length > 0 && (
                <ChartCard title="Tranche d'âge" items={kpisAffiches.repartitionParTranche} onDetail={setDetailSection} />
              )}
              {kpisAffiches.repartitionParSexe.length > 0 && (
                <SectionCard title="Sexe"><DoughnutChart items={kpisAffiches.repartitionParSexe} /></SectionCard>
              )}
              {kpisAffiches.repartitionParZone.length > 0 && (
                <SectionCard title="Zone géographique"><DoughnutChart items={kpisAffiches.repartitionParZone} /></SectionCard>
              )}
              {kpisAffiches.repartitionParLocalisation.length > 0 && (
                <ChartCard title="Par localisation" items={kpisAffiches.repartitionParLocalisation} onDetail={setDetailSection} />
              )}
            </div>
          )}

          {activeTab === 'motifs' && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {kpisAffiches.repartitionParResultat.length > 0 && (
                  <SectionCard title="Résultat de la consultation"><DoughnutChart items={kpisAffiches.repartitionParResultat} /></SectionCard>
                )}
                {kpisAffiches.repartitionParTypeReclasse.length > 0 && (
                  <SectionCard title="Type d'échange (reclassé sur la durée réelle)"><DoughnutChart items={kpisAffiches.repartitionParTypeReclasse} /></SectionCard>
                )}
              </div>

              <InsightBox tone="warn">
                <b>L'orientation vers un centre ou un autre professionnel n'est pas un échec</b> — c'est souvent le bon résultat : Amanii sert de porte d'entrée et de triage, pas seulement de point de résolution finale par téléphone. Une consultation qui se termine par une orientation a rempli son rôle exactement comme une consultation résolue directement.
              </InsightBox>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {kpisAffiches.repartitionParService.length > 0 && (
                  <ChartCard title="Par motif de consultation" items={kpisAffiches.repartitionParService} onDetail={setDetailSection} />
                )}
                {kpisAffiches.repartitionParSymptome.length > 0 && (
                  <ChartCard title="Par symptôme" items={kpisAffiches.repartitionParSymptome} maxItems={8} onDetail={setDetailSection} />
                )}
                {kpisAffiches.repartitionParSource.length > 0 && (
                  <ChartCard title="Par source de découverte" items={kpisAffiches.repartitionParSource} onDetail={setDetailSection} />
                )}
                {kpisAffiches.repartitionParCanal.length > 0 && (
                  <ChartCard title="Par canal d'entrée" items={kpisAffiches.repartitionParCanal} onDetail={setDetailSection} />
                )}
                {kpisAffiches.repartitionParMotifAnnulation.length > 0 && (
                  <ChartCard title="Par motif d'annulation" items={kpisAffiches.repartitionParMotifAnnulation} onDetail={setDetailSection} />
                )}
              </div>
            </div>
          )}

          {activeTab === 'croise' && (
            <div className="flex flex-col gap-5">
              {croisements.ageResultat && (
                <SectionCard title="Résultat de la consultation par tranche d'âge">
                  <HeatmapTable croisement={croisements.ageResultat} />
                </SectionCard>
              )}
              {croisements.zoneResultat && (
                <SectionCard title="Résultat de la consultation par zone géographique">
                  <HeatmapTable croisement={croisements.zoneResultat} />
                </SectionCard>
              )}
              {croisements.ageMotif && (
                <SectionCard title="Motifs de consultation par tranche d'âge (top 6 motifs)">
                  <HeatmapTable croisement={croisements.ageMotif} />
                </SectionCard>
              )}
              {croisements.zoneMotif && (
                <SectionCard title="Motifs de consultation par zone géographique (top 6 motifs)">
                  <HeatmapTable croisement={croisements.zoneMotif} />
                </SectionCard>
              )}
              {!croisements.ageResultat && !croisements.zoneResultat && !croisements.ageMotif && !croisements.zoneMotif && (
                <EmptyState title="Aucune donnée" description="Pas assez de questionnaires complétés sur cette période pour croiser les données." />
              )}
            </div>
          )}

          {activeTab === 'sf' && (
            <div className="flex flex-col gap-4">
              {sfStats.length > 0 && (
                <ChartCard
                  title="Consultations par sage-femme"
                  items={sfStats.map(s => ({ label: `${s.prenom} ${s.nom}`, count: s.total, percent: kpisAffiches.totalDemandes > 0 ? Math.round((s.total / kpisAffiches.totalDemandes) * 100) : 0 }))}
                  maxItems={sfStats.length}
                  onDetail={setDetailSection}
                />
              )}
              {sfStats.length > 0 && (
                <SectionCard title="Détail par sage-femme">
                  <SfStatsTable stats={sfStats} />
                </SectionCard>
              )}
              {sfStats.length === 0 && (
                <EmptyState title="Aucune donnée" description="Aucune consultation assignée à une sage-femme sur cette période." />
              )}
            </div>
          )}

          {activeTab === 'temps' && (
            <div className="flex flex-col gap-4">
              {tendances.hebdo.length > 1 && (
                <SectionCard title="Volume hebdomadaire">
                  <VerticalBarChart height={180} items={tendances.hebdo.map(h => ({ label: format(parseISO(h.semaine), 'dd/MM', { locale: fr }), count: h.count }))} />
                </SectionCard>
              )}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <SectionCard title="Par jour de la semaine">
                  <VerticalBarChart items={tendances.parJour.map(j => ({ label: j.label, count: j.count }))} />
                </SectionCard>
                <SectionCard title="Par heure de la journée">
                  <VerticalBarChart items={tendances.parHeure.map(h => ({ label: `${h.heure}h`, count: h.count }))} />
                </SectionCard>
              </div>
            </div>
          )}

          {activeTab === 'qualite' && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <TodayKpiCard label="⏱ Temps moyen prise en charge" value={kpisAffiches.tempsMoyenPriseEnChargeMin != null ? `${kpisAffiches.tempsMoyenPriseEnChargeMin} min` : '—'} />
                <TodayKpiCard label="⏳ Temps moyen avant saisie CC" value={kpisAffiches.tempsMoyenAttributionMin != null ? `${kpisAffiches.tempsMoyenAttributionMin} min` : '—'} />
                <TodayKpiCard label="📞 Durée moyenne consultation"  value={kpisAffiches.tempsMoyenConsultationMin != null ? `${kpisAffiches.tempsMoyenConsultationMin} min` : '—'} />
              </div>
              {resolutionParType.conseil.tauxResolution != null && resolutionParType.ecoute.tauxResolution != null && (
                <InsightBox>
                  Les échanges <strong className="text-brand-primary">Conseil (≤ 21 min)</strong> ont un taux de résolution de{' '}
                  <strong className="text-brand-primary">{resolutionParType.conseil.tauxResolution}%</strong> ({resolutionParType.conseil.n} échanges),
                  {' '}contre <strong className="text-brand-primary">{resolutionParType.ecoute.tauxResolution}%</strong> pour les échanges{' '}
                  <strong className="text-brand-primary">Écoute (&gt; 21 min)</strong> ({resolutionParType.ecoute.n} échanges).
                </InsightBox>
              )}
            </>
          )}
        </div>
      )}

      <DetailModal section={detailSection} onClose={() => setDetailSection(null)} />
    </div>
  )
}
