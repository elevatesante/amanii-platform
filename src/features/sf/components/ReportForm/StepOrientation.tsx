import { useState } from 'react'
import { Skeleton } from '@/components/ui'
import { isSsuSaj } from '@/lib/utils'
import { rechercherCentres } from '@/features/sf/hooks/useCentres'
import type { Centre } from '@/types/app'
import type { ReportFormData } from '@/features/sf/hooks/useReportForm'

type SetField = <K extends keyof ReportFormData>(key: K, value: ReportFormData[K]) => void

interface StepOrientationProps {
  data: ReportFormData
  setField: SetField
  centres: Centre[]
  isLoading: boolean
}

export function StepOrientation({ data, setField, centres, isLoading }: StepOrientationProps) {
  const [query, setQuery] = useState('')
  const [autreNom, setAutreNom] = useState('')
  const [autreVille, setAutreVille] = useState('')

  // Bouton « Seulement les SSU-SAJ » (Sophietall, 2026-11-05), comme dans l'annuaire.
  const [seulementSaj, setSeulementSaj] = useState(false)
  const base = seulementSaj ? centres.filter(c => isSsuSaj(c.nom)) : centres
  const filtered = query.trim() ? rechercherCentres(base, query) : seulementSaj ? base : []

  const isSelected = (c: Centre) =>
    data.centres_orientes.some(s => s.nom === c.nom && s.ville === c.ville)

  function toggleCentre(c: Centre) {
    if (isSelected(c)) {
      setField(
        'centres_orientes',
        data.centres_orientes.filter(s => !(s.nom === c.nom && s.ville === c.ville))
      )
    } else {
      setField('centres_orientes', [
        ...data.centres_orientes,
        { nom: c.nom, ville: c.ville, localite: c.localite, telephone: c.telephone, pays: c.pays, adresse: c.adresse, carte: c.carte },
      ])
    }
  }

  function removeCentre(entry: typeof data.centres_orientes[0]) {
    setField(
      'centres_orientes',
      data.centres_orientes.filter(s => !(s.nom === entry.nom && s.ville === entry.ville))
    )
  }

  function addAutreCentre() {
    const nom = autreNom.trim()
    const ville = autreVille.trim()
    if (!nom) return
    const alreadyAdded = data.centres_orientes.some(s => s.nom === nom && s.ville === ville)
    if (!alreadyAdded) {
      setField('centres_orientes', [...data.centres_orientes, { nom, ville }])
    }
    setAutreNom('')
    setAutreVille('')
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Champ de recherche */}
      <div>
        <label className="block font-body text-scale-sm text-text-primary mb-1">
          Rechercher une ville...
        </label>
        <input
          type="search"
          placeholder="Rechercher une ville..."
          value={query}
          onChange={e => setQuery(e.target.value)}
          className="w-full h-12 px-3 bg-surface-soft border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:border-brand-primary"
        />
        <button
          type="button"
          onClick={() => setSeulementSaj(v => !v)}
          aria-pressed={seulementSaj}
          className={`mt-2 h-10 px-4 rounded-full border font-body text-scale-sm font-medium ${seulementSaj ? 'bg-brand-primary text-white border-brand-primary' : 'bg-white text-brand-primary border-brand-primary/40'}`}
        >
          💜 Seulement les SSU-SAJ{seulementSaj ? ' ✓' : ''}
        </button>
      </div>

      {/* Chips des centres sélectionnés */}
      {data.centres_orientes.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {data.centres_orientes.map(entry => (
            <span
              key={`${entry.nom}-${entry.ville}`}
              className="flex items-center bg-surface-lavender rounded-full px-3 py-1 font-body text-scale-sm text-text-primary"
            >
              {isSsuSaj(entry.nom) && <span aria-hidden="true">💜&nbsp;</span>}
              {entry.nom}
              <button
                type="button"
                onClick={() => removeCentre(entry)}
                aria-label={`Retirer ${entry.nom}`}
                className="ml-1 flex items-center justify-center min-h-[44px] min-w-[44px] text-text-secondary"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Skeleton pendant le chargement IDB */}
      {isLoading && (
        <div className="flex flex-col gap-2 mt-2" data-testid="skeleton-container">
          <Skeleton height={56} className="rounded-lg" />
          <Skeleton height={56} className="rounded-lg" />
          <Skeleton height={56} className="rounded-lg" />
        </div>
      )}

      {/* Cache vide après chargement */}
      {!isLoading && centres.length === 0 && (
        <p className="font-body text-scale-sm text-text-secondary mt-2">
          Les centres de santé seront disponibles dès votre prochaine connexion.
        </p>
      )}

      {/* Autre centre — ajout libre */}
      <div className="border-t border-border pt-4 mt-2">
        <p className="font-body text-scale-sm text-text-primary mb-2">Autre centre (non listé)</p>
        <div className="flex flex-col gap-2">
          <input
            type="text"
            value={autreNom}
            onChange={e => setAutreNom(e.target.value)}
            placeholder="Nom du centre *"
            className="w-full h-10 px-3 bg-surface-soft border border-border rounded-lg font-body text-scale-sm text-text-primary focus:outline-none focus:border-brand-primary"
          />
          <input
            type="text"
            value={autreVille}
            onChange={e => setAutreVille(e.target.value)}
            placeholder="Ville (optionnel)"
            className="w-full h-10 px-3 bg-surface-soft border border-border rounded-lg font-body text-scale-sm text-text-primary focus:outline-none focus:border-brand-primary"
          />
          <button
            type="button"
            onClick={addAutreCentre}
            disabled={!autreNom.trim()}
            className="h-10 px-4 bg-surface-lavender text-brand-primary rounded-lg font-body text-scale-sm font-medium disabled:opacity-40 self-start"
          >
            Ajouter ce centre
          </button>
        </div>
      </div>

      {/* Liste filtrée */}
      {!isLoading && centres.length > 0 && (query.trim() || seulementSaj) && (
        <>
          {filtered.length === 0 ? (
            /* AC-7 — aucun résultat */
            <p className="font-body text-scale-sm text-text-secondary mt-2">
              {seulementSaj ? `Aucun SSU-SAJ trouvé pour « ${query.trim()} ».` : `Aucun centre trouvé pour « ${query.trim()} ».`}
            </p>
          ) : (
            <ul className="flex flex-col gap-1">
              {filtered.map(c => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => toggleCentre(c)}
                    className="w-full flex items-center justify-between px-3 py-3 min-h-[44px] rounded-lg hover:bg-surface-soft text-left"
                  >
                    <div>
                      <p className="font-display font-bold text-scale-base text-text-primary">
                        {isSsuSaj(c.nom) && <span aria-label="Centre SSSU-SAJ">💜 </span>}
                        {c.nom}
                      </p>
                      {isSsuSaj(c.nom) && (
                        <p className="font-body text-scale-xs font-medium text-brand-primary">
                          Centre pour les jeunes · consultation gratuite
                        </p>
                      )}
                      <p className="font-body text-scale-sm text-text-secondary">
                        {[c.adresse, c.localite, c.ville].filter(Boolean).join(' · ')}
                      </p>
                      {c.telephone && (
                        <p className="font-body text-scale-sm text-text-hint">{c.telephone}</p>
                      )}
                    </div>
                    {isSelected(c) && (
                      <span
                        className="text-brand-primary font-bold text-lg ml-2 flex-shrink-0"
                        aria-hidden="true"
                      >
                        ✓
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
