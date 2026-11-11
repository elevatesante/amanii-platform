import { useMemo, useState, useCallback } from 'react'
import { format, parseISO, startOfWeek, endOfWeek } from 'date-fns'
import { fr } from 'date-fns/locale'
import { Card, EmptyState, Skeleton } from '@/components/ui'
import { cn } from '@/lib/utils'
import { useGains } from '@/features/sf/hooks/useGains'
import { useGainsSemaine, useGainsCustom } from '@/features/sf/hooks/useGainsByDateRange'
import { formatMontantFCFA } from '@/lib/utils'
import type { MoisGains } from '@/features/sf/hooks/useGains'
import type { GainsPeriode } from '@/features/sf/hooks/useGainsByDateRange'

type Periode = 'semaine' | 'mois' | 'annee' | 'personnalise'

const PERIODE_LABELS: Record<Periode, string> = {
  semaine: 'Cette semaine',
  mois: 'Ce mois',
  annee: 'Cette année',
  personnalise: 'Personnalisé',
}

const today = new Date()

function aggregateMois(moisList: MoisGains[]): GainsPeriode {
  return {
    montant_total_du: moisList.reduce((s, m) => s + m.montant_total_du, 0),
    nb_teleconseils: moisList.reduce((s, m) => s + m.nb_teleconseils, 0),
    verse: moisList.reduce((s, m) => s + m.verse, 0),
    en_attente: moisList.reduce((s, m) => s + m.en_attente, 0),
    derniere_date_paiement:
      moisList.find((m) => m.derniere_date_paiement)?.derniere_date_paiement ?? null,
  }
}

