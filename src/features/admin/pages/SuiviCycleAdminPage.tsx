import { useMemo, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { EmptyState } from '@/components/ui'
import {
  useAdminSuiviCycle,
  type PatienteSuiviCycle,
  type TypeRappelCycle,
} from '@/features/admin/hooks/useAdminSuiviCycle'

const REGULARITE_LABELS: Record<NonNullable<PatienteSuiviCycle['regularite']>, string> = {
  reguliers: 'Réguliers',
  irreguliers: 'Irréguliers',
  inconnu: 'Ne sait pas',
}

const FLUX_LABELS: Record<NonNullable<PatienteSuiviCycle['flux']>, string> = {
  leger: 'Léger',
  normal: 'Normal',
  abondant: 'Abondant',
}

const DOULEUR_LABELS: Record<NonNullable<PatienteSuiviCycle['douleur']>, string> = {
  aucune: 'Aucune',
  legere: 'Légère',
  moyenne: 'Moyenne',
  forte: 'Forte',
}

const SAIGNEMENT_HORS_REGLES_LABELS: Record<NonNullable<PatienteSuiviCycle['saignementHorsRegles']>, string> = {
  oui: 'Oui',
  non: 'Non',
  ne_sait_pas: 'Ne sait pas',
}

const GROSSESSE_POSSIBLE_LABELS: Record<NonNullable<PatienteSuiviCycle['grossessePossible']>, string> = {
  oui: 'Oui / possible',
  non: 'Non',
  ne_sait_pas: 'Ne sait pas',
  prefere_ne_pas_dire: "N'a pas répondu",
}

const CONTRACEPTION_LABELS: Record<NonNullable<PatienteSuiviCycle['contraception']>, string> = {
  aucune: 'Aucune',
  pilule_ou_hormonal: 'Pilule / hormonal',
  diu: 'DIU',
  autre: 'Autre',
  prefere_ne_pas_dire: "N'a pas répondu",
}

const RAPPEL_LABELS: Record<TypeRappelCycle, string> = {
  fenetre_fertilite: 'Fenêtre de fertilité',
  j_moins_3: 'J-3',
  jour_j: 'Jour J',
  pendant_regles: 'Pendant les règles',
  phase_folliculaire: 'Phase folliculaire',
  fin_regles: 'Fin des règles',
}

function formatDate(dateIso: string): string {
  return format(parseISO(dateIso), 'd MMM yyyy', { locale: fr })
}

function joursDepuis(dateIso: string): number {
  return Math.round((Date.now() - parseISO(dateIso).getTime()) / (24 * 60 * 60 * 1000))
}

// Même pattern que WhatsappConversationsPage.tsx / PaiementsPatientesPage.tsx : cette page
// affiche des données de santé (flux, douleur, symptômes) à côté du numéro — masquer
// évite d'exposer un numéro complet en clair à côté de ces données à l'écran ou en capture.
function masquerTel(tel: string): string {
  if (!tel || tel.length < 6) return '••••••'
  return tel.slice(0, -4).replace(/\d/g, '•') + tel.slice(-2)
}

type FiltreRappels = 'toutes' | 'actives' | 'inactives'

export function SuiviCycleAdminPage() {
  const { data, isLoading } = useAdminSuiviCycle()
  const [recherche, setRecherche] = useState('')
  const [filtreRappels, setFiltreRappels] = useState<FiltreRappels>('toutes')

  const patientes = data?.patientes ?? []

  const nbRappelsActives = patientes.filter(p => p.rappelsActives === true).length
  const nbDouleurForte = patientes.filter(p => p.douleur === 'forte').length
  const nbGrossessePossible = patientes.filter(p => p.grossessePossible === 'oui').length

  const patientesFiltrees = useMemo(() => {
    return patientes.filter(p => {
      if (filtreRappels === 'actives' && p.rappelsActives !== true) return false
      if (filtreRappels === 'inactives' && p.rappelsActives === true) return false
      if (recherche && !p.tel.includes(recherche.trim())) return false
      return true
    })
  }, [patientes, filtreRappels, recherche])

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display font-bold text-scale-lg text-text-primary mb-1">Compagnon de cycle</h1>
        <p className="font-body text-scale-sm text-text-secondary">
          Suivi des patientes qui enregistrent leur cycle avec Amanii (dates déclarées, questionnaire d'accueil, rappels proactifs envoyés).
          Les urgences détectées pendant ce parcours sont signalées par un logo 🚨 sur la conversation WhatsApp, comme toute urgence.
        </p>
      </div>

      {isLoading ? (
        <p className="font-body text-scale-sm text-text-secondary">Chargement…</p>
      ) : patientes.length === 0 ? (
        <EmptyState
          title="Aucune patiente n'a encore démarré de suivi"
          description="Dès qu'une patiente demande à suivre son cycle sur WhatsApp, elle apparaîtra ici."
        />
      ) : (
        <>
          {/* Compteurs — pouls rapide du produit, pas de détail patiente ici */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="bg-surface-base border border-border rounded-lg shadow-level-1 p-4">
              <p className="font-body text-scale-xs text-text-hint mb-1">Patientes suivies</p>
              <p className="font-display font-bold text-scale-lg text-text-primary">{patientes.length}</p>
            </div>
            <div className="bg-surface-base border border-border rounded-lg shadow-level-1 p-4">
              <p className="font-body text-scale-xs text-text-hint mb-1">Rappels activés</p>
              <p className="font-display font-bold text-scale-lg text-text-primary">{nbRappelsActives}</p>
            </div>
            <div className="bg-surface-base border border-border rounded-lg shadow-level-1 p-4">
              <p className="font-body text-scale-xs text-text-hint mb-1">Rappels envoyés (7 derniers jours)</p>
              <p className="font-display font-bold text-scale-lg text-text-primary">{data?.nbRappelsEnvoyes7j ?? 0}</p>
            </div>
            <div className={`border rounded-lg shadow-level-1 p-4 ${nbDouleurForte > 0 ? 'bg-error/5 border-error' : 'bg-surface-base border-border'}`}>
              <p className="font-body text-scale-xs text-text-hint mb-1">Douleur forte signalée</p>
              <p className={`font-display font-bold text-scale-lg ${nbDouleurForte > 0 ? 'text-error' : 'text-text-primary'}`}>{nbDouleurForte}</p>
            </div>
            <div className={`border rounded-lg shadow-level-1 p-4 ${nbGrossessePossible > 0 ? 'bg-error/5 border-error' : 'bg-surface-base border-border'}`}>
              <p className="font-body text-scale-xs text-text-hint mb-1">Grossesse possible signalée</p>
              <p className={`font-display font-bold text-scale-lg ${nbGrossessePossible > 0 ? 'text-error' : 'text-text-primary'}`}>{nbGrossessePossible}</p>
            </div>
          </div>

          {/* Filtres */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={recherche}
              onChange={e => setRecherche(e.target.value)}
              placeholder="Rechercher un numéro…"
              className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
              aria-label="Rechercher par numéro de téléphone"
            />
            <div className="flex rounded-lg border border-border overflow-hidden" role="group" aria-label="Filtrer par consentement aux rappels">
              {([
                ['toutes', 'Toutes'],
                ['actives', 'Rappels activés'],
                ['inactives', 'Rappels non activés'],
              ] as [FiltreRappels, string][]).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFiltreRappels(key)}
                  className={`px-3 py-2 font-body text-scale-sm transition-colors ${
                    filtreRappels === key
                      ? 'bg-brand-primary text-white'
                      : 'bg-surface-base text-text-secondary hover:bg-surface-lavender'
                  }`}
                  aria-pressed={filtreRappels === key}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {patientesFiltrees.length === 0 ? (
            <EmptyState title="Aucune patiente ne correspond à ce filtre" />
          ) : (
            <div className="overflow-x-auto bg-surface-base border border-border rounded-lg shadow-level-1">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-border">
                    {['Téléphone', 'Dernières règles', 'Cycles enreg.', 'Durée cycle', 'Régularité', 'Flux', 'Douleur', 'Saignement hors règles', 'Grossesse possible', 'Contraception', 'Rappels', 'Dernier rappel envoyé'].map(h => (
                      <th key={h} className="px-4 py-2.5 font-body text-scale-xs font-bold text-text-hint uppercase tracking-wide whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {patientesFiltrees.map(p => {
                    const retardJours = joursDepuis(p.dernierDebutRegles)
                    return (
                      <tr key={p.tel} className="border-b border-border last:border-0 hover:bg-surface-lavender/40">
                        <td className="px-4 py-2.5 font-body text-scale-sm text-text-primary whitespace-nowrap">{masquerTel(p.tel)}</td>
                        <td className="px-4 py-2.5 font-body text-scale-sm text-text-secondary whitespace-nowrap">
                          {formatDate(p.dernierDebutRegles)}
                          {retardJours > 45 && (
                            <span className="ml-1.5 text-error font-bold" title="Aucune nouvelle date enregistrée depuis plus de 45 jours">·  {retardJours}j</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 font-body text-scale-sm text-text-secondary">{p.nombreCyclesEnregistres}</td>
                        <td className="px-4 py-2.5 font-body text-scale-sm text-text-secondary whitespace-nowrap">
                          {p.dureeCycleEstimeeJours ? `${p.dureeCycleEstimeeJours} j` : '—'}
                        </td>
                        <td className="px-4 py-2.5 font-body text-scale-sm text-text-secondary whitespace-nowrap">
                          {p.regularite ? REGULARITE_LABELS[p.regularite] : '—'}
                        </td>
                        <td className="px-4 py-2.5 font-body text-scale-sm text-text-secondary whitespace-nowrap">
                          {p.flux ? FLUX_LABELS[p.flux] : '—'}
                        </td>
                        <td className="px-4 py-2.5 font-body text-scale-sm whitespace-nowrap">
                          {p.douleur ? (
                            <span className={p.douleur === 'forte' ? 'text-error font-bold' : 'text-text-secondary'}>
                              {DOULEUR_LABELS[p.douleur]}
                            </span>
                          ) : '—'}
                        </td>
                        <td className="px-4 py-2.5 font-body text-scale-sm whitespace-nowrap">
                          {p.saignementHorsRegles ? (
                            <span className={p.saignementHorsRegles === 'oui' ? 'text-error font-bold' : 'text-text-secondary'}>
                              {SAIGNEMENT_HORS_REGLES_LABELS[p.saignementHorsRegles]}
                            </span>
                          ) : '—'}
                        </td>
                        <td className="px-4 py-2.5 font-body text-scale-sm whitespace-nowrap">
                          {p.grossessePossible ? (
                            <span className={p.grossessePossible === 'oui' ? 'text-error font-bold' : 'text-text-secondary'}>
                              {GROSSESSE_POSSIBLE_LABELS[p.grossessePossible]}
                            </span>
                          ) : '—'}
                        </td>
                        <td className="px-4 py-2.5 font-body text-scale-sm text-text-secondary whitespace-nowrap">
                          {p.contraception ? CONTRACEPTION_LABELS[p.contraception] : '—'}
                        </td>
                        <td className="px-4 py-2.5 font-body text-scale-sm whitespace-nowrap">
                          {p.rappelsActives === true ? (
                            <span className="inline-flex px-2 py-0.5 rounded-full bg-success/10 text-success font-body text-scale-xs font-bold">Activés</span>
                          ) : p.rappelsActives === false ? (
                            <span className="font-body text-scale-xs text-text-hint">Refusés</span>
                          ) : (
                            <span className="font-body text-scale-xs text-text-hint">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 font-body text-scale-sm text-text-secondary whitespace-nowrap">
                          {p.dernierRappelType && p.dernierRappelEnvoyeAt
                            ? `${RAPPEL_LABELS[p.dernierRappelType]} · ${formatDate(p.dernierRappelEnvoyeAt)}`
                            : '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  )
}
