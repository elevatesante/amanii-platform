import { useState } from 'react'
import type { ReportFormData } from '@/features/sf/hooks/useReportForm'

const MOTIFS_ECHANGE = [
  'Cycle menstruel & menstruations',
  'Contraception & planning familial',
  'Grossesse & maternité',
  'Fertilité / désir de grossesse',
  'Grossesse indésirée',
  'Santé sexuelle & rapports sexuels',
  'Santé intime / infections gynécologiques',
  'Santé gynécologique / symptômes physiques',
  'Hygiène intime & éducation santé',
  'Santé mentale / soutien émotionnel / bien-être',
  'Violences & situations sensibles',
  'Post-partum / allaitement',
  'Information / orientation / conseils généraux',
  'Santé de l\'homme',
  'Dermatologie',
  'Santé générale',
  'Autre',
] as const

const SYMPTOMES_PAR_MOTIF: Record<string, string[]> = {
  'Cycle menstruel & menstruations': [
    'douleurs menstruelles / crampes', 'règles irrégulières', 'absence de règles',
    'règles abondantes', 'syndrome prémenstruel (SPM)', 'fatigue', 'maux de tête', 'vertiges',
  ],
  'Contraception & planning familial': [
    'effets secondaires contraception', 'oubli de pilule', 'saignements intermenstruels',
    'changement de méthode contraceptive', 'douleurs sous contraception',
    'questions générales contraception', 'utilisation excessive de pilule du lendemain',
    'effets secondaires liés à la pilule du lendemain', 'prise répétée de pilule du lendemain',
  ],
  'Grossesse & maternité': [
    'retard de règles', 'suspicion de grossesse', 'nausées / vomissements',
    'douleurs abdominales', 'saignements', 'accouchement', 'fatigue intense',
    "difficultés d'allaitement", 'montée de lait douloureuse', 'baby blues',
  ],
  'Fertilité / désir de grossesse': [
    "difficulté à concevoir", 'cycles irréguliers', "absence d'ovulation",
    'questions fertilité', 'suivi ovulation',
  ],
  'Grossesse indésirée': [
    'détresse émotionnelle / choc',
    "demande d'information sur les options",
    'questions sur l\'IVG / interruption de grossesse',
    'pression ou violence de l\'entourage',
    'culpabilité / honte / peur du jugement',
    'isolement / manque de soutien',
    'difficultés financières',
    'grossesse suite à un viol ou contrainte',
    'demande d\'orientation / accompagnement',
    'questions sur l\'adoption',
    'ambivalence / indécision',
  ],
  'Santé sexuelle & rapports sexuels': [
    'douleurs pendant les rapports', 'saignements après rapport',
    'absence de libido', 'questions santé sexuelle', 'protection / prévention',
  ],
  'Santé intime / infections gynécologiques': [
    'pertes vaginales inhabituelles', 'démangeaisons', 'odeurs inhabituelles',
    'brûlures', 'douleurs urinaires', 'suspicion IST', 'irritation intime',
  ],
  'Santé gynécologique / symptômes physiques': [
    'SOPK', 'endométriose', 'fibrome utérin', 'myome', 'kystes ovariens',
    'douleurs pelviennes', 'grossesse non désirée',
    "détresse liée à une grossesse non planifiée",
    "demande d'orientation / accompagnement", 'questions sur options possibles',
  ],
  'Hygiène intime & éducation santé': [
    'irritation', "mauvaises pratiques d'hygiène",
    'questions hygiène menstruelle', 'odeur intime', 'inconfort',
  ],
  'Santé mentale / soutien émotionnel / bien-être': [
    'stress', 'anxiété', 'fatigue mentale', "troubles de l'humeur",
    'tristesse persistante', 'surcharge émotionnelle', 'troubles du sommeil liés au stress',
  ],
  'Violences & situations sensibles': [
    'violence physique', 'violence sexuelle', 'violence psychologique',
    'situation dangereuse', "besoin d'aide urgente",
  ],
  'Post-partum / allaitement': [
    'douleurs post-accouchement', "difficultés d'allaitement", 'montée de lait',
    'baby blues / dépression post-partum', 'cicatrisation', 'reprise des règles', 'fatigue intense',
  ],
  'Information / orientation / conseils généraux': [
    'question générale sans symptôme précis', "demande d'orientation",
  ],
  'Santé de l\'homme': [
    'brûlures en urinant', 'écoulement urétral', 'boutons sur le pénis',
    'démangeaisons génitales', 'douleur ou gonflement des testicules',
    "difficultés d'érection", 'éjaculation précoce', "suspicion d'IST",
  ],
  'Dermatologie': [
    'éruption cutanée', 'démangeaisons', 'boutons', 'plaies ou lésions cutanées',
    'mycose', 'taches sur la peau', 'allergie cutanée',
  ],
  'Santé générale': [],
  'Autre': [],
}

