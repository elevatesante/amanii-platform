import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { format, parseISO } from 'date-fns'
import { Button } from '@/components/ui'
import { useUpdateDemandeContenu } from '../hooks/useUpdateDemandeContenu'
import type { CanalContact } from '../types'

const CANAL_OPTIONS: { value: CanalContact; label: string }[] = [
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'messenger', label: 'Messenger' },
  { value: 'appel_telephonique', label: 'Appel téléphonique' },
]

function toDatetimeLocalValue(iso: string): string {
  return format(parseISO(iso), "yyyy-MM-dd'T'HH:mm")
}

function fromDatetimeLocalValue(value: string): string {
  return new Date(value).toISOString()
}

interface FormErrors {
  tel?: string
  heureArriveePatiente?: string
  messagePatiente?: string
}

// Sous-ensemble volontairement minimal — permet de réutiliser cette modale aussi bien depuis
// la file d'attente (Demande complet) que depuis le tableau Téléconseil admin (AdminConsultation).
export interface DemandeEditable {
  id: string
  identifiant_unique: string
  tel: string
  canal: CanalContact
  heure_arrivee_patiente: string
  message_patiente: string | null
}

interface EditDemandeModalProps {
  demande: DemandeEditable | null
  onClose: () => void
  // Masque le champ numéro (le numéro patiente ne doit pas apparaître dans l'onglet
  // Téléconseil admin — seule la file d'attente coordination corrige un numéro avant
  // l'appel). La valeur d'origine est renvoyée telle quelle à l'enregistrement.
  showTel?: boolean
}

export function EditDemandeModal({ demande, onClose, showTel = true }: EditDemandeModalProps) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  const { mutate: updateDemande, isPending } = useUpdateDemandeContenu()

  const [tel, setTel] = useState('')
  const [canal, setCanal] = useState<CanalContact>('whatsapp')
  const [heureArrivee, setHeureArrivee] = useState('')
  const [messagePatiente, setMessagePatiente] = useState('')
  const [errors, setErrors] = useState<FormErrors>({})

  const isOpen = demande !== null

  useEffect(() => {
    if (demande) {
      cancelRef.current?.focus()
      setTel(demande.tel)
      setCanal(demande.canal)
      setHeureArrivee(toDatetimeLocalValue(demande.heure_arrivee_patiente))
      setMessagePatiente(demande.message_patiente ?? '')
      setErrors({})
    }
  }, [demande])

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && isOpen && !isPending) onClose()
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [isOpen, isPending, onClose])

  function validate(): boolean {
    const next: FormErrors = {}
    if (showTel && !tel.trim()) next.tel = 'Le numéro de la patiente est obligatoire.'
    if (!heureArrivee) next.heureArriveePatiente = "L'heure d'arrivée est obligatoire."
    if (!messagePatiente.trim()) next.messagePatiente = 'Le motif de consultation est obligatoire.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!demande || !validate()) return
    updateDemande(
      {
        demandeId: demande.id,
        tel: tel.trim(),
        canal,
        heureArriveePatiente: fromDatetimeLocalValue(heureArrivee),
        messagePatiente: messagePatiente.trim(),
      },
      { onSuccess: () => onClose() },
    )
  }

  if (!isOpen) return null

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
      style={{ backgroundColor: 'rgba(26,10,46,0.5)' }}
      onClick={isPending ? undefined : onClose}
      data-testid="edit-demande-overlay"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Modifier la demande"
        className="bg-surface-base rounded-xl p-6 w-full max-w-sm mx-4 mb-4 sm:mb-0 shadow-[0_8px_24px_rgba(100,42,133,0.16)] transition-all duration-150 ease-out"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-display font-bold text-scale-md text-text-primary mb-1">
          Modifier la demande
        </h2>
        <p className="font-body text-scale-sm text-text-hint mb-4">
          {demande?.identifiant_unique}
        </p>

        <form onSubmit={handleSubmit} noValidate>
          {showTel && (
            <div className="mb-3">
              <label htmlFor="ed-tel" className="block font-body font-medium text-scale-sm text-text-primary mb-1">
                Numéro patiente <span aria-hidden="true">*</span>
              </label>
              <input
                id="ed-tel"
                type="tel"
                required
                autoComplete="off"
                value={tel}
                onChange={(e) => setTel(e.target.value)}
                className="w-full h-11 px-3 rounded-lg border border-border font-body text-scale-base text-text-primary bg-surface-base focus:outline-none focus:ring-2 focus:ring-brand-primary"
                aria-describedby={errors.tel ? 'ed-tel-error' : undefined}
                aria-invalid={!!errors.tel}
              />
              {errors.tel && (
                <p id="ed-tel-error" className="mt-1 font-body text-scale-sm text-error" role="alert">
                  {errors.tel}
                </p>
              )}
            </div>
          )}

          <div className="mb-3">
            <label htmlFor="ed-heure" className="block font-body font-medium text-scale-sm text-text-primary mb-1">
              Heure d'arrivée patiente <span aria-hidden="true">*</span>
            </label>
            <input
              id="ed-heure"
              type="datetime-local"
              required
              value={heureArrivee}
              onChange={(e) => setHeureArrivee(e.target.value)}
              className="w-full h-11 px-3 rounded-lg border border-border font-body text-scale-base text-text-primary bg-surface-base focus:outline-none focus:ring-2 focus:ring-brand-primary"
              aria-describedby={errors.heureArriveePatiente ? 'ed-heure-error' : undefined}
              aria-invalid={!!errors.heureArriveePatiente}
            />
            {errors.heureArriveePatiente && (
              <p id="ed-heure-error" className="mt-1 font-body text-scale-sm text-error" role="alert">
                {errors.heureArriveePatiente}
              </p>
            )}
          </div>

          <div className="mb-3">
            <label htmlFor="ed-canal" className="block font-body font-medium text-scale-sm text-text-primary mb-1">
              Canal <span aria-hidden="true">*</span>
            </label>
            <select
              id="ed-canal"
              required
              value={canal}
              onChange={(e) => setCanal(e.target.value as CanalContact)}
              className="w-full h-11 px-3 rounded-lg border border-border font-body text-scale-base text-text-primary bg-surface-base focus:outline-none focus:ring-2 focus:ring-brand-primary"
            >
              {CANAL_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          <div className="mb-5">
            <label htmlFor="ed-message" className="block font-body font-medium text-scale-sm text-text-primary mb-1">
              Motif de consultation <span aria-hidden="true">*</span>
            </label>
            <textarea
              id="ed-message"
              rows={3}
              required
              value={messagePatiente}
              onChange={(e) => setMessagePatiente(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-border font-body text-scale-base text-text-primary bg-surface-base focus:outline-none focus:ring-2 focus:ring-brand-primary resize-none"
              aria-describedby={errors.messagePatiente ? 'ed-message-error' : undefined}
              aria-invalid={!!errors.messagePatiente}
            />
            {errors.messagePatiente && (
              <p id="ed-message-error" className="mt-1 font-body text-scale-sm text-error" role="alert">
                {errors.messagePatiente}
              </p>
            )}
          </div>

          <div className="flex gap-3 flex-col sm:flex-row-reverse">
            <Button type="submit" variant="primary" fullWidth loading={isPending} disabled={isPending}>
              Enregistrer
            </Button>
            <Button ref={cancelRef} type="button" variant="secondary" fullWidth onClick={onClose} disabled={isPending}>
              Annuler
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  )
}
