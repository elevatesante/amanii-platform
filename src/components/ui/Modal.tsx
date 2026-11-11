import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Button } from './Button'
import { cn } from '@/lib/utils'

interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title: string
  children?: React.ReactNode
  confirmLabel?: string
  cancelLabel?: string
  onConfirm?: () => void
  variant?: 'default' | 'danger'
  loading?: boolean
  confirmDisabled?: boolean
  className?: string
}

export function Modal({
  isOpen,
  onClose,
  title,
  children,
  confirmLabel = 'Confirmer',
  cancelLabel = 'Annuler',
  onConfirm,
  variant = 'default',
  loading = false,
  confirmDisabled = false,
  className,
}: ModalProps) {
  const cancelRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (isOpen) {
      cancelRef.current?.focus()
    }
  }, [isOpen])

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && isOpen) {
        onClose()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  const titleId = useId()

  if (!isOpen) return null

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
      style={{ backgroundColor: 'rgba(26,10,46,0.5)' }}
      onClick={loading ? undefined : onClose}
      data-testid="modal-overlay"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn(
          'bg-surface-base rounded-xl p-6 w-full max-w-sm mx-4 mb-4 sm:mb-0',
          'shadow-[0_8px_24px_rgba(100,42,133,0.16)]',
          'transition-all duration-150 ease-out',
          className,
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <h2
          id={titleId}
          className="font-display font-bold text-scale-md text-text-primary mb-3"
        >
          {title}
        </h2>

        {children && (
          <div className="font-body text-scale-base text-text-secondary mb-6">
            {children}
          </div>
        )}

        <div className="flex gap-3 flex-col sm:flex-row-reverse">
          {onConfirm && (
            <Button
              variant={variant === 'danger' ? 'danger' : 'primary'}
              loading={loading}
              disabled={confirmDisabled}
              fullWidth
              onClick={onConfirm}
            >
              {confirmLabel}
            </Button>
          )}
          <Button
            ref={cancelRef}
            variant="secondary"
            fullWidth
            onClick={onClose}
            disabled={loading}
          >
            {cancelLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
