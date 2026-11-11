import { cn } from '@/lib/utils'

interface CardProps {
  children: React.ReactNode
  className?: string
  onClick?: () => void
}

export function Card({ children, className, onClick }: CardProps) {
  const interactive = onClick != null

  return (
    <div
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      className={cn(
        'bg-surface-base border border-border rounded-lg p-4',
        'shadow-[0_1px_4px_rgba(100,42,133,0.08)]',
        interactive && 'cursor-pointer hover:shadow-[0_2px_8px_rgba(100,42,133,0.12)] transition-shadow',
        className,
      )}
      onClick={onClick}
      onKeyDown={interactive ? (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onClick!()
        }
      } : undefined}
    >
      {children}
    </div>
  )
}
