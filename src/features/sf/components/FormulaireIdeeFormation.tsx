import { useEffect, useState } from 'react'
import { Modal } from '@/components/ui'
import { useSubmitIdeeFormation } from '@/features/sf/hooks/useIdeesFormation'

const RAISONS: string[] = [
  'Sujet fréquemment rencontré en consultation',
  'Besoin de renforcer mes connaissances',
  "Besoin d'améliorer mes échanges avec les patientes",
  'Nouveau sujet / nouvelle recommandation médicale',
  'Demande des patientes',
]

interface FormulaireIdeeFormationProps {
  open: boolean
  onClose: () => void
}

export function FormulaireIdeeFormation({ open, onClose }: FormulaireIdeeFormationProps) {
  const [theme, setTheme] = useState('')
  const [pourquoi, setPourquoi] = useState('')
  const [raisons, setRaisons] = useState<string[]>([])
  const [autreSelected, setAutreSelected] = useState(false)
  const [raisonAutre, setRaisonAutre] = useState('')
  const submitIdee = useSubmitIdeeFormation()

  useEffect(() => {
    if (!open) {
      setTheme(''); setPourquoi(''); setRaisons([]); setAutreSelected(false); setRaisonAutre('')
    }
  }, [open])

  function toggleRaison(raison: string) {
    setRaisons(prev => prev.includes(raison) ? prev.filter(r => r !== raison) : [...prev, raison])
  }

  const canSubmit = theme.trim() !== '' && pourquoi.trim() !== ''

  function handleSubmit() {
    if (!canSubmit) return
    submitIdee.mutate(
      { theme, pourquoi, raisons, raisonAutre: autreSelected ? raisonAutre : '' },
      { onSuccess: () => onClose() },
    )
  }

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title="Soumettre une idée de formation"
      confirmLabel={submitIdee.isPending ? 'Envoi...' : 'Envoyer'}
      cancelLabel="Annuler"
      onConfirm={handleSubmit}
      loading={submitIdee.isPending}
      confirmDisabled={!canSubmit}
    >
      <div className="flex flex-col gap-4">
        <div>
          <label className="block font-body text-scale-sm text-text-primary mb-1">
            Thème / titre de la formation souhaitée <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            aria-label="Thème de la formation souhaitée"
            value={theme}
            onChange={e => setTheme(e.target.value)}
            className="w-full px-3 border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base"
            style={{ height: 48 }}
            placeholder="Ex : Prise en charge du SOPK"
          />
        </div>

        <div>
          <label className="block font-body text-scale-sm text-text-primary mb-1">
            Pourquoi avez-vous besoin de cette formation ? <span className="text-red-500">*</span>
          </label>
          <textarea
            aria-label="Pourquoi cette formation"
            value={pourquoi}
            onChange={e => setPourquoi(e.target.value)}
            rows={3}
            className="w-full px-3 py-2 border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base resize-none"
            placeholder="Décrivez votre besoin, vos difficultés ou les situations rencontrées…"
          />
        </div>

        <div>
          <label className="block font-body text-scale-sm text-text-primary mb-2">
            Raison principale de la demande
          </label>
          <div className="flex flex-wrap gap-2">
            {RAISONS.map(raison => {
              const isSelected = raisons.includes(raison)
              return (
                <button
                  key={raison}
                  type="button"
                  onClick={() => toggleRaison(raison)}
                  className={`min-h-[36px] px-3 rounded-full font-body text-scale-sm font-medium text-left transition-colors ${
                    isSelected
                      ? 'bg-brand-primary text-white'
                      : 'bg-surface-soft text-text-primary border border-border'
                  }`}
                >
                  {raison}
                </button>
              )
            })}
            <button
              type="button"
              onClick={() => setAutreSelected(prev => !prev)}
              className={`min-h-[36px] px-3 rounded-full font-body text-scale-sm font-medium transition-colors ${
                autreSelected
                  ? 'bg-brand-primary text-white'
                  : 'bg-surface-soft text-text-primary border border-border'
              }`}
            >
              Autre
            </button>
          </div>
          {autreSelected && (
            <input
              type="text"
              autoFocus
              value={raisonAutre}
              onChange={e => setRaisonAutre(e.target.value)}
              placeholder="Préciser…"
              className="mt-2 w-full h-11 px-3 bg-surface-soft border border-border rounded-lg font-body text-scale-sm text-text-primary focus:outline-none focus:border-brand-primary"
            />
          )}
        </div>
      </div>
    </Modal>
  )
}
