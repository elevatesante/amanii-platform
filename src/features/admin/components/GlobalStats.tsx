import { useEffect, useState } from 'react'
import { Skeleton } from '@/components/ui'
import type { AdminStats, PeriodeDashboard } from '@/features/admin/types'

function buildKpiConfig(periode: PeriodeDashboard) {
  const demandesLabel =
    periode === 'jour'        ? "Demandes aujourd'hui"    :
    periode === 'semaine'     ? 'Demandes cette semaine'  :
    periode === 'mois'        ? 'Demandes ce mois'        :
    periode === 'trimestre'   ? 'Demandes ce trimestre'   :
    periode === 'personnalise'? 'Demandes (période)'      :
                                'Demandes au total'

  return [
    { key: 'teleconseilsRealises',       label: 'Téléconseils réalisés',    suffix: '' },
    { key: 'sfActives',                  label: 'Sages-femmes actives',     suffix: '' },
    { key: 'demandesPeriode',            label: demandesLabel,               suffix: '' },
    { key: 'suivisEnAttenteAttribution', label: 'Suivis en attente',        suffix: '' },
    { key: 'tauxRealisation',            label: 'Taux de réalisation',      suffix: ' %' },
    { key: 'tempsMoyenPriseEnChargeMin', label: 'Temps moyen prise en charge', suffix: ' min' },
  ] as const
}

interface GlobalStatsProps {
  stats: AdminStats | undefined
  isLoading: boolean
  periode: PeriodeDashboard
}

export function GlobalStats({ stats, isLoading, periode }: GlobalStatsProps) {
  const [showSkeleton, setShowSkeleton] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setShowSkeleton(true), 300)
    return () => clearTimeout(t)
  }, [])

  if (isLoading && !showSkeleton) return null

  const kpiConfig = buildKpiConfig(periode)

  if (isLoading && showSkeleton) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {kpiConfig.map(({ key }) => (
          <div
            key={key}
            className="bg-surface-base border border-border rounded-lg shadow-level-1 p-6"
          >
            <Skeleton height={36} className="w-1/2 mb-2" />
            <Skeleton height={16} className="w-3/4" />
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
      {kpiConfig.map(({ key, label, suffix }) => (
        <div
          key={key}
          className="bg-surface-base border border-border rounded-lg shadow-level-1 p-6"
        >
          <p className="font-display font-bold text-scale-2xl text-brand-primary">
            {stats?.[key] ?? '—'}
            {(stats?.[key] ?? null) !== null ? suffix : ''}
          </p>
          <p className="font-body text-scale-sm text-text-secondary mt-1">{label}</p>
        </div>
      ))}
    </div>
  )
}
