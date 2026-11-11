import { cn } from '@/lib/utils'

interface IndisponibleToggleProps {
  active: boolean
  onToggle: () => void
  disabled?: boolean
}

export function IndisponibleToggle({ active, onToggle, disabled }: IndisponibleToggleProps) {
  const handleClick = () => {
    if (disabled) return
    navigator.vibrate?.(10)
    onToggle()
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        role="switch"
        aria-checked={active}
        aria-label="Indisponible"
        disabled={disabled}
        onClick={handleClick}
        className="flex items-center gap-2 min-w-[44px] min-h-[44px] w-fit disabled:opacity-50"
      >
        <span
          className={cn(
            'relative inline-flex h-6 w-11 items-center rounded-full transition-colors',
            active ? 'bg-brand-primary' : 'bg-border',
          )}
        >
          <span
            className={cn(
              'inline-block h-4 w-4 rounded-full bg-white shadow transition-transform',
              active ? 'translate-x-6' : 'translate-x-1',
            )}
          />
        </span>
        <span className="font-body text-scale-sm text-text-primary">Indisponible</span>
      </button>

      {active && (
        <p className="text-text-hint text-scale-sm font-body">
          Aucun nouveau téléconseil ne vous sera assigné.
        </p>
      )}
    </div>
  )
}
