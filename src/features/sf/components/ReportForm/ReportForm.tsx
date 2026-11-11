import { useState, useEffect } from 'react'
import { Button, Modal, toast } from '@/components/ui'
import { useReportForm } from '@/features/sf/hooks/useReportForm'
import type { ReportFormData } from '@/features/sf/hooks/useReportForm'
import { useCentres } from '@/features/sf/hooks/useCentres'
import { StepPatiente } from './StepPatiente'
import { StepTeleconseil, hasUnlabeledAutreMotif } from './StepTeleconseil'
import { StepOrientation } from './StepOrientation'

interface ReportFormProps {
  teleconseilId: string
  onComplete: () => void
}

function isStep1Valid(data: ReportFormData): boolean {
  const age = parseInt(data.age.trim(), 10)
  return data.age.trim() !== '' && !isNaN(age) && data.sexe !== '' && data.ville !== ''
}

function isStep2Valid(data: ReportFormData): boolean {
  return (
    data.service.length > 0 &&
    !hasUnlabeledAutreMotif(data.service) &&
    data.motifs.length > 0 &&
    data.diagnostic.trim() !== '' &&
    data.resultat.length > 0
  )
}

// La base ne stocke que des minutes entières (rapports_conseil.duree_appel INT) — les
// secondes ne servent qu'à une saisie plus naturelle côté SF, arrondies à la minute la
// plus proche avant l'enregistrement (jamais 0, la contrainte DB exige duree_appel > 0).
function parseDureeMinutes(minutes: string, secondes: string): number | null {
  const m = minutes.trim() === '' ? 0 : parseInt(minutes.trim(), 10)
  const s = secondes.trim() === '' ? 0 : parseInt(secondes.trim(), 10)
  if (isNaN(m) || isNaN(s) || m < 0 || s < 0 || s > 59) return null
  const totalMinutes = Math.round(m + s / 60)
  if (totalMinutes < 1 || totalMinutes > 480) return null
  return totalMinutes
}

const STEP_TITLES = ['La patiente', 'Le téléconseil', 'Orientation']

