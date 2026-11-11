import { cn } from '@/lib/utils'
import type { Creneau } from '@/features/sf/hooks/useAvailability'

const CRENEAU_LABELS: Record<Creneau, string> = {
  matin: 'Matin',
  apres_midi: 'Après-midi',
  soir: 'Soir',
}

interface AvailabilitySlotProps {
  creneau: Creneau
  selected: boolean
  locked: boolean
  onToggle: () => void
  onLockedTap: () => void
}

export function AvailabilitySlot({
  creneau,
  selected,
  locked,
  onToggle,
  onLockedTap,
}: AvailabilitySlotProps) {
  const handleClick = () => {
    if (locked) {
      onLockedTap()
      return
    }
    navigator.vibrate?.(10)
    onToggle()
  }

  return (
    <button
      type="button"
      aria-disabled={locked}
      onClick={handleClick}
      aria-pressed={locked ? undefined : selected}
      aria-label={`${CRENEAU_LABELS[creneau]}${locked ? ' — verrouillé' : ''}`}
      className={cn(
        'w-full min-h-[44px] rounded-full flex items-center justify-center px-1',
        'text-scale-xs font-body transition-colors',
        locked
          ? 'bg-brand-dark text-white cursor-default'
          : selected
            ? 'bg-brand-primary text-white'
            : 'bg-surface-lavender text-text-hint',
      )}
    >
      {locked ? (
        <span className="flex items-center gap-0.5">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <rect x="2" y="5" width="8" height="6" rx="1" fill="currentColor" />
            <path
              d="M4 5V3.5a2 2 0 1 1 4 0V5"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
          </svg>
        </span>
      ) : (
        <span className="leading-tight text-center">{CRENEAU_LABELS[creneau]}</span>
      )}
    </button>
  )
}
