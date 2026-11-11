import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@/components/ui'
import { useUpdateRapport } from '../hooks/useUpdateRapport'
import type { AdminConsultation } from '../types'

interface EditRapportModalProps {
  consultation: AdminConsultation | null
  onClose: () => void
}

// Édition réservée à l'admin (RLS migration 031) des champs du rapport de consultation
// soumis par la SF — pour corriger une erreur de saisie (âge, ville, diagnostic, etc.).
// service / resultat / sourceDecouverte sont des sélections multiples côté SF stockées comme
// texte joint par " | " : on les édite ici comme texte brut plutôt que de reconstruire tout
// le multi-select, pour rester simple.
export function EditRapportModal({ consultation, onClose }: EditRapportModalProps) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  const { mutate: updateRapport, isPending } = useUpdateRapport()

  const [age, setAge] = useState('')
  const [sexe, setSexe] = useState('')
  const [profession, setProfession] = useState('')
  const [ville, setVille] = useState('')
  const [service, setService] = useState('')
  const [motifs, setMotifs] = useState('')
  const [diagnostic, setDiagnostic] = useState('')
  const [dureeAppel, setDureeAppel] = useState('')
  const [resultat, setResultat] = useState('')
  const [sourceDecouverte, setSourceDecouverte] = useState('')
  const [commentaires, setCommentaires] = useState('')

  const isOpen = consultation !== null && consultation.rapportId !== null

  useEffect(() => {
    if (consultation) {
      cancelRef.current?.focus()
      setAge(consultation.age?.toString() ?? '')
      setSexe(consultation.sexe ?? '')
      setProfession(consultation.profession ?? '')
      setVille(consultation.villePatiente ?? '')
      setService(consultation.service)
      setMotifs(consultation.motifs.join(', '))
      setDiagnostic(consultation.diagnostic ?? '')
      setDureeAppel(consultation.dureeAppel?.toString() ?? '')
      setResultat(consultation.resultat)
      setSourceDecouverte(consultation.sourceDecouverte ?? '')
      setCommentaires(consultation.commentaires ?? '')
    }
  }, [consultation])

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && isOpen && !isPending) onClose()
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [isOpen, isPending, onClose])

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!consultation?.rapportId) return
    updateRapport(
      {
        rapportId: consultation.rapportId,
        age: parseInt(age, 10) || 0,
        sexe,
        profession: profession.trim() || null,
        ville: ville.trim(),
        service: service.trim(),
        motifs: motifs.split(',').map(m => m.trim()).filter(Boolean),
        diagnostic: diagnostic.trim(),
        dureeAppel: parseInt(dureeAppel, 10) || 0,
        resultat: resultat.trim(),
        sourceDecouverte: sourceDecouverte.trim() || null,
        commentaires: commentaires.trim() || null,
      },
      { onSuccess: () => onClose() },
    )
  }

  if (!isOpen) return null

  const inputClass = "w-full h-11 px-3 rounded-lg border border-border font-body text-scale-base text-text-primary bg-surface-base focus:outline-none focus:ring-2 focus:ring-brand-primary"
  const labelClass = "block font-body font-medium text-scale-sm text-text-primary mb-1"

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
      style={{ backgroundColor: 'rgba(26,10,46,0.5)' }}
      onClick={isPending ? undefined : onClose}
      data-testid="edit-rapport-overlay"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Modifier le rapport"
        className="bg-surface-base rounded-xl p-6 w-full max-w-lg mx-4 mb-4 sm:mb-0 shadow-[0_8px_24px_rgba(100,42,133,0.16)] max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-display font-bold text-scale-md text-text-primary mb-1">
          Modifier le rapport
        </h2>
        <p className="font-body text-scale-sm text-text-hint mb-4">
          {consultation?.identifiantUnique} — réservé à l'admin
        </p>

        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <div>
              <label className={labelClass}>Âge</label>
              <input type="number" min={0} max={149} value={age} onChange={e => setAge(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Sexe</label>
              <select value={sexe} onChange={e => setSexe(e.target.value)} className={inputClass}>
                <option value="Féminin">Féminin</option>
                <option value="Masculin">Masculin</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 mb-3">
            <div>
              <label className={labelClass}>Profession</label>
              <input type="text" value={profession} onChange={e => setProfession(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Ville</label>
              <input type="text" value={ville} onChange={e => setVille(e.target.value)} className={inputClass} />
            </div>
          </div>

          <div className="mb-3">
            <label className={labelClass}>Motif(s) de consultation</label>
            <input type="text" value={service} onChange={e => setService(e.target.value)} className={inputClass} />
          </div>

          <div className="mb-3">
            <label className={labelClass}>Symptômes <span className="font-normal text-text-hint">(séparés par une virgule)</span></label>
            <input type="text" value={motifs} onChange={e => setMotifs(e.target.value)} className={inputClass} />
          </div>

          <div className="mb-3">
            <label className={labelClass}>Diagnostic de la consultation</label>
            <textarea value={diagnostic} onChange={e => setDiagnostic(e.target.value)} rows={3}
              className="w-full px-3 py-2 rounded-lg border border-border font-body text-scale-base text-text-primary bg-surface-base focus:outline-none focus:ring-2 focus:ring-brand-primary resize-none" />
          </div>

          <div className="grid grid-cols-2 gap-3 mb-3">
            <div>
              <label className={labelClass}>Durée appel (min)</label>
              <input type="number" min={0} value={dureeAppel} onChange={e => setDureeAppel(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Résultat</label>
              <input type="text" value={resultat} onChange={e => setResultat(e.target.value)} className={inputClass} />
            </div>
          </div>

          <div className="mb-3">
            <label className={labelClass}>Source de découverte</label>
            <input type="text" value={sourceDecouverte} onChange={e => setSourceDecouverte(e.target.value)} className={inputClass} />
          </div>

          <div className="mb-5">
            <label className={labelClass}>Commentaires SF</label>
            <textarea value={commentaires} onChange={e => setCommentaires(e.target.value)} rows={3}
              className="w-full px-3 py-2 rounded-lg border border-border font-body text-scale-base text-text-primary bg-surface-base focus:outline-none focus:ring-2 focus:ring-brand-primary resize-none" />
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
