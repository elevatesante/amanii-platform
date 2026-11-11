import { useState, useMemo, useRef, useEffect } from 'react'
import { addDays, format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { Skeleton, Tooltip } from '@/components/ui'
import { useSagesFemmes } from '../hooks/useSagesFemmes'
import { useSfDisponibles } from '../hooks/useSfDisponibles'
import { useDisponibilitesCalendrier, NB_JOURS_CALENDRIER } from '../hooks/useDisponibilitesCalendrier'

const CRENEAUX = ['matin', 'apres_midi', 'soir'] as const
type Creneau = (typeof CRENEAUX)[number]

const CRENEAU_LABELS: Record<Creneau, string> = { matin: 'Matin', apres_midi: 'Après-midi', soir: 'Soir' }
// Horaires d'ouverture Amanii réels : 8h-23h (voir api/_lib/systemPrompt.ts) — "soir"
// s'arrêtait à tort à 20h, y compris dans la détection du créneau en cours ci-dessous, qui
// retombait à `null` de 20h à 23h alors qu'Amanii est encore ouvert (Sophietall, 2026-09-17).
const CRENEAU_HEURES: Record<Creneau, string> = { matin: '8h–12h', apres_midi: '12h–17h', soir: '17h–23h' }

function formatCreneauxTooltip(creneauxToday: string[]): string[] {
  return CRENEAUX.filter((c) => creneauxToday.includes(c)).map((c) => `${CRENEAU_LABELS[c]} · ${CRENEAU_HEURES[c]}`)
}

function getCreneauActuel(): Creneau | null {
  const heure = new Date().getHours()
  if (heure >= 8 && heure < 12) return 'matin'
  if (heure >= 12 && heure < 17) return 'apres_midi'
  if (heure >= 17 && heure < 23) return 'soir'
  return null
}

type Niveau = 'vide' | 'tendu' | 'ok'

function niveauCouverture(count: number): Niveau {
  if (count === 0) return 'vide'
  if (count === 1) return 'tendu'
  return 'ok'
}

const NIVEAU_STYLES: Record<Niveau, string> = {
  vide: 'bg-red-50 border-red-200 text-red-700',
  tendu: 'bg-amber-50 border-amber-200 text-amber-700',
  ok: 'bg-green-50 border-green-200 text-green-700',
}

const NOM_SEMAINE = ['Cette semaine', 'Semaine prochaine', 'Dans 2 semaines']

export function DisponibilitesPage() {
  const { data: sfs = [], isLoading: sfsLoading } = useSagesFemmes()
  const sfActifs = useMemo(() => sfs.filter((sf) => sf.actif), [sfs])
  const sfActifsIds = useMemo(() => sfActifs.map((sf) => sf.id), [sfActifs])
  const sfNomParId = useMemo(
    () => new Map(sfActifs.map((sf) => [sf.id, `${sf.prenom} ${sf.nom}`])),
    [sfActifs],
  )

  const { sfDisponibles } = useSfDisponibles()
  const { data: calendrier, isLoading: calendrierLoading } = useDisponibilitesCalendrier(sfActifsIds)

  const [selectedCell, setSelectedCell] = useState<{ date: string; creneau: Creneau } | null>(null)
  const detailRef = useRef<HTMLDivElement>(null)

  // La liste peut être choisie depuis une case tout en haut de la page (1ère semaine) alors
  // que le panneau de détail s'affiche après les 3 tableaux — sans ceci, on a l'impression
  // que le clic ne fait rien tant qu'on n'a pas scrollé jusqu'en bas.
  useEffect(() => {
    if (selectedCell) {
      const id = requestAnimationFrame(() => {
        detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      })
      return () => cancelAnimationFrame(id)
    }
  }, [selectedCell])

  const creneauActuel = getCreneauActuel()
  const disponiblesMaintenant = creneauActuel
    ? sfDisponibles.filter((sf) => sf.creneaux_today.includes(creneauActuel))
    : []

  const jours = useMemo(
    () => Array.from({ length: NB_JOURS_CALENDRIER }, (_, i) => addDays(new Date(), i)),
    [],
  )
  const semaines = [jours.slice(0, 7), jours.slice(7, 14), jours.slice(14, 21)]

  const isLoading = sfsLoading || calendrierLoading

  function getCount(dateStr: string, creneau: Creneau): number {
    return calendrier?.get(dateStr)?.[creneau].size ?? 0
  }

  function getNoms(dateStr: string, creneau: Creneau): string[] {
    const ids = calendrier?.get(dateStr)?.[creneau] ?? new Set<string>()
    return [...ids].map((id) => sfNomParId.get(id) ?? '—').sort()
  }

  return (
    <div data-testid="disponibilites-page">
      <h1 className="font-display font-bold text-scale-xl text-text-primary mb-6">
        Disponibilités des sages-femmes
      </h1>

      {/* Résumé instantané */}
      <div className="grid sm:grid-cols-2 gap-4 mb-8">
        <div className="rounded-lg border border-border bg-surface-base p-4">
          <p className="font-body text-scale-xs text-text-hint uppercase tracking-wider mb-2">
            Disponible en ce moment
          </p>
          {disponiblesMaintenant.length === 0 ? (
            <p className="font-body text-scale-sm text-text-hint italic">
              Aucune sage-femme disponible actuellement.
            </p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {disponiblesMaintenant.map((sf) => (
                <li
                  key={sf.id}
                  className="rounded-full bg-green-50 border border-green-200 font-body text-scale-sm text-green-800"
                >
                  <Tooltip lines={formatCreneauxTooltip(sf.creneaux_today)}>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1">
                      <span className="w-2 h-2 rounded-full bg-green-500" />
                      {sf.prenom} {sf.nom}
                    </span>
                  </Tooltip>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-lg border border-border bg-surface-base p-4">
          <p className="font-body text-scale-xs text-text-hint uppercase tracking-wider mb-2">
            Disponible aujourd'hui
          </p>
          {sfDisponibles.length === 0 ? (
            <p className="font-body text-scale-sm text-text-hint italic">
              Aucune sage-femme disponible aujourd'hui.
            </p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {sfDisponibles.map((sf) => (
                <li
                  key={sf.id}
                  className="rounded-full bg-surface-lavender border border-border font-body text-scale-sm text-brand-primary"
                >
                  <Tooltip lines={formatCreneauxTooltip(sf.creneaux_today)}>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1">
                      {sf.prenom} {sf.nom}
                    </span>
                  </Tooltip>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Calendrier 3 semaines */}
      <h2 className="font-display font-bold text-scale-md text-text-primary mb-1">Vue sur 3 semaines</h2>
      <p className="font-body text-scale-sm text-text-hint mb-4">
        Nombre de sages-femmes disponibles par créneau — repère les jours en tension pour anticiper l'activité.
      </p>

      {isLoading ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-40 rounded-lg" />
          <Skeleton className="h-40 rounded-lg" />
          <Skeleton className="h-40 rounded-lg" />
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {semaines.map((semaine, semaineIdx) => (
            <div key={semaineIdx} className="overflow-x-auto">
              <p className="font-body font-medium text-scale-sm text-text-secondary mb-2">
                {NOM_SEMAINE[semaineIdx]}
              </p>
              <table className="w-full min-w-[640px] border-collapse">
                <thead>
                  <tr>
                    <th className="w-28 text-left font-body text-scale-xs text-text-hint pb-2"> </th>
                    {semaine.map((jour) => (
                      <th
                        key={jour.toISOString()}
                        className="text-center font-body text-scale-xs text-text-hint pb-2 capitalize"
                      >
                        {format(jour, 'EEE dd/MM', { locale: fr })}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {CRENEAUX.map((creneau) => (
                    <tr key={creneau}>
                      <td className="font-body text-scale-sm text-text-primary font-medium py-1 pr-2">
                        {CRENEAU_LABELS[creneau]}
                      </td>
                      {semaine.map((jour) => {
                        const dateStr = format(jour, 'yyyy-MM-dd')
                        const count = getCount(dateStr, creneau)
                        const niveau = niveauCouverture(count)
                        const isSelected = selectedCell?.date === dateStr && selectedCell?.creneau === creneau
                        return (
                          <td key={dateStr} className="p-1">
                            <button
                              type="button"
                              onClick={() => setSelectedCell(isSelected ? null : { date: dateStr, creneau })}
                              className={`w-full h-11 rounded-lg border font-body font-bold text-scale-sm transition-transform ${NIVEAU_STYLES[niveau]} ${
                                isSelected ? 'ring-2 ring-brand-primary' : 'hover:scale-[1.03]'
                              }`}
                            >
                              {count}
                            </button>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}

      {/* Détail du créneau sélectionné */}
      {selectedCell && (
        <div ref={detailRef} className="mt-6 rounded-lg border-2 border-brand-primary bg-surface-base p-4 scroll-mt-4">
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-display font-bold text-scale-sm text-text-primary capitalize">
              {format(parseISO(selectedCell.date), 'EEEE dd MMMM', { locale: fr })} — {CRENEAU_LABELS[selectedCell.creneau]}
              <span className="font-body font-normal text-scale-xs text-text-hint ml-2">
                ({CRENEAU_HEURES[selectedCell.creneau]})
              </span>
            </h3>
            <button
              type="button"
              onClick={() => setSelectedCell(null)}
              className="font-body text-scale-xs text-text-hint hover:text-brand-primary"
            >
              Fermer
            </button>
          </div>
          {getNoms(selectedCell.date, selectedCell.creneau).length === 0 ? (
            <p className="font-body text-scale-sm text-text-hint italic">
              Aucune sage-femme disponible sur ce créneau.
            </p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {getNoms(selectedCell.date, selectedCell.creneau).map((nom) => (
                <li
                  key={nom}
                  className="px-2.5 py-1 rounded-full bg-surface-soft font-body text-scale-sm text-text-primary"
                >
                  {nom}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