const RESULTATS: Array<{ value: ReportFormData['resultat']; label: string }> = [
  { value: 'resolu', label: 'Résolu' },
  { value: 'orientation_centre', label: 'Orientation vers un autre professionnel / centre' },
  { value: 'necessite_suivi', label: 'Nécessite un suivi' },
  { value: 'non_resolu', label: 'Non résolu' },
  { value: 'en_cours', label: 'En cours' },
]

const SOURCES: Array<{ value: string; label: string }> = [
  { value: 'reseaux_sociaux', label: 'Réseaux sociaux' },
  { value: 'bouche_a_oreille', label: 'Bouche-à-oreille' },
  { value: 'structure_sante', label: 'Structure de santé' },
  { value: 'carte_jeune', label: 'Carte Jeune' },
]
const SOURCES_CONNUES = new Set(SOURCES.map(s => s.value))

// Toutes les catégories "vraies" — sert à repérer l'emplacement "Autre" dans `service`
// (n'importe quelle valeur qui n'est pas une de ces catégories connues).
export const MOTIFS_CONNUS = new Set<string>(MOTIFS_ECHANGE.filter(m => m !== 'Autre'))

// Le motif "Autre" est sélectionné mais pas encore précisé tant que sa valeur reste le
// sentinel littéral 'Autre' — utilisé aussi par ReportForm.tsx pour la validation.
export function hasUnlabeledAutreMotif(service: string[]): boolean {
  return service.includes('Autre')
}

const AUTRE_MOTIF_SLOT_KEY = '__autre_motif__'

interface StepTeleconseilProps {
  data: ReportFormData
  setField: <K extends keyof ReportFormData>(key: K, value: ReportFormData[K]) => void
  errors: Partial<Record<keyof ReportFormData, string>>
}