export function ReportForm({ teleconseilId, onComplete }: ReportFormProps) {
  const { formData, setField, currentStep, nextStep, prevStep, TOTAL_STEPS, isSubmitting, submitReport } = useReportForm(teleconseilId)
  const { centres, isLoading: centresLoading } = useCentres()

  // Sans ça, changer d'étape garde la position de scroll de l'étape précédente — sur
  // l'étape Orientation ça atterrit visuellement sur "Autre centre" (en bas) au lieu du
  // champ Ville (en haut). On ne sait pas laquelle de ces deux cibles scrolle réellement
  // selon le layout parent, donc on remonte les deux sans risque (no-op si non applicable).
  useEffect(() => {
    window.scrollTo({ top: 0 })
    document.querySelector('main')?.scrollTo({ top: 0 })
  }, [currentStep])
  const [showDureeModal, setShowDureeModal] = useState(false)
  const [dureeMinutes, setDureeMinutes] = useState('')
  const [dureeSecondes, setDureeSecondes] = useState('')
  const [dureeError, setDureeError] = useState<string | null>(null)
  const [errors, setErrors] = useState<Partial<Record<keyof ReportFormData, string>>>({})

  function validateStep1(): boolean {
    const errs: Partial<Record<keyof ReportFormData, string>> = {}
    if (!formData.age.trim()) {
      errs.age = "L'âge est obligatoire"
    } else {
      const n = parseInt(formData.age.trim(), 10)
      if (isNaN(n) || n < 1 || n > 120) errs.age = 'Âge invalide (1–120)'
    }
    if (!formData.sexe) errs.sexe = 'Le sexe est obligatoire'
    if (!formData.ville) errs.ville = 'La ville est obligatoire'
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  function validateStep2(): boolean {
    const errs: Partial<Record<keyof ReportFormData, string>> = {}
    if (formData.service.length === 0) errs.service = 'Au moins un motif de l\'échange est obligatoire'
    else if (hasUnlabeledAutreMotif(formData.service)) errs.service = 'Précisez le motif de l\'échange pour "Autre"'
    if (formData.motifs.length === 0) errs.motifs = 'Au moins un symptôme est obligatoire'
    if (!formData.diagnostic.trim()) errs.diagnostic = 'Le diagnostic de la consultation est obligatoire'
    if (formData.resultat.length === 0) errs.resultat = 'Le résultat est obligatoire'
    // Bug trouvé le 2026-08-21 (Sophietall) : une SF pouvait cocher "Nécessite un suivi"
    // sans jamais renseigner de date — le suivi finissait injoignable pour la
    // coordinatrice (aucune date, ne remonte jamais dans "à traiter aujourd'hui").
    if (formData.resultat.includes('necessite_suivi') && !formData.date_suivi_suggeree) {
      errs.date_suivi_suggeree = 'La date de suivi est obligatoire'
    }
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  function handleStep1Next() {
    setErrors({})
    if (validateStep1()) nextStep()
  }

  function handleStep2Action() {
    setErrors({})
    if (!validateStep2()) return
    // Étape 3 uniquement pour orientation vers un centre
    if (formData.resultat.includes('orientation_centre')) {
      nextStep()
    } else {
      setDureeMinutes('')
      setDureeSecondes('')
      setDureeError(null)
      setShowDureeModal(true)
    }
  }

  function handleStep3Submit() {
    setDureeMinutes('')
    setDureeSecondes('')
    setDureeError(null)
    setShowDureeModal(true)
  }

  async function handleConfirmDuree() {
    const totalMinutes = parseDureeMinutes(dureeMinutes, dureeSecondes)
    if (totalMinutes === null) {
      setDureeError('Durée invalide (entre 1 et 480 minutes)')
      return
    }
    setDureeError(null)
    const duree = String(totalMinutes)
    setField('duree', duree)
    setShowDureeModal(false)
    try {
      const result = await submitReport({ duree })
      if (result === 'online' || result === 'offline') {
        onComplete()
      }
    } catch (err) {
      const detail = err instanceof Error ? err.message : ''
      toast.error(detail ? `Envoi impossible : ${detail}` : 'Une erreur est survenue. Veuillez réessayer.')
    }
  }

  const step1ButtonDisabled = !isStep1Valid(formData)
  const step2ButtonDisabled = !isStep2Valid(formData)

  return (
    <div className="flex flex-col min-h-screen" style={{ paddingBottom: 'calc(7rem + env(safe-area-inset-bottom, 0px))' }}>
      {/* Barre de progression */}
      <div className="px-4 pt-4 pb-2">
        <div className="h-1 bg-brand-lavender rounded-full mb-1">
          <div
            className="h-full bg-brand-primary rounded-full transition-all duration-300"
            style={{ width: `${(currentStep / TOTAL_STEPS) * 100}%` }}
          />
        </div>
        <p className="font-body text-scale-sm text-text-secondary mt-1">
          Étape {currentStep} sur {TOTAL_STEPS}
        </p>
      </div>

      {/* Titre */}
      <div className="px-4 mb-6">
        <h1 className="font-display font-bold text-scale-md text-text-primary">
          {STEP_TITLES[currentStep - 1]}
        </h1>
      </div>

      {/* Contenu de l'étape */}
      <div className="px-4 flex-1">
        {currentStep === 1 && (
          <StepPatiente data={formData} setField={setField} errors={errors} centres={centres} />
        )}

        {currentStep === 2 && (
          <StepTeleconseil data={formData} setField={setField} errors={errors} />
        )}

        {currentStep === 3 && (
          <StepOrientation
            data={formData}
            setField={setField}
            centres={centres}
            isLoading={centresLoading}
          />
        )}
      </div>

      {/* Sticky bottom — positionné au-dessus de la barre de navigation (h-14 = 56px) */}
      <div
        className="fixed left-0 right-0 bg-surface-base border-t border-border px-4 pt-4 pb-4 z-50"
        style={{ bottom: 'calc(3.5rem + env(safe-area-inset-bottom, 0px))' }}
      >
        {currentStep === 1 && (
          <div className="flex flex-col gap-2">
            <Button
              variant="primary"
              size="md"
              className="w-full"
              onClick={handleStep1Next}
              disabled={step1ButtonDisabled}
            >
              Suivant
            </Button>
          </div>
        )}

        {currentStep === 2 && (
          <div className="flex flex-col gap-2">
            <Button
              variant="primary"
              size="md"
              className={`w-full ${step2ButtonDisabled ? 'opacity-40' : ''}`}
              onClick={handleStep2Action}
              disabled={step2ButtonDisabled || isSubmitting}
            >
              {formData.resultat.includes('orientation_centre') ? 'Suivant' : 'Envoyer le rapport'}
            </Button>
            <Button variant="secondary" size="md" className="w-full" onClick={prevStep}>
              Retour
            </Button>
          </div>
        )}

        {currentStep === 3 && (
          <div className="flex flex-col gap-2">
            <Button
              variant="primary"
              size="md"
              className="w-full"
              onClick={handleStep3Submit}
              disabled={isSubmitting}
            >
              Envoyer le rapport
            </Button>
            <Button variant="secondary" size="md" className="w-full" onClick={prevStep}>
              Retour
            </Button>
          </div>
        )}
      </div>

      {/* Modal de durée — dernière étape avant l'envoi définitif du rapport */}
      <Modal
        isOpen={showDureeModal}
        onClose={() => setShowDureeModal(false)}
        title="Combien de temps a duré cette conversation ?"
        confirmLabel="Envoyer"
        cancelLabel="Annuler"
        onConfirm={handleConfirmDuree}
        loading={isSubmitting}
      >
        <div>
          <label className="block font-body text-scale-sm text-text-primary mb-1">
            Durée <span className="text-brand-primary">*</span>
          </label>
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoFocus
                value={dureeMinutes}
                onChange={e => { setDureeMinutes(e.target.value); setDureeError(null) }}
                className="w-full h-12 px-3 bg-surface-soft border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:border-brand-primary"
                placeholder="Minutes"
              />
            </div>
            <span className="font-body text-scale-base text-text-hint">min</span>
            <div className="flex-1">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={dureeSecondes}
                onChange={e => { setDureeSecondes(e.target.value); setDureeError(null) }}
                className="w-full h-12 px-3 bg-surface-soft border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:border-brand-primary"
                placeholder="Secondes"
              />
            </div>
            <span className="font-body text-scale-base text-text-hint">s</span>
          </div>
          {dureeError && <p className="mt-1 font-body text-scale-sm text-error">{dureeError}</p>}
          <p className="mt-3 font-body text-scale-sm text-text-secondary">Cette action est définitive.</p>
        </div>
      </Modal>
    </div>
  )
}

function SuiviSection({
  data,
  setField,
}: {
  data: ReportFormData
  setField: <K extends keyof ReportFormData>(key: K, value: ReportFormData[K]) => void
}) {
  const today = new Date().toLocaleDateString('en-CA')  // date locale (WAT UTC+1), pas UTC

  return (
    <div className="mt-6 pt-6 border-t border-border">
      <h2 className="font-display font-semibold text-scale-base text-text-primary mb-4">
        Recommander un suivi
      </h2>
      <div className="flex items-center justify-between mb-4">
        <label className="font-body text-scale-base text-text-primary">
          Un suivi est nécessaire
        </label>
        <button
          type="button"
          onClick={() => setField('suivi_recommande', !data.suivi_recommande)}
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
            data.suivi_recommande ? 'bg-brand-primary' : 'bg-border'
          }`}
          role="switch"
          aria-checked={data.suivi_recommande}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
              data.suivi_recommande ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>
      {data.suivi_recommande && (
        <div>
          <label className="block font-body text-scale-sm text-text-primary mb-1">
            Date de suivi suggérée
          </label>
          <input
            type="date"
            min={today}
            value={data.date_suivi_suggeree}
            onChange={e => setField('date_suivi_suggeree', e.target.value)}
            className="w-full h-12 px-3 bg-surface-soft border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:border-brand-primary"
          />
        </div>
      )}
    </div>
  )
}
