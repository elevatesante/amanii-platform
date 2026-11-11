import { useMemo } from 'react'
import type { ReportFormData } from '@/features/sf/hooks/useReportForm'
import type { Centre } from '@/types/app'

const SEXES: Array<{ value: 'Féminin' | 'Masculin'; label: string }> = [
  { value: 'Féminin', label: 'Féminin' },
  { value: 'Masculin', label: 'Masculin' },
]

interface StepPatienteProps {
  data: ReportFormData
  setField: <K extends keyof ReportFormData>(key: K, value: ReportFormData[K]) => void
  errors: Partial<Record<keyof ReportFormData, string>>
  centres: Centre[]
}

function distinctSorted(values: Array<string | undefined | null>): string[] {
  const set = new Set(values.filter((v): v is string => !!v && v.trim() !== ''))
  return Array.from(set).sort((a, b) => a.localeCompare(b))
}

export function StepPatiente({ data, setField, errors, centres }: StepPatienteProps) {
  // Réutilise la liste de centres déjà chargée (offline-first, cf. useCentres) comme
  // source de suggestions — pas de nouvelle requête, champs libres malgré tout (une
  // patiente peut vivre dans une ville/commune sans centre partenaire Amanii).
  const paysOptions = useMemo(() => distinctSorted(centres.map(c => c.pays)), [centres])
  const villeOptions = useMemo(() => distinctSorted(centres.map(c => c.ville)), [centres])
  const communeOptions = useMemo(
    () => distinctSorted(
      centres.filter(c => c.ville.toLowerCase() === data.ville.trim().toLowerCase()).map(c => c.localite),
    ),
    [centres, data.ville],
  )

  function handleVilleChange(value: string) {
    setField('ville', value)
    if (data.commune) setField('commune', '')
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Âge */}
      <div>
        <label className="block font-body text-scale-sm text-text-primary mb-1">
          Âge <span className="text-brand-primary">*</span>
        </label>
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={data.age}
          onChange={e => setField('age', e.target.value)}
          className="w-full h-12 px-3 bg-surface-soft border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:border-brand-primary"
          placeholder="Ex : 28"
        />
        {errors.age && <p className="mt-1 font-body text-scale-sm text-error">{errors.age}</p>}
      </div>

      {/* Sexe */}
      <div>
        <label className="block font-body text-scale-sm text-text-primary mb-2">
          Sexe <span className="text-brand-primary">*</span>
        </label>
        <div className="flex gap-2">
          {SEXES.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              onClick={() => setField('sexe', value)}
              className={`min-h-[44px] px-6 rounded-full font-body text-scale-sm font-medium transition-colors ${
                data.sexe === value
                  ? 'bg-brand-primary text-white'
                  : 'bg-surface-soft text-text-primary border border-border'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {errors.sexe && <p className="mt-1 font-body text-scale-sm text-error">{errors.sexe}</p>}
      </div>

      {/* Profession */}
      <div>
        <label className="block font-body text-scale-sm text-text-primary mb-1">
          Profession
        </label>
        <input
          type="text"
          value={data.profession}
          onChange={e => setField('profession', e.target.value)}
          className="w-full h-12 px-3 bg-surface-soft border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:border-brand-primary"
          placeholder="Ex : Commerçante"
        />
      </div>

      {/* Pays — pré-rempli depuis l'indicatif du tel, reste modifiable */}
      <div>
        <label className="block font-body text-scale-sm text-text-primary mb-1">
          Pays
        </label>
        <input
          type="text"
          list="patiente-pays-options"
          value={data.pays}
          onChange={e => setField('pays', e.target.value)}
          className="w-full h-12 px-3 bg-surface-soft border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:border-brand-primary"
          placeholder="Ex : Côte d'Ivoire"
        />
        <datalist id="patiente-pays-options">
          {paysOptions.map(p => <option key={p} value={p} />)}
        </datalist>
        <p className="mt-1 font-body text-scale-xs text-text-hint">
          Détecté depuis le numéro de la patiente — modifiable si besoin.
        </p>
      </div>

      {/* Ville */}
      <div>
        <label className="block font-body text-scale-sm text-text-primary mb-1">
          Ville <span className="text-brand-primary">*</span>
        </label>
        <input
          type="text"
          list="patiente-ville-options"
          value={data.ville}
          onChange={e => handleVilleChange(e.target.value)}
          className="w-full h-12 px-3 bg-surface-soft border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:border-brand-primary"
          placeholder="Ex : Abidjan"
        />
        <datalist id="patiente-ville-options">
          {villeOptions.map(v => <option key={v} value={v} />)}
        </datalist>
        {errors.ville && <p className="mt-1 font-body text-scale-sm text-error">{errors.ville}</p>}
      </div>

      {/* Commune / subdivision — uniquement pertinent pour Abidjan (10 communes) */}
      {data.ville.trim().toLowerCase() === 'abidjan' && (
        <div>
          <label className="block font-body text-scale-sm text-text-primary mb-1">
            Commune
          </label>
          <input
            type="text"
            list="patiente-commune-options"
            value={data.commune}
            onChange={e => setField('commune', e.target.value)}
            className="w-full h-12 px-3 bg-surface-soft border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:border-brand-primary"
            placeholder="Ex : Cocody"
          />
          <datalist id="patiente-commune-options">
            {communeOptions.map(c => <option key={c} value={c} />)}
          </datalist>
        </div>
      )}
    </div>
  )
}
