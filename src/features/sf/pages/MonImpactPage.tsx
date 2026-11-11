import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { EmptyState, Skeleton } from '@/components/ui'
import { supabase } from '@/lib/supabase'

// « Mon impact » (Sophietall, 2026-11-03) : les sages-femmes veulent savoir ce
// que sont devenus les jeunes qu'elles ont conseillés. Résultats simplifiés seulement (migration
// 092) : avis seulement s'il est positif et sans détail personnel, jamais de numéro.
// Vocabulaire neutre : il y a aussi des garçons (« la personne », pas « la patiente »).

interface Ligne {
  rapport_id: string
  identifiant: string | null
  date_consultation: string
  service: string | null
  motifs: string[] | null
  resume: string | null
  age: number | null
  sexe: string | null
  suivi_recommande: boolean
  date_suivi_suggeree: string | null
  centres: string[] | null
  accord_suivi: 'oui' | 'non' | 'pas_de_reponse' | 'pas_demande'
  nouvelles: 'mieux' | 'pas_mieux' | 'pas_clair' | 'en_attente' | null
  suivi_fait_par_sage: boolean
  orientation: 'y_est_allee' | 'pas_allee' | 'a_lire' | 'pas_de_reponse' | 'en_attente' | null
  nouvelle_seance: boolean
  bien_recu_centre: boolean | null
  reponses_centre: boolean | null
  avis_positif: string | null
}

type Ton = 'bien' | 'mal' | 'neutre' | 'attente'

const COULEUR: Record<Ton, string> = {
  bien: 'bg-green-50 text-green-700 border-green-200',
  mal: 'bg-red-50 text-red-700 border-red-200',
  neutre: 'bg-surface-soft text-text-secondary border-border',
  attente: 'bg-amber-50 text-amber-700 border-amber-200',
}

function Etat({ libelle, valeur, ton }: { libelle: string; valeur: string; ton: Ton }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <span className="font-body text-scale-sm text-text-secondary">{libelle}</span>
      <span className={`shrink-0 px-2 py-0.5 rounded-full border font-body text-scale-xs font-medium ${COULEUR[ton]}`}>{valeur}</span>
    </div>
  )
}

function dateCourte(iso: string) {
  return format(parseISO(iso), 'd MMM', { locale: fr })
}

function Carte({ l }: { l: Ligne }) {
  const personne = [l.sexe === 'Masculin' ? 'Garçon' : l.sexe === 'Féminin' ? 'Fille' : null, l.age ? `${l.age} ans` : null]
    .filter(Boolean)
    .join(', ')
  const centres = (l.centres ?? []).filter(Boolean)

  const accord: [string, Ton] =
    l.accord_suivi === 'oui' ? ["D'accord", 'bien']
    : l.accord_suivi === 'non' ? ['Ne souhaite pas', 'mal']
    : l.accord_suivi === 'pas_de_reponse' ? ['Pas de réponse', 'neutre']
    : ['Pas encore demandé', 'attente']

  const nouvelles: [string, Ton] | null =
    l.nouvelles === 'mieux' ? ['Va mieux', 'bien']
    : l.nouvelles === 'pas_mieux' ? ['Ne va pas mieux', 'mal']
    : l.nouvelles === 'pas_clair' ? ['Réponse mitigée', 'neutre']
    : l.nouvelles === 'en_attente' ? ['Pas encore répondu', 'attente']
    : l.suivi_fait_par_sage ? ['Rappel fait par une sage', 'bien']
    : l.accord_suivi === 'non' ? null
    : l.date_suivi_suggeree ? [`Prévues vers le ${dateCourte(l.date_suivi_suggeree)}`, 'attente']
    : ['À venir', 'attente']

  const orientation: [string, Ton] | null =
    l.orientation === 'y_est_allee' ? ['Y est allé·e', 'bien']
    : l.orientation === 'pas_allee' ? ["N'y est pas allé·e", 'mal']
    : l.orientation === 'a_lire' ? ['Réponse pas claire', 'neutre']
    : l.orientation === 'pas_de_reponse' ? ['Pas de réponse', 'neutre']
    : l.orientation === 'en_attente' ? ['Question posée 7 jours après', 'attente']
    : null

  return (
    <li className="rounded-lg border border-border bg-surface-base p-4">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-display font-bold text-scale-sm text-text-primary">{l.identifiant ?? '—'}</span>
        <span className="font-body text-scale-xs text-text-hint">{dateCourte(l.date_consultation)}</span>
      </div>
      <p className="font-body text-scale-sm text-text-secondary">
        {[personne, l.service, (l.motifs ?? []).join(', ')].filter(Boolean).join(' · ')}
      </p>
      {l.resume?.trim() && <p className="mt-1 font-body text-scale-sm italic text-text-primary">« {l.resume.trim()} »</p>}

      <div className="mt-3 border-t border-border pt-2">
        <p className="font-body text-scale-xs font-bold uppercase tracking-wide text-text-hint">Vous aviez recommandé</p>
        <p className="font-body text-scale-sm text-text-primary">
          {[
            l.suivi_recommande ? `un suivi${l.date_suivi_suggeree ? ` vers le ${dateCourte(l.date_suivi_suggeree)}` : ''}` : null,
            centres.length ? `d'aller à : ${centres.join(', ')}` : null,
          ].filter(Boolean).join(' · ') || 'Pas de suivi ni d\'orientation'}
        </p>
      </div>

      {(l.suivi_recommande || orientation || l.nouvelle_seance) && (
        <div className="mt-2 border-t border-border pt-1">
          {l.suivi_recommande && <Etat libelle="Accord pour le suivi" valeur={accord[0]} ton={accord[1]} />}
          {l.suivi_recommande && nouvelles && <Etat libelle="Nouvelles" valeur={nouvelles[0]} ton={nouvelles[1]} />}
          {orientation && <Etat libelle="Orientation" valeur={orientation[0]} ton={orientation[1]} />}
          {l.bien_recu_centre !== null && (
            <Etat libelle="Accueil au centre" valeur={l.bien_recu_centre ? 'Bien reçu·e' : 'Mal reçu·e'} ton={l.bien_recu_centre ? 'bien' : 'mal'} />
          )}
          {l.reponses_centre !== null && (
            <Etat libelle="Réponses à ses questions" valeur={l.reponses_centre ? 'Oui' : 'Non'} ton={l.reponses_centre ? 'bien' : 'mal'} />
          )}
          {l.nouvelle_seance && <Etat libelle="Nouvelle séance avec Amanii" valeur="Oui" ton="bien" />}
        </div>
      )}
    </li>
  )
}

