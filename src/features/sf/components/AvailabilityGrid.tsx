import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { addDays, addWeeks, format, startOfDay, startOfWeek } from 'date-fns'
import { fr } from 'date-fns/locale'
import { Modal } from '@/components/ui'
import { cn } from '@/lib/utils'
import type { Creneau, DisponibiliteRow } from '@/features/sf/hooks/useAvailability'
import { IndisponibleToggle } from './IndisponibleToggle'

const CRENEAUX: Creneau[] = ['matin', 'apres_midi', 'soir']
const CRENEAU_LABELS: Record<Creneau, string> = {
  matin: 'Matin',
  apres_midi: 'Après-m.',
  soir: 'Soir',
}

function buildDays(weekOffset: number) {
  const monday = startOfWeek(addWeeks(startOfDay(new Date()), weekOffset), { weekStartsOn: 1 })
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i)
    return {
      isoDate: format(date, 'yyyy-MM-dd'),
      dayName: format(date, 'EEE', { locale: fr }),
      dayNum: format(date, 'd'),
    }
  })
}

function weekLabel(weekOffset: number) {
  const monday = startOfWeek(addWeeks(startOfDay(new Date()), weekOffset), { weekStartsOn: 1 })
  const sunday = addDays(monday, 6)
  return `${format(monday, 'd', { locale: fr })} – ${format(sunday, 'd MMMM', { locale: fr })}`
}

export function AvailabilityGridSkeleton() {
  return (
    <div className="overflow-x-auto" aria-hidden="true">
      <div className="grid grid-cols-[56px_repeat(7,1fr)] gap-1 min-w-[300px]">
        <div />
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="animate-shimmer bg-surface-lavender rounded-md h-8" />
        ))}
        {CRENEAUX.map((c) => (
          <Fragment key={c}>
            <div className="animate-shimmer bg-surface-lavender rounded-md h-10" />
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={`${c}-${i}`} className="animate-shimmer bg-surface-lavender rounded-lg h-10" />
            ))}
          </Fragment>
        ))}
      </div>
    </div>
  )
}

interface AvailabilityGridProps {
  slots: DisponibiliteRow[]
  indisponible: boolean
  isMutating?: boolean
  isTogglePending?: boolean
  isCopierPending?: boolean
  savedSignal: number
  weekOffset: number
  onWeekChange: (delta: number) => void
  onSetSlot: (date: string, creneau: Creneau, selected: boolean) => void
  onToggleIndisponible: () => void
  onCopierSemaines: () => void
}

