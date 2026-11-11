import { Toaster as SonnerToaster } from 'sonner'

export { toast } from 'sonner'

export function Toaster() {
  return (
    <SonnerToaster
      position="bottom-center"
      duration={3500}
      toastOptions={{
        classNames: {
          toast: 'font-body text-scale-base text-text-primary rounded-lg shadow-level-1 border',
          success: 'bg-success-light border-success',
          error:   'bg-error-light border-error',
          warning: 'bg-warning-light border-warning',
          info:    'bg-surface-lavender border-border',
        },
      }}
    />
  )
}
