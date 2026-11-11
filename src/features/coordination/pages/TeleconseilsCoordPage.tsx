import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { format, parseISO, startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth, subMonths, startOfYear, endOfYear } from 'date-fns'
import { fr } from 'date-fns/locale'
import { StatusBadge, STATUS_CONFIG, EmptyState, Skeleton } from '@/components/ui'
import { useTeleconseils } from '../hooks/useTeleconseils'
import { DemandeStatutPanel } from '../components/DemandeStatutPanel'
import { PriseEnChargeLigne } from '../components/PriseEnChargeLigne'
import {
  CANAL_LABELS,
  MOTIF_ANNULATION_LABELS,
  STATUT_FILTRE_ANNULE_NON_REALISE,
  matchStatutFiltre,
} from '../types'
import type { MotifAnnulation } from '../types'

// ─── TYPES ────────────────────────────────────────────────────────────────────

type PeriodKey = 'today' | 'week' | 'month' | '3months' | 'year' | 'custom'

const PERIOD_LABELS: Record<PeriodKey, string> = {
  today: "Aujourd'hui",
  week: 'Cette semaine',
  month: 'Ce mois-ci',
  '3months': '3 derniers mois',
  year: 'Cette année',
  custom: 'Personnalisée',
}

// ─── HELPERS ─────────────────────────────────────────────────────────────────

function getDateRange(
  period: PeriodKey,
  dateDebut: string,
  dateFin: string,
): { start: Date | null; end: Date | null } {
  const now = new Date()
  switch (period) {
    case 'today':
      return { start: startOfDay(now), end: endOfDay(now) }
    case 'week':
      return { start: startOfWeek(now, { weekStartsOn: 1 }), end: endOfWeek(now, { weekStartsOn: 1 }) }
    case 'month':
      return { start: startOfMonth(now), end: endOfMonth(now) }
    case '3months':
      return { start: subMonths(now, 3), end: now }
    case 'year':
      return { start: startOfYear(now), end: endOfYear(now) }
    case 'custom':
      return {
        start: dateDebut ? parseISO(dateDebut + 'T00:00:00') : null,
        end: dateFin ? parseISO(dateFin + 'T23:59:59') : null,
      }
  }
}

// ─── PAGE ─────────────────────────────────────────────────────────────────────