function StatsCard({ stats, label }: { stats: GainsPeriode; label: string }) {
  return (
    <Card>
      <p className="font-body text-scale-sm text-text-hint mb-1">{label}</p>
      <p className="font-display font-extrabold text-scale-2xl text-brand-primary">
        {formatMontantFCFA(stats.montant_total_du)}
      </p>
      <p className="font-body text-scale-sm text-text-secondary mt-1">
        {stats.nb_teleconseils} téléconseil{stats.nb_teleconseils > 1 ? 's' : ''} réalisé{stats.nb_teleconseils > 1 ? 's' : ''}
      </p>
      <div className="mt-3 flex flex-col gap-1.5 pt-3 border-t border-border">
        <div className="flex items-center justify-between">
          <span className="font-body text-scale-sm text-text-secondary">Versé</span>
          <span className="font-body font-medium text-scale-sm text-success">
            {formatMontantFCFA(stats.verse)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="font-body text-scale-sm text-text-secondary">En attente</span>
          <span className="font-body font-medium text-scale-sm text-warning">
            {formatMontantFCFA(stats.en_attente)}
          </span>
        </div>
        {stats.derniere_date_paiement && (
          <div className="flex items-center justify-between pt-1 border-t border-border mt-1">
            <span className="font-body text-scale-sm text-text-hint">Dernier paiement</span>
            <span className="font-body text-scale-sm text-text-secondary">
              {format(parseISO(stats.derniere_date_paiement), 'd MMM yyyy', { locale: fr })}
            </span>
          </div>
        )}
      </div>
    </Card>
  )
}

export function GainsPage() {
  const [periode, setPeriode] = useState<Periode>('mois')
  const [dateDebut, setDateDebut] = useState('')
  const [dateFin, setDateFin] = useState('')
  const [expandedMois, setExpandedMois] = useState<Set<string>>(new Set())

  const toggleExpand = useCallback((mois: string) => {
    setExpandedMois(prev => {
      const next = new Set(prev)
      if (next.has(mois)) next.delete(mois)
      else next.add(mois)
      return next
    })
  }, [])

  const { data, isLoading: isLoadingMois } = useGains()
  const { data: gainsSemaine, isLoading: isLoadingSemaine } = useGainsSemaine()
  const { data: gainsCustom, isLoading: isLoadingCustom } = useGainsCustom(
    periode === 'personnalise' ? dateDebut || null : null,
    periode === 'personnalise' ? dateFin || null : null,
  )

  const statsFromMois = useMemo<GainsPeriode | null>(() => {
    if (!data) return null
    const currentYear = format(today, 'yyyy')
    const allMois = [
      ...(data.mois_courant ? [data.mois_courant] : []),
      ...data.historique,
    ]
    if (periode === 'mois') {
      return data.mois_courant ? aggregateMois([data.mois_courant]) : null
    }
    if (periode === 'annee') {
      const thisYear = allMois.filter((m) => m.mois.startsWith(currentYear))
      return thisYear.length > 0 ? aggregateMois(thisYear) : null
    }
    return null
  }, [data, periode])

  const isLoading =
    (periode === 'semaine' && isLoadingSemaine) ||
    ((periode === 'mois' || periode === 'annee') && isLoadingMois) ||
    (periode === 'personnalise' && isLoadingCustom)

  const allMois = [
    ...(data?.mois_courant ? [data.mois_courant] : []),
    ...(data?.historique ?? []),
  ]

  const statsToShow: GainsPeriode | null = (() => {
    if (periode === 'semaine') return gainsSemaine ?? null
    if (periode === 'personnalise') return gainsCustom ?? null
    return statsFromMois
  })()

  const periodeLabel = (() => {
    if (periode === 'semaine') {
      const mon = format(startOfWeek(today, { weekStartsOn: 1 }), 'd MMM', { locale: fr })
      const sun = format(endOfWeek(today, { weekStartsOn: 1 }), 'd MMM', { locale: fr })
      return `${mon} – ${sun}`
    }
    if (periode === 'mois') return format(today, 'MMMM yyyy', { locale: fr })
    if (periode === 'annee') return format(today, 'yyyy')
    return dateDebut && dateFin
      ? `${format(parseISO(dateDebut), 'd MMM yyyy', { locale: fr })} – ${format(parseISO(dateFin), 'd MMM yyyy', { locale: fr })}`
      : 'Période personnalisée'
  })()

  return (
    <div className="pt-6 pb-8 flex flex-col gap-6">
      <h1 className="font-display font-bold text-scale-lg text-text-primary">Gains</h1>

      {/* Sélecteur de période */}
      <div className="grid grid-cols-2 gap-2">
        {(Object.keys(PERIODE_LABELS) as Periode[]).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setPeriode(p)}
            className={cn(
              'py-2 px-3 rounded-xl font-body font-medium text-scale-sm transition-colors',
              periode === p
                ? 'bg-brand-primary text-white'
                : 'bg-surface-lavender text-text-secondary hover:bg-surface-lavender/80',
            )}
          >
            {PERIODE_LABELS[p]}
          </button>
        ))}
      </div>

      {/* Plage personnalisée */}
      {periode === 'personnalise' && (
        <div className="flex gap-3 items-end">
          <div className="flex-1">
            <label className="block font-body text-scale-xs text-text-hint mb-1">Du</label>
            <input
              type="date"
              value={dateDebut}
              onChange={(e) => setDateDebut(e.target.value)}
              className="w-full rounded-lg border border-border bg-surface-soft px-3 py-2 font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
            />
          </div>
          <div className="flex-1">
            <label className="block font-body text-scale-xs text-text-hint mb-1">Au</label>
            <input
              type="date"
              value={dateFin}
              onChange={(e) => setDateFin(e.target.value)}
              className="w-full rounded-lg border border-border bg-surface-soft px-3 py-2 font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
            />
          </div>
        </div>
      )}

      {/* Carte stats */}
      {isLoading ? (
        <Skeleton height={160} className="rounded-lg" />
      ) : statsToShow ? (
        <StatsCard stats={statsToShow} label={periodeLabel} />
      ) : periode === 'personnalise' && (!dateDebut || !dateFin) ? (
        <div className="rounded-xl border border-border bg-surface-soft p-4 text-center">
          <p className="font-body text-scale-sm text-text-hint">
            Sélectionnez une période pour afficher vos gains.
          </p>
        </div>
      ) : (
        <EmptyState
          title="Aucun gain sur cette période"
          description="Aucune activité enregistrée."
        />
      )}

      {/* Historique mensuel */}
      {allMois.length > 0 && (
        <section>
          <h2 className="font-display font-bold text-scale-base text-text-primary mb-3">
            Historique
          </h2>
          <div className="flex flex-col gap-2">
            {allMois.map((mois) => {
              const isExpanded = expandedMois.has(mois.mois)
              return (
                <div
                  key={mois.mois}
                  className="rounded-lg border border-border bg-surface-soft overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => toggleExpand(mois.mois)}
                    className="w-full flex items-center justify-between py-3 px-4 text-left"
                  >
                    <div>
                      <p className="font-body font-medium text-scale-sm text-text-primary capitalize">
                        {format(parseISO(mois.mois), 'MMMM yyyy', { locale: fr })}
                      </p>
                      <p className="font-body text-scale-xs text-text-hint">
                        {mois.nb_teleconseils} téléconseil{mois.nb_teleconseils > 1 ? 's' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="text-right">
                        <p className="font-body font-semibold text-scale-sm text-brand-primary">
                          {formatMontantFCFA(mois.montant_total_du)}
                        </p>
                        {mois.verse > 0 && (
                          <p className="font-body text-scale-xs text-success">
                            {formatMontantFCFA(mois.verse)} versé
                          </p>
                        )}
                      </div>
                      <span className="text-text-hint text-scale-xs">{isExpanded ? '▲' : '▼'}</span>
                    </div>
                  </button>

                  {isExpanded && mois.teleconseils.length > 0 && (
                    <div className="border-t border-border divide-y divide-border/50">
                      {mois.teleconseils.map((tc) => (
                        <div
                          key={tc.teleconseil_id}
                          className="flex items-center justify-between px-4 py-2.5"
                        >
                          <div>
                            <p className="font-body font-medium text-scale-sm text-text-primary">
                              {tc.identifiant_unique ?? '—'}
                            </p>
                            {tc.heure_dispatch && (
                              <p className="font-body text-scale-xs text-text-hint">
                                {format(parseISO(tc.heure_dispatch), 'd MMM à HH:mm', { locale: fr })}
                              </p>
                            )}
                          </div>
                          <p className="font-body font-semibold text-scale-sm text-brand-primary">
                            {formatMontantFCFA(tc.montant)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}