export function StepTeleconseil({ data, setField, errors }: StepTeleconseilProps) {
  const [autreOpen, setAutreOpen] = useState<string | null>(null)
  const [autreInputs, setAutreInputs] = useState<Record<string, string>>({})
  // Symptômes personnalisés ("+ Autre") suivis par catégorie d'origine, pour les afficher au
  // même niveau que les symptômes prédéfinis (plutôt que dans une section à part).
  const [customByMotif, setCustomByMotif] = useState<Record<string, string[]>>({})
  const [autreMotifDraft, setAutreMotifDraft] = useState('')

  // "Autre" source : sélectionnée dès qu'une entrée du tableau n'est ni vide ni une source connue
  // (couvre à la fois le sentinel 'autre' initial et le texte libre déjà saisi).
  const autreSourceIndex = data.source_decouverte.findIndex(s => s !== '' && !SOURCES_CONNUES.has(s))
  const isSourceAutreSelected = autreSourceIndex !== -1
  const autreSourceValue = isSourceAutreSelected ? data.source_decouverte[autreSourceIndex] : ''

  // "Autre" motif de l'échange : même principe — un emplacement dans `service` contenant soit
  // le sentinel littéral 'Autre' (pas encore précisé), soit le libellé saisi par la SF.
  const autreMotifIndex = data.service.findIndex(s => s !== '' && !MOTIFS_CONNUS.has(s))
  const isAutreMotifSelected = autreMotifIndex !== -1
  const autreMotifValue = isAutreMotifSelected ? data.service[autreMotifIndex] : ''
  const isAutreMotifLabeled = isAutreMotifSelected && autreMotifValue !== 'Autre'

  // Clé de suivi des symptômes personnalisés pour une catégorie donnée : stable même si le
  // libellé "Autre" est modifié, contrairement aux autres catégories dont le nom ne change pas.
  function customKeyFor(motif: string): string {
    return isAutreMotifSelected && data.service[autreMotifIndex] === motif ? AUTRE_MOTIF_SLOT_KEY : motif
  }

  function toggleMotif(motif: string) {
    if (data.service.includes(motif)) {
      const next = data.service.filter(m => m !== motif)
      const remaining = new Set(next.flatMap(m => SYMPTOMES_PAR_MOTIF[m] ?? []))
      const predefinedDeMotif = new Set(SYMPTOMES_PAR_MOTIF[motif] ?? [])
      const customDeMotif = new Set(customByMotif[motif] ?? [])
      setField('service', next)
      setField('motifs', data.motifs.filter(s => {
        if (customDeMotif.has(s)) return false
        if (predefinedDeMotif.has(s)) return remaining.has(s)
        return true
      }))
      setCustomByMotif(prev => { const n = { ...prev }; delete n[motif]; return n })
      if (autreOpen === motif) setAutreOpen(null)
    } else {
      setField('service', [...data.service, motif])
    }
  }

  function toggleMotifAutre() {
    if (isAutreMotifSelected) {
      const label = data.service[autreMotifIndex]
      const next = data.service.filter((_, i) => i !== autreMotifIndex)
      const customDeAutre = new Set(customByMotif[AUTRE_MOTIF_SLOT_KEY] ?? [])
      setField('service', next)
      setField('motifs', data.motifs.filter(s => !customDeAutre.has(s)))
      setCustomByMotif(prev => { const n = { ...prev }; delete n[AUTRE_MOTIF_SLOT_KEY]; return n })
      setAutreMotifDraft('')
      if (autreOpen === label) setAutreOpen(null)
    } else {
      setField('service', [...data.service, 'Autre'])
    }
  }

  function confirmAutreMotifLabel() {
    const trimmed = autreMotifDraft.trim()
    if (!trimmed) return
    setField('service', data.service.map((s, i) => i === autreMotifIndex ? trimmed : s))
  }

  function toggleSymptome(symptome: string) {
    if (data.motifs.includes(symptome)) {
      setField('motifs', data.motifs.filter(m => m !== symptome))
    } else {
      setField('motifs', [...data.motifs, symptome])
    }
  }

  function addAutreForMotif(motif: string) {
    const trimmed = (autreInputs[motif] ?? '').trim()
    if (!trimmed || data.motifs.includes(trimmed)) return
    const key = customKeyFor(motif)
    setField('motifs', [...data.motifs, trimmed])
    setCustomByMotif(prev => ({ ...prev, [key]: [...(prev[key] ?? []), trimmed] }))
    setAutreInputs(prev => ({ ...prev, [motif]: '' }))
    setAutreOpen(null)
  }

  function removeCustomSymptome(motif: string, symptome: string) {
    const key = customKeyFor(motif)
    setField('motifs', data.motifs.filter(m => m !== symptome))
    setCustomByMotif(prev => ({ ...prev, [key]: (prev[key] ?? []).filter(s => s !== symptome) }))
  }

  function toggleSource(value: string) {
    const next = data.source_decouverte.includes(value)
      ? data.source_decouverte.filter(s => s !== value)
      : [...data.source_decouverte, value]
    setField('source_decouverte', next)
  }

  function toggleSourceAutre() {
    if (isSourceAutreSelected) {
      setField('source_decouverte', data.source_decouverte.filter((_, i) => i !== autreSourceIndex))
    } else {
      setField('source_decouverte', [...data.source_decouverte, 'autre'])
    }
  }

  function setSourceAutreValue(value: string) {
    setField('source_decouverte', data.source_decouverte.map(
      (s, i) => i === autreSourceIndex ? (value === '' ? 'autre' : value) : s,
    ))
  }

  function toggleResultat(val: ReportFormData['resultat'][number]) {
    const current = data.resultat
    const next = current.includes(val)
      ? current.filter(r => r !== val)
      : [...current, val]
    setField('resultat', next)
    if (!next.includes('necessite_suivi')) setField('date_suivi_suggeree', '')
  }

  const today = new Date().toLocaleDateString('en-CA')

  return (
    <div className="flex flex-col gap-6">

      {/* Motif(s) de l'échange — multi-select */}
      <div>
        <label className="block font-body text-scale-sm text-text-primary mb-2">
          Motif(s) de l'échange <span className="text-brand-primary">*</span>
        </label>
        <div className="flex flex-wrap gap-2">
          {MOTIFS_ECHANGE.map(m => {
            if (m === 'Autre') {
              return (
                <button
                  key={m}
                  type="button"
                  onClick={toggleMotifAutre}
                  className={`min-h-[36px] px-3 rounded-full font-body text-scale-sm font-medium transition-colors ${
                    isAutreMotifSelected
                      ? 'bg-brand-primary text-white'
                      : 'bg-surface-soft text-text-primary border border-border'
                  }`}
                >
                  Autre
                </button>
              )
            }
            const isSelected = data.service.includes(m)
            return (
              <button
                key={m}
                type="button"
                onClick={() => toggleMotif(m)}
                className={`min-h-[36px] px-3 rounded-full font-body text-scale-sm font-medium transition-colors ${
                  isSelected
                    ? 'bg-brand-primary text-white'
                    : 'bg-surface-soft text-text-primary border border-border'
                }`}
              >
                {m}
              </button>
            )
          })}
        </div>
        {errors.service && <p className="mt-1 font-body text-scale-sm text-error">{errors.service}</p>}
      </div>

      {/* Symptômes — groupés par motif, chacun avec son "Autre" */}
      {data.service.length > 0 && (
        <div className="flex flex-col gap-3">
          <label className="block font-body text-scale-sm text-text-primary">
            Symptômes <span className="text-brand-primary">*</span>
          </label>

          {data.service.map(motif => {
            const isAutreMotifSlot = isAutreMotifSelected && data.service[autreMotifIndex] === motif

            // Étape intermédiaire pour "Autre" : préciser le motif de l'échange avant de
            // pouvoir associer des symptômes — pas d'accès direct aux symptômes tant que
            // ce motif n'est pas renseigné.
            if (isAutreMotifSlot && !isAutreMotifLabeled) {
              return (
                <div key="__autre_motif_label__" className="rounded-xl border border-border bg-surface-soft p-3">
                  <p className="font-body text-scale-xs font-semibold text-brand-primary mb-2 leading-tight">
                    Autre — précisez le motif de l'échange
                  </p>
                  <div className="flex gap-2 w-full">
                    <input
                      type="text"
                      autoFocus
                      value={autreMotifDraft}
                      onChange={e => setAutreMotifDraft(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') { e.preventDefault(); confirmAutreMotifLabel() }
                      }}
                      placeholder="Motif de l'échange…"
                      className="flex-1 h-9 px-3 bg-white border border-[#2d9b6b]/40 rounded-lg font-body text-scale-sm text-text-primary focus:outline-none focus:border-[#2d9b6b]"
                    />
                    <button
                      type="button"
                      onClick={confirmAutreMotifLabel}
                      disabled={!autreMotifDraft.trim()}
                      className="h-9 px-4 bg-[#2d9b6b] text-white rounded-lg font-body text-scale-sm font-medium disabled:opacity-40"
                    >
                      Valider
                    </button>
                  </div>
                </div>
              )
            }

            const symptomes = SYMPTOMES_PAR_MOTIF[motif] ?? []
            const customPills = customByMotif[customKeyFor(motif)] ?? []
            // Une catégorie sans symptômes prédéfinis (ex. "Autre" une fois précisé, "Santé
            // générale") affiche directement le champ de saisie libre, sans clic supplémentaire.
            const isAutreOpen = autreOpen === motif || symptomes.length === 0
            const autreVal = autreInputs[motif] ?? ''

            return (
              <div key={motif} className="rounded-xl border border-border bg-surface-soft p-3">
                <p className="font-body text-scale-xs font-semibold text-brand-primary mb-2 leading-tight">
                  {motif}
                </p>
                <div className="flex flex-wrap gap-2">
                  {symptomes.map(symptome => {
                    const isSelected = data.motifs.includes(symptome)
                    return (
                      <button
                        key={symptome}
                        type="button"
                        onClick={() => toggleSymptome(symptome)}
                        className={`min-h-[32px] px-3 rounded-full font-body text-scale-sm font-medium transition-colors ${
                          isSelected
                            ? 'bg-[#2d9b6b] text-white'
                            : 'bg-[#e8f7f2] text-[#2d9b6b] border border-[#2d9b6b]/30 hover:border-[#2d9b6b]'
                        }`}
                      >
                        {symptome}
                      </button>
                    )
                  })}

                  {/* Symptômes personnalisés déjà ajoutés — au même niveau que les prédéfinis */}
                  {customPills.map(symptome => (
                    <button
                      key={symptome}
                      type="button"
                      onClick={() => removeCustomSymptome(motif, symptome)}
                      className="min-h-[32px] px-3 rounded-full font-body text-scale-sm font-medium bg-[#2d9b6b] text-white transition-colors"
                    >
                      {symptome} ✕
                    </button>
                  ))}

                  {/* Bouton Autre */}
                  {!isAutreOpen ? (
                    <button
                      type="button"
                      onClick={() => setAutreOpen(motif)}
                      className="min-h-[32px] px-3 rounded-full font-body text-scale-sm font-medium bg-[#e8f7f2] text-[#2d9b6b] border border-dashed border-[#2d9b6b]/40 hover:border-[#2d9b6b] transition-colors"
                    >
                      + Autre
                    </button>
                  ) : (
                    <div className="flex gap-2 w-full mt-1">
                      <input
                        type="text"
                        autoFocus
                        value={autreVal}
                        onChange={e => setAutreInputs(prev => ({ ...prev, [motif]: e.target.value }))}
                        onKeyDown={e => {
                          if (e.key === 'Enter') { e.preventDefault(); addAutreForMotif(motif) }
                          if (e.key === 'Escape') { setAutreOpen(null) }
                        }}
                        placeholder="Saisir un symptôme…"
                        className="flex-1 h-9 px-3 bg-white border border-[#2d9b6b]/40 rounded-lg font-body text-scale-sm text-text-primary focus:outline-none focus:border-[#2d9b6b]"
                      />
                      <button
                        type="button"
                        onClick={() => addAutreForMotif(motif)}
                        disabled={!autreVal.trim()}
                        className="h-9 px-4 bg-[#2d9b6b] text-white rounded-lg font-body text-scale-sm font-medium disabled:opacity-40"
                      >
                        +
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )
          })}

          {errors.motifs && <p className="font-body text-scale-sm text-error">{errors.motifs}</p>}
        </div>
      )}

      {/* Diagnostic de la consultation */}
      <div>
        <label className="block font-body text-scale-sm text-text-primary mb-1">
          Diagnostic de la consultation <span className="text-brand-primary">*</span>
        </label>
        <p className="font-body text-scale-xs text-text-hint italic mb-2">
          Exemples : « Infection suspectée », « Test de grossesse conseillé », « Règles irrégulières »,
          « À surveiller », « Orientation vers un médecin », etc. Ces exemples sont là pour vous guider —
          indiquez le diagnostic que vous jugez le plus approprié.
        </p>
        <textarea
          value={data.diagnostic}
          onChange={e => setField('diagnostic', e.target.value)}
          rows={3}
          className="w-full px-3 py-3 bg-surface-soft border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:border-brand-primary resize-none"
          placeholder="Ex : Infection suspectée…"
        />
        {errors.diagnostic && <p className="mt-1 font-body text-scale-sm text-error">{errors.diagnostic}</p>}
      </div>

      {/* Résultat du problème à la fin de l'appel */}
      <div>
        <label className="block font-body text-scale-sm text-text-primary mb-2">
          Résultat du problème à la fin de l'appel <span className="text-brand-primary">*</span>
        </label>
        <div className="flex flex-col gap-2">
          {RESULTATS.map(({ value, label }) => {
            const isSelected = data.resultat.includes(value)
            return (
              <button
                key={value}
                type="button"
                onClick={() => toggleResultat(value)}
                className={`min-h-[52px] px-4 py-3 rounded-xl font-body text-scale-sm font-medium text-left transition-colors flex items-center gap-3 ${
                  isSelected
                    ? 'bg-brand-primary text-white'
                    : 'bg-surface-soft text-text-primary border border-border'
                }`}
              >
                <span className={`w-5 h-5 rounded flex-shrink-0 border-2 flex items-center justify-center ${
                  isSelected ? 'border-white' : 'border-border'
                }`}>
                  {isSelected && <span className="w-2.5 h-2.5 rounded-sm bg-white" />}
                </span>
                {label}
              </button>
            )
          })}
        </div>
        {errors.resultat && <p className="mt-1 font-body text-scale-sm text-error">{errors.resultat}</p>}

        {/* Date de suivi — apparaît uniquement si "Nécessite un suivi" */}
        {data.resultat.includes('necessite_suivi') && (
          <div className="mt-3 ml-0">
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
            {errors.date_suivi_suggeree && (
              <p className="mt-1 font-body text-scale-sm text-error">{errors.date_suivi_suggeree}</p>
            )}
          </div>
        )}
      </div>

      {/* Commentaires */}
      <div>
        <label className="block font-body text-scale-sm text-text-primary mb-1">
          Commentaires
        </label>
        <textarea
          value={data.commentaires}
          onChange={e => setField('commentaires', e.target.value)}
          rows={3}
          className="w-full px-3 py-3 bg-surface-soft border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:border-brand-primary resize-none"
          placeholder="Observations complémentaires..."
        />
      </div>

      {/* Source de découverte */}
      <div>
        <label className="block font-body text-scale-sm text-text-primary mb-2">
          Source de découverte
        </label>
        <div className="flex flex-wrap gap-2">
          {SOURCES.map(({ value, label }) => {
            const isSelected = data.source_decouverte.includes(value)
            return (
              <button
                key={value}
                type="button"
                onClick={() => toggleSource(value)}
                className={`min-h-[44px] px-3 rounded-full font-body text-scale-sm font-medium transition-colors ${
                  isSelected
                    ? 'bg-brand-primary text-white'
                    : 'bg-surface-soft text-text-primary border border-border'
                }`}
              >
                {label}
              </button>
            )
          })}
          <button
            type="button"
            onClick={toggleSourceAutre}
            className={`min-h-[44px] px-3 rounded-full font-body text-scale-sm font-medium transition-colors ${
              isSourceAutreSelected
                ? 'bg-brand-primary text-white'
                : 'bg-surface-soft text-text-primary border border-border'
            }`}
          >
            Autre
          </button>
        </div>
        {/* Sélectionner "Autre" affiche tout de suite le champ de saisie libre */}
        {isSourceAutreSelected && (
          <input
            type="text"
            autoFocus
            value={autreSourceValue === 'autre' ? '' : autreSourceValue}
            onChange={e => setSourceAutreValue(e.target.value)}
            placeholder="Préciser la source…"
            className="mt-2 w-full h-11 px-3 bg-surface-soft border border-border rounded-lg font-body text-scale-sm text-text-primary focus:outline-none focus:border-brand-primary"
          />
        )}
      </div>

    </div>
  )
}