function SlotButton({
  selected,
  locked,
  onToggle,
  onLockedTap,
}: {
  selected: boolean
  locked: boolean
  onToggle: () => void
  onLockedTap: () => void
}) {
  const handleClick = () => {
    if (locked) { onLockedTap(); return }
    navigator.vibrate?.(10)
    onToggle()
  }

  return (
    <button
      type="button"
      aria-disabled={locked}
      aria-pressed={locked ? undefined : selected}
      onClick={handleClick}
      className={cn(
        'w-full h-10 rounded-lg flex items-center justify-center transition-colors',
        locked
          ? 'bg-brand-dark/15 cursor-default'
          : selected
            ? 'bg-brand-primary'
            : 'bg-surface-soft border border-border',
      )}
    >
      {locked ? (
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
          <rect x="2.5" y="6" width="9" height="6.5" rx="1.5" fill="currentColor" className="text-brand-dark/50" />
          <path d="M4.5 6V4.5a2.5 2.5 0 0 1 5 0V6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="text-brand-dark/50" />
        </svg>
      ) : selected ? (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M3 8l3.5 3.5L13 4.5" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : null}
    </button>
  )
}

export function AvailabilityGrid({
  slots,
  indisponible,
  isMutating,
  isTogglePending,
  isCopierPending,
  savedSignal,
  weekOffset,
  onWeekChange,
  onSetSlot,
  onToggleIndisponible,
  onCopierSemaines,
}: AvailabilityGridProps) {
  const days = useMemo(() => buildDays(weekOffset), [weekOffset])

  const [showSavedIndicator, setShowSavedIndicator] = useState(false)
  const savedTimerRef = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(savedTimerRef.current), [])

  const prevSignalRef = useRef(0)
  useEffect(() => {
    if (savedSignal > prevSignalRef.current) {
      prevSignalRef.current = savedSignal
      setShowSavedIndicator(true)
      clearTimeout(savedTimerRef.current)
      savedTimerRef.current = setTimeout(() => setShowSavedIndicator(false), 3000)
    }
  }, [savedSignal])

  const [lockedModalOpen, setLockedModalOpen] = useState(false)

  return (
    <div className="flex flex-col gap-4">
      <IndisponibleToggle
        active={indisponible}
        onToggle={onToggleIndisponible}
        disabled={isTogglePending}
      />

      {indisponible && (
        <div className="bg-surface-lavender border border-border rounded-lg px-3 py-2">
          <p className="text-text-secondary text-scale-sm font-body text-center">
            Vous êtes marquée indisponible — aucun nouveau téléconseil ne vous sera assigné
          </p>
        </div>
      )}

      {/* Navigation semaine */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => onWeekChange(-1)}
          disabled={weekOffset === 0}
          className="flex items-center justify-center w-9 h-9 rounded-lg border border-border text-text-secondary disabled:opacity-30 hover:bg-surface-lavender transition-colors"
          aria-label="Semaine précédente"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="10 4 6 8 10 12" />
          </svg>
        </button>
        <span className="font-body text-scale-sm font-medium text-text-primary">
          {weekLabel(weekOffset)}
        </span>
        <button
          type="button"
          onClick={() => onWeekChange(1)}
          disabled={weekOffset >= 3}
          className="flex items-center justify-center w-9 h-9 rounded-lg border border-border text-text-secondary disabled:opacity-30 hover:bg-surface-lavender transition-colors"
          aria-label="Semaine suivante"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="6 4 10 8 6 12" />
          </svg>
        </button>
      </div>

      {/* Grille */}
      <div
        className={cn(
          indisponible ? 'opacity-40 pointer-events-none' : '',
          isMutating ? 'pointer-events-none' : '',
        )}
      >
        <div className="overflow-x-auto">
          <div className="grid grid-cols-[56px_repeat(7,1fr)] gap-1 min-w-[300px]">
            <div />
            {days.map((d) => (
              <div
                key={d.isoDate}
                className="flex flex-col items-center text-text-secondary text-[11px] font-display pb-1"
              >
                <span className="capitalize">{d.dayName}</span>
                <span className="font-bold text-text-primary">{d.dayNum}</span>
              </div>
            ))}

            {CRENEAUX.map((creneau) => (
              <Fragment key={creneau}>
                <div className="flex items-center text-text-hint text-[11px] font-body leading-tight pr-1">
                  {CRENEAU_LABELS[creneau]}
                </div>
                {days.map((d) => {
                  const isLocked = slots.some(
                    (s) => s.date === d.isoDate && s.creneau === creneau && s.verrouille,
                  )
                  const isSelected =
                    !isLocked &&
                    slots.some(
                      (s) => s.date === d.isoDate && s.creneau === creneau && !s.verrouille,
                    )
                  return (
                    <SlotButton
                      key={`${d.isoDate}-${creneau}`}
                      selected={isSelected}
                      locked={isLocked}
                      onToggle={() => onSetSlot(d.isoDate, creneau, !isSelected)}
                      onLockedTap={() => setLockedModalOpen(true)}
                    />
                  )
                })}
              </Fragment>
            ))}
          </div>
        </div>
      </div>

      {showSavedIndicator && (
        <p className="text-success text-scale-sm font-body flex items-center gap-1">
          ✓ Disponibilités enregistrées
        </p>
      )}

      {/* Récurrence */}
      <div className="rounded-lg border border-border bg-surface-soft p-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-body font-medium text-scale-sm text-text-primary">
              Répéter sur 3 semaines
            </p>
            <p className="font-body text-scale-xs text-text-hint mt-0.5">
              Copie ce planning sur les 3 prochaines semaines
            </p>
          </div>
          <button
            type="button"
            onClick={onCopierSemaines}
            disabled={isCopierPending || indisponible}
            className="shrink-0 px-3 py-1.5 rounded-lg bg-brand-primary text-white font-body font-medium text-scale-sm disabled:opacity-50 transition-opacity"
          >
            {isCopierPending ? 'Copie…' : 'Appliquer'}
          </button>
        </div>
      </div>

      <Modal
        isOpen={lockedModalOpen}
        onClose={() => setLockedModalOpen(false)}
        title="Créneau verrouillé"
        cancelLabel="Fermer"
      >
        Un téléconseil est prévu sur ce créneau. Pour le modifier, contactez la coordinatrice.
      </Modal>
    </div>
  )
}
