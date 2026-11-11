import { forwardRef } from 'react'
import { cn } from '@/lib/utils'

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success'
type ButtonSize = 'sm' | 'md' | 'lg'

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  fullWidth?: boolean
  children: React.ReactNode
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:   'bg-brand-primary text-text-on-primary hover:opacity-90 active:opacity-80',
  secondary: 'bg-transparent border border-brand-primary text-brand-primary hover:bg-surface-lavender',
  danger:    'bg-error text-text-on-primary hover:opacity-90 active:opacity-80',
  ghost:     'bg-transparent text-brand-primary hover:bg-surface-lavender',
  success:   'bg-success text-text-on-primary hover:opacity-90 active:opacity-80',
}

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-9 px-4 text-sm',
  md: 'h-11 px-6 text-base',
  lg: 'h-[52px] px-8 text-lg',
}

function Spinner() {
  return (
    <svg
      className="animate-spin h-5 w-5"
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
      />
    </svg>
  )
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size: sizeProp,
    loading = false,
    disabled = false,
    fullWidth = false,
    children,
    onClick,
    className,
    type = 'button',
    ...rest
  },
  ref,
) {
  const size = sizeProp ?? (variant === 'ghost' ? 'sm' : 'md')
  const isDisabled = disabled || loading

  function handleClick(e: React.MouseEvent<HTMLButtonElement>) {
    if (variant === 'primary') {
      navigator.vibrate?.(10)
    }
    onClick?.(e)
  }

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-disabled={isDisabled}
      aria-busy={loading}
      onClick={handleClick}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-full font-display font-bold transition-opacity select-none',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2',
        variantClasses[variant],
        sizeClasses[size],
        fullWidth && 'w-full',
        isDisabled && 'opacity-40 pointer-events-none cursor-not-allowed',
        className,
      )}
      {...rest}
    >
      {loading ? (
        <>
          <Spinner />
          <span className="invisible" aria-hidden="true">{children}</span>
        </>
      ) : children}
    </button>
  )
})
