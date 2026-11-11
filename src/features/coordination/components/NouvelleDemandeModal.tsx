import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@/components/ui'
import { useCreerDemande } from '../hooks/useCreerDemande'
import type { CanalContact, NouvelleDemandeFormData } from '../types'

const CANAL_OPTIONS: { value: CanalContact; label: string }[] = [
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'messenger', label: 'Messenger' },
  { value: 'appel_telephonique', label: 'Appel téléphonique' },
]

interface NouvelleDemandeModalProps {
  isOpen: boolean
  onClose: () => void
}

interface FormErrors {
  tel?: string
  heure_arrivee_patiente?: string
  canal?: string
  message_patiente?: string
}

export function NouvelleDemandeModal({
  isOpen,
  onClose,
}: NouvelleDemandeModalProps) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  const { mutate: creerDemande, isPending } = useCreerDemande()

  const [form, setForm] = useState<NouvelleDemandeFormData>({
    tel: '',
    heure_arrivee_patiente: '',
    canal: 'whatsapp',
    message_patiente: '',
  })
  const [errors, setErrors] = useState<FormErrors>({})

  useEffect(() => {
    if (isOpen) {
      cancelRef.current?.focus()
      setForm({ tel: '', heure_arrivee_patiente: '', canal: 'whatsapp', message_patiente: '' })
      setErrors({})
    }
  }, [isOpen])

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && isOpen && !isPending) onClose()
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [isOpen, isPending, onClose])

  function validate(): boolean {
    const next: FormErrors = {}
    if (!form.tel.trim()) next.tel = 'Le numéro de la patiente est obligatoire.'
    if (!form.heure_arrivee_patiente) next.heure_arrivee_patiente = "L'heure d'arrivée est obligatoire."
    if (!form.canal) next.canal = 'Le canal est obligatoire.'
    if (!form.message_patiente.trim()) next.message_patiente = 'Le motif de consultation est obligatoire.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!validate()) return
    creerDemande(form, { onSuccess: () => onClose() })
  }

  if (!isOpen) return null

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
      style={{ backgroundColor: 'rgba(26,10,46,0.5)' }}
      onClick={isPending ? undefined : onClose}
      data-testid="nouvelle-demande-overlay"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Nouvelle demande"
        className="bg-surface-base rounded-xl p-6 w-full max-w-sm mx-4 mb-4 sm:mb-0 shadow-[0_8px_24px_rgba(100,42,133,0.16)] transition-all duration-150 ease-out"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-display font-bold text-scale-md text-text-primary mb-4">
          Nouvelle demande
        </h2>

        <form onSubmit={handleSubmit} noValidate>
          {/* Numéro patiente */}
          <div className="mb-3">
            <label
              htmlFor="nd-tel"
              className="block font-body font-medium text-scale-sm text-text-primary mb-1"
            >
              Numéro patiente <span aria-hidden="true">*</span>
            </label>
            <input
              id="nd-tel"
              type="tel"
              required
              autoComplete="off"
              value={form.tel}
              onChange={(e) => setForm((f) => ({ ...f, tel: e.target.value }))}
              className="w-full h-11 px-3 rounded-lg border border-border font-body text-scale-base text-text-primary bg-surface-base focus:outline-none focus:ring-2 focus:ring-brand-primary"
              placeholder="+225 07 00 00 00"
              aria-describedby={errors.tel ? 'nd-tel-error' : undefined}
              aria-invalid={!!errors.tel}
            />
            {errors.tel && (
              <p id="nd-tel-error" className="mt-1 font-body text-scale-sm text-error" role="alert">
                {errors.tel}
              </p>
            )}
          </div>

          {/* Heure d'arrivée */}
          <div className="mb-3">
            <label
              htmlFor="nd-heure"
              className="block font-body font-medium text-scale-sm text-text-primary mb-1"
            >
              Heure d'arrivée patiente <span aria-hidden="true">*</span>
            </label>
            <input
              id="nd-heure"
              type="time"
              required
              value={form.heure_arrivee_patiente}
              onChange={(e) =>
                setForm((f) => ({ ...f, heure_arrivee_patiente: e.target.value }))
              }
              className="w-full h-11 px-3 rounded-lg border border-border font-body text-scale-base text-text-primary bg-surface-base focus:outline-none focus:ring-2 focus:ring-brand-primary"
              aria-describedby={errors.heure_arrivee_patiente ? 'nd-heure-error' : undefined}
              aria-invalid={!!errors.heure_arrivee_patiente}
            />
            {errors.heure_arrivee_patiente && (
              <p id="nd-heure-error" className="mt-1 font-body text-scale-sm text-error" role="alert">
                {errors.heure_arrivee_patiente}
              </p>
            )}
          </div>

          {/* Canal */}
          <div className="mb-3">
            <label
              htmlFor="nd-canal"
              className="block font-body font-medium text-scale-sm text-text-primary mb-1"
            >
              Canal <span aria-hidden="true">*</span>
            </label>
            <select
              id="nd-canal"
              required
              value={form.canal}
              onChange={(e) =>
                setForm((f) => ({ ...f, canal: e.target.value as CanalContact }))
              }
              className="w-full h-11 px-3 rounded-lg border border-border font-body text-scale-base text-text-primary bg-surface-base focus:outline-none focus:ring-2 focus:ring-brand-primary"
            >
              {CANAL_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          {/* Motif de consultation */}
          <div className="mb-5">
            <label
              htmlFor="nd-message"
              className="block font-body font-medium text-scale-sm text-text-primary mb-1"
            >
              Motif de consultation <span aria-hidden="true">*</span>{' '}
              <span className="font-normal text-text-hint">(visible par la sage-femme)</span>
            </label>
            <textarea
              id="nd-message"
              rows={3}
              required
              value={form.message_patiente}
              onChange={(e) =>
                setForm((f) => ({ ...f, message_patiente: e.target.value }))
              }
              className="w-full px-3 py-2 rounded-lg border border-border font-body text-scale-base text-text-primary bg-surface-base focus:outline-none focus:ring-2 focus:ring-brand-primary resize-none"
              placeholder="Ex : douleurs abdominales depuis 2 jours, enceinte de 6 mois…"
              aria-describedby={errors.message_patiente ? 'nd-message-error' : undefined}
              aria-invalid={!!errors.message_patiente}
            />
            {errors.message_patiente && (
              <p id="nd-message-error" className="mt-1 font-body text-scale-sm text-error" role="alert">
                {errors.message_patiente}
              </p>
            )}
          </div>

          <div className="flex gap-3 flex-col sm:flex-row-reverse">
            <Button
              type="submit"
              variant="primary"
              fullWidth
              loading={isPending}
              disabled={isPending}
            >
              Créer la demande
            </Button>
            <Button
              ref={cancelRef}
              type="button"
              variant="secondary"
              fullWidth
              onClick={onClose}
              disabled={isPending}
            >
              Annuler
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  )
}