function Chiffre({ valeur, libelle }: { valeur: string | number; libelle: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface-base px-3 py-3 text-center">
      <p className="font-display font-bold text-scale-lg text-brand-primary">{valeur}</p>
      <p className="font-body text-scale-xs text-text-secondary">{libelle}</p>
    </div>
  )
}

export function MonImpactPage() {
  const { data = [], isLoading } = useQuery({
    queryKey: ['sf', 'mon-impact'] as const,
    queryFn: async (): Promise<Ligne[]> => {
      const { data, error } = await supabase.rpc('get_apres_mes_consultations')
      if (error) throw error
      return (data ?? []) as Ligne[]
    },
    retry: 0,
  })

  const avis = data.filter((l) => l.avis_positif?.trim())
  const nouvelles = data.filter((l) => l.nouvelles === 'mieux' || l.nouvelles === 'pas_mieux' || l.nouvelles === 'pas_clair')
  const mieux = nouvelles.filter((l) => l.nouvelles === 'mieux').length
  const orientes = data.filter((l) => l.orientation === 'y_est_allee' || l.orientation === 'pas_allee')
  const allees = orientes.filter((l) => l.orientation === 'y_est_allee').length
  const bienRecus = data.filter((l) => l.bien_recu_centre === true).length
  const avecSuite = data.filter((l) => l.suivi_recommande || (l.centres ?? []).length > 0).slice(0, 50)

  return (
    <div className="pt-6 pb-4">
      <Link to="/sf/teleconseils" className="font-body text-scale-sm text-brand-primary">‹ Retour</Link>
      <h1 className="mt-2 font-display font-bold text-scale-lg text-text-primary">Mon impact</h1>
      <p className="mb-4 font-body text-scale-sm text-text-secondary">
        Les jeunes que vous avez accompagnés, ce qu'ils disent de vous, et ce qu'ils sont devenus.
      </p>

      {isLoading ? (
        <div className="flex flex-col gap-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-lg" />)}</div>
      ) : data.length === 0 ? (
        <EmptyState title="Votre impact apparaîtra ici" description="Dès vos premières consultations, vous verrez ici les jeunes accompagnés, leurs mots gentils et leurs nouvelles." />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Chiffre valeur={data.length} libelle={data.length > 1 ? 'jeunes accompagnés' : 'jeune accompagné'} />
            <Chiffre valeur={avis.length} libelle={avis.length > 1 ? 'mots de remerciement' : 'mot de remerciement'} />
            {nouvelles.length > 0 && <Chiffre valeur={`${mieux}/${nouvelles.length}`} libelle="vont mieux après le suivi" />}
            {orientes.length > 0 && <Chiffre valeur={`${allees}/${orientes.length}`} libelle="sont allés au centre conseillé" />}
            {bienRecus > 0 && <Chiffre valeur={bienRecus} libelle={bienRecus > 1 ? 'bien reçus au centre' : 'bien reçu au centre'} />}
          </div>

          {avis.length > 0 && (
            <section className="mt-6">
              <h2 className="mb-2 font-display font-bold text-scale-base text-text-primary">💜 Ce qu'ils disent de vous</h2>
              <ul className="flex flex-col gap-2">
                {avis.slice(0, 30).map((l) => (
                  <li key={l.rapport_id} className="rounded-lg border border-border bg-surface-base px-4 py-3">
                    <p className="font-body text-scale-sm italic text-text-primary">« {l.avis_positif!.trim()} »</p>
                    <p className="mt-1 font-body text-scale-xs text-text-hint">{dateCourte(l.date_consultation)}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {avecSuite.length > 0 && (
            <section className="mt-6">
              <h2 className="font-display font-bold text-scale-base text-text-primary">🌱 Après mes consultations</h2>
              <p className="mb-2 font-body text-scale-xs text-text-hint">Quand vous avez recommandé un suivi ou un centre : accord, nouvelles, et s'ils y sont allés.</p>
              <ul className="flex flex-col gap-3">
                {avecSuite.map((l) => <Carte key={l.rapport_id} l={l} />)}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  )
}
