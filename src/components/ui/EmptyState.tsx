import { Button } from './Button'

function DefaultIllustration() {
  return (
    <svg
      width="120"
      height="120"
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle cx="60" cy="60" r="56" fill="#d0c3f1" />
      <circle cx="60" cy="60" r="36" fill="#975ab6" fillOpacity="0.4" />
      <path
        d="M42 72 C42 58 78 58 78 72"
        stroke="#642a85"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
      />
      <circle cx="50" cy="52" r="5" fill="#642a85" fillOpacity="0.6" />
      <circle cx="70" cy="52" r="5" fill="#642a85" fillOpacity="0.6" />
    </svg>
  )
}

interface EmptyStateProps {
  title: string
  description?: string
  ctaLabel?: string
  onCtaClick?: () => void
  illustration?: React.ReactNode
}

export function EmptyState({
  title,
  description,
  ctaLabel,
  onCtaClick,
  illustration,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center text-center gap-4 py-10 px-4">
      {illustration ?? <DefaultIllustration />}

      <p className="font-display font-bold text-scale-md text-text-secondary">
        {title}
      </p>

      {description && (
        <p className="font-body text-scale-base text-text-hint max-w-xs">
          {description}
        </p>
      )}

      {ctaLabel && onCtaClick && (
        <Button variant="primary" size="md" onClick={onCtaClick}>
          {ctaLabel}
        </Button>
      )}
    </div>
  )
}
