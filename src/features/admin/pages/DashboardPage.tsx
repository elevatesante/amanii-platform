import { useState, useMemo } from 'react'
import {
  startOfDay, endOfDay,
  startOfWeek, endOfWeek,
  startOfMonth, endOfMonth,
  startOfQuarter, endOfQuarter,
  parseISO,
} from 'date-fns'
import { useAdminStats } from '@/features/admin/hooks/useAdminStats'
import { GlobalStats } from '@/features/admin/components/GlobalStats'
import type { PeriodeFiltre } from '@/features/admin/types'

const PERIODES: { value: PeriodeFiltre; label: string }[] = [
  { value: 'jour',        label: "Aujourd'hui" },
  { value: 'semaine',     label: 'Cette semaine' },
  { value: 'mois',        label: 'Ce mois-ci' },
  { value: 'trimestre',   label: 'Ce trimestre' },
  { value: 'personnalise', label: 'Personnalisé' },
]

function computeDates(
  periode: PeriodeFiltre,
  customDebut: string,
  customFin: string,
): { dateDebut: string | null; dateFin: string | null } {
  const now = new Date()
  if (periode === 'jour')      return { dateDebut: startOfDay(now).toISOString(),    dateFin: endOfDay(now).toISOString() }
  if (periode === 'semaine')   return { dateDebut: startOfWeek(now, { weekStartsOn: 1 }).toISOString(), dateFin: endOfWeek(now, { weekStartsOn: 1 }).toISOString() }
  if (periode === 'mois')      return { dateDebut: startOfMonth(now).toISOString(),  dateFin: endOfMonth(now).toISOString() }
  if (periode === 'trimestre') return { dateDebut: startOfQuarter(now).toISOString(), dateFin: endOfQuarter(now).toISOString() }
  if (periode === 'personnalise') {
    return {
      dateDebut: customDebut ? parseISO(customDebut + 'T00:00:00').toISOString() : null,
      dateFin:   customFin   ? parseISO(customFin   + 'T23:59:59').toISOString() : null,
    }
  }
  return { dateDebut: null, dateFin: null }
}

export function DashboardPage() {
  const [periode, setPeriode] = useState<PeriodeFiltre>('mois')
  const [customDebut, setCustomDebut] = useState('')
  const [customFin, setCustomFin] = useState('')

  const { dateDebut, dateFin } = useMemo(
    () => computeDates(periode, customDebut, customFin),
    [periode, customDebut, customFin],
  )

  const personnaliseIncomplete = periode === 'personnalise' && (!customDebut || !customFin)

  const { data, isLoading, isError } = useAdminStats({
    dateDebut, dateFin, enabled: !personnaliseIncomplete,
  })

  if (isError) {
    return (
      <div>
        <h1 className="font-display font-bold text-scale-xl text-text-primary mb-6">Dashboard</h1>
        <p className="font-body text-scale-base text-text-secondary">
          Impossible de charger les statistiques. Vérifie ta connexion et réessaie.
        </p>
      </div>
    )
  }

  return (
    <div>
      <div className="flex items-center justify-between flex-wrap gap-4 mb-6">
        <h1 className="font-display font-bold text-scale-xl text-text-primary">Dashboard</h1>
      </div>

      {/* Filtres période */}
      <div className="flex flex-wrap gap-2 mb-4">
        {PERIODES.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            onClick={() => { setPeriode(value); if (value !== 'personnalise') { setCustomDebut(''); setCustomFin('') } }}
            className={`px-4 h-9 rounded-full font-body text-scale-sm transition-colors ${
              periode === value
                ? 'bg-brand-primary text-white'
                : 'bg-surface-lavender text-text-secondary hover:bg-surface-lavender/70'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {periode === 'personnalise' && (
        <div className="flex gap-2 mb-6">
          <input
            type="date" value={customDebut} onChange={e => setCustomDebut(e.target.value)}
            className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
            aria-label="Date de début"
          />
          <input
            type="date" value={customFin} onChange={e => setCustomFin(e.target.value)}
            className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
            aria-label="Date de fin"
          />
        </div>
      )}

      {personnaliseIncomplete ? (
        <p className="font-body text-scale-sm text-text-secondary">
          Choisissez une date de début et une date de fin pour afficher les statistiques.
        </p>
      ) : (
        <GlobalStats stats={data} isLoading={isLoading} periode={periode} />
      )}
    </div>
  )
}