export function TeleconseilsCoordPage() {
  const { data: demandes = [], isLoading } = useTeleconseils()
  const navigate = useNavigate()
  const [showSkeleton, setShowSkeleton] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  // Filters
  const [period, setPeriod] = useState<PeriodKey>('today')
  const [dateDebut, setDateDebut] = useState('')
  const [dateFin, setDateFin] = useState('')
  const [filterStatut, setFilterStatut] = useState('')
  const [filterSf, setFilterSf] = useState('')
  const [filterRecherche, setFilterRecherche] = useState('')
  const [filterMotifAnnulation, setFilterMotifAnnulation] = useState<MotifAnnulation | ''>('')

  const selectedDemande = demandes.find((d) => d.id === selectedId) ?? null

  useEffect(() => {
    if (!isLoading) { setShowSkeleton(false); return }
    const t = setTimeout(() => setShowSkeleton(true), 300)
    return () => clearTimeout(t)
  }, [isLoading])

  // Build unique SF list for filter
  const sfOptions = useMemo(() => {
    const names = new Set<string>()
    demandes.forEach((d) => {
      if (d.sf_assignee) names.add(`${d.sf_assignee.prenom} ${d.sf_assignee.nom}`)
    })
    return Array.from(names).sort()
  }, [demandes])

  // Apply period + other filters
  const displayDemandes = useMemo(() => {
    const { start, end } = getDateRange(period, dateDebut, dateFin)
    return demandes.filter((d) => {
      const ts = parseISO(d.heure_arrivee_patiente).getTime()
      if (start && ts < start.getTime()) return false
      if (end && ts > end.getTime()) return false
      if (!matchStatutFiltre(d.statut, filterStatut)) return false
      if (filterMotifAnnulation && d.motif_annulation !== filterMotifAnnulation) return false
      if (filterSf) {
        const sfName = d.sf_assignee ? `${d.sf_assignee.prenom} ${d.sf_assignee.nom}` : ''
        if (sfName !== filterSf) return false
      }
      if (filterRecherche.trim()) {
        const q = filterRecherche.trim().toLowerCase()
        const sfName = d.sf_assignee ? `${d.sf_assignee.prenom} ${d.sf_assignee.nom}`.toLowerCase() : ''
        if (!sfName.includes(q) && !d.tel.replace(/\D/g, '').includes(q.replace(/\D/g, ''))) return false
      }
      return true
    })
  }, [demandes, period, dateDebut, dateFin, filterStatut, filterMotifAnnulation, filterSf, filterRecherche])

  const PERIOD_KEYS: PeriodKey[] = ['today', 'week', 'month', '3months', 'year', 'custom']

  return (
    <div data-testid="teleconseils-coord-page">
      {/* Header */}
      <div className="flex items-center gap-3 mb-4">
        <h1 className="font-display font-bold text-scale-xl text-text-primary">Téléconseils</h1>
        {!isLoading && (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-surface-lavender text-brand-primary font-body font-bold text-scale-sm">
            {displayDemandes.length}
          </span>
        )}
      </div>

      {/* Period filter tabs */}
      <div className="flex flex-wrap gap-1.5 mb-4">
        {PERIOD_KEYS.map((key) => (
          <button
            key={key}
            onClick={() => { setPeriod(key); if (key !== 'custom') { setDateDebut(''); setDateFin('') } }}
            className={`px-3 py-1.5 rounded-full font-body text-scale-xs font-medium transition-colors ${
              period === key
                ? 'bg-brand-primary text-white'
                : 'bg-surface-soft text-text-secondary hover:bg-surface-lavender'
            }`}
          >
            {PERIOD_LABELS[key]}
          </button>
        ))}
      </div>

      {/* Custom date pickers */}
      {period === 'custom' && (
        <div className="flex gap-2 mb-4">
          <input
            type="date"
            value={dateDebut}
            onChange={(e) => setDateDebut(e.target.value)}
            className="flex-1 h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
            aria-label="Date de début"
          />
          <input
            type="date"
            value={dateFin}
            onChange={(e) => setDateFin(e.target.value)}
            className="flex-1 h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
            aria-label="Date de fin"
          />
        </div>
      )}

      {/* Additional filters */}
      <div className="flex gap-2 mb-4 flex-wrap">
        <select
          value={filterStatut}
          onChange={(e) => {
            setFilterStatut(e.target.value)
            if (e.target.value !== STATUT_FILTRE_ANNULE_NON_REALISE) setFilterMotifAnnulation('')
          }}
          className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
          aria-label="Filtrer par statut"
        >
          <option value="">Tous les statuts</option>
          {(Object.keys(STATUS_CONFIG) as (keyof typeof STATUS_CONFIG)[])
            .filter((s) => s !== 'non_realise')
            .map((s) => (
              <option key={s} value={s === 'annule' ? STATUT_FILTRE_ANNULE_NON_REALISE : s}>
                {STATUS_CONFIG[s].label}
              </option>
            ))}
        </select>

        {filterStatut === STATUT_FILTRE_ANNULE_NON_REALISE && (
          <select
            value={filterMotifAnnulation}
            onChange={(e) => setFilterMotifAnnulation((e.target.value as MotifAnnulation) || '')}
            className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
            aria-label="Filtrer par motif d'annulation"
          >
            <option value="">Tous les motifs</option>
            {(Object.keys(MOTIF_ANNULATION_LABELS) as MotifAnnulation[]).map((m) => (
              <option key={m} value={m}>{MOTIF_ANNULATION_LABELS[m]}</option>
            ))}
          </select>
        )}

        <select
          value={filterSf}
          onChange={(e) => setFilterSf(e.target.value)}
          className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
          aria-label="Filtrer par sage-femme"
        >
          <option value="">Toutes les sages-femmes</option>
          {sfOptions.map((name) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>

        <input
          type="search"
          value={filterRecherche}
          onChange={(e) => setFilterRecherche(e.target.value)}
          placeholder="Rechercher (nom SF ou téléphone)…"
          className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary min-w-0 flex-1 max-w-xs"
          aria-label="Rechercher par nom ou téléphone"
        />

        {(filterStatut || filterSf || filterRecherche || filterMotifAnnulation) && (
          <button
            onClick={() => { setFilterStatut(''); setFilterMotifAnnulation(''); setFilterSf(''); setFilterRecherche('') }}
            className="h-9 px-3 rounded-lg border border-border text-text-hint font-body text-scale-xs hover:text-brand-primary hover:border-brand-primary transition-colors"
          >
            Effacer filtres
          </button>
        )}
      </div>

      {/* List */}
      {showSkeleton ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-14 rounded-lg" />
          <Skeleton className="h-14 rounded-lg" />
          <Skeleton className="h-14 rounded-lg" />
          <Skeleton className="h-14 rounded-lg" />
        </div>
      ) : displayDemandes.length === 0 ? (
        <EmptyState title="Aucun téléconseil" description="Aucune demande pour cette période." />
      ) : (
        <div className="flex flex-col gap-1.5">
          {/* Column headers */}
          <div className="hidden md:grid grid-cols-[auto_1fr_1fr_1fr_auto] gap-3 px-4 py-1.5 font-body text-scale-xs text-text-hint font-medium uppercase tracking-wide">
            <span className="w-32">Date / Heure</span>
            <span>Canal</span>
            <span>Sage-femme</span>
            <span>Statut</span>
            <span className="w-24 text-right">Réf.</span>
          </div>

          {displayDemandes.map((demande) => (
            <div
              key={demande.id}
              className="bg-surface-base border border-border rounded-lg px-4 py-3 cursor-pointer hover:shadow-[0_2px_8px_rgba(100,42,133,0.10)] hover:border-brand-primary/30 transition-all"
              // Clic → la conversation WhatsApp de la patiente (Sophietall, 2026-11-04) ; le statut
              // se modifie avec le bouton « Statut » de la carte.
              onClick={() => navigate(`/coordination/whatsapp?tel=${encodeURIComponent(demande.tel)}`)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(`/coordination/whatsapp?tel=${encodeURIComponent(demande.tel)}`) } }}
              role="button"
              tabIndex={0}
              aria-label={`Téléconseil ${demande.identifiant_unique} — ouvrir la conversation WhatsApp`}
              style={{ minHeight: 44 }}
            >
              <div className="grid md:grid-cols-[auto_1fr_1fr_1fr_auto] gap-3 items-center">
                {/* Date / Heure */}
                <div className="w-32 shrink-0">
                  <div className="font-body font-medium text-scale-sm text-text-primary">
                    {format(parseISO(demande.heure_arrivee_patiente), 'dd/MM/yyyy', { locale: fr })}
                  </div>
                  <div className="font-body text-scale-xs text-text-hint">
                    {format(parseISO(demande.heure_arrivee_patiente), 'HH:mm', { locale: fr })}
                  </div>
                </div>

                {/* Canal */}
                <div className="font-body text-scale-sm text-text-secondary flex items-center gap-1.5 flex-wrap">
                  {CANAL_LABELS[demande.canal] ?? demande.canal}
                  {demande.type === 'suivi' && (
                    <span className="inline-flex px-1.5 py-0.5 rounded-full bg-surface-lavender text-brand-primary font-body text-scale-xs">
                      Suivi
                    </span>
                  )}
                  {demande.suivi_prescrit && (
                    <span className="inline-flex px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 font-body text-scale-xs">
                      Suivi prescrit
                    </span>
                  )}
                  {demande.orientation_prescrite && (
                    <span className="inline-flex px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700 font-body text-scale-xs">
                      Orientation
                    </span>
                  )}
                </div>

                {/* SF */}
                <div className="font-body text-scale-sm text-text-secondary">
                  {demande.sf_assignee
                    ? `${demande.sf_assignee.prenom} ${demande.sf_assignee.nom}`
                    : <span className="text-text-hint">—</span>
                  }
                  <PriseEnChargeLigne demande={demande} />
                </div>

                {/* Statut */}
                <div className="flex items-center gap-2 flex-wrap">
                  <StatusBadge status={demande.statut} />
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setSelectedId(demande.id) }}
                    onKeyDown={(e) => e.stopPropagation()}
                    className="px-2 py-0.5 rounded border border-border font-body text-scale-xs text-text-secondary hover:text-brand-primary hover:border-brand-primary/40"
                  >
                    Statut
                  </button>
                  {demande.motif_annulation && (
                    <div className="font-body text-scale-xs text-text-hint mt-0.5">
                      {MOTIF_ANNULATION_LABELS[demande.motif_annulation]}
                    </div>
                  )}
                </div>

                {/* Réf */}
                <div className="w-24 text-right font-body text-scale-xs text-text-hint font-medium">
                  {demande.identifiant_unique}
                  {demande.est_historique && (
                    <span className="ml-1.5 inline-flex px-1.5 py-0.5 rounded-full bg-surface-lavender text-brand-primary font-body text-scale-xs align-middle whitespace-nowrap">
                      Historique
                    </span>
                  )}
                </div>
              </div>

              {/* Mobile: extra info */}
              <div className="md:hidden mt-1.5 pt-1.5 border-t border-border flex items-center justify-between">
                <span className="font-body text-scale-xs text-text-hint">
                  {demande.identifiant_unique}
                  {demande.est_historique && (
                    <span className="ml-1.5 inline-flex px-1.5 py-0.5 rounded-full bg-surface-lavender text-brand-primary font-body text-scale-xs align-middle">
                      Historique
                    </span>
                  )}
                </span>
                <StatusBadge status={demande.statut} />
              </div>
            </div>
          ))}
        </div>
      )}

      <DemandeStatutPanel demande={selectedDemande} onClose={() => setSelectedId(null)} />
    </div>
  )
}
