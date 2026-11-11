import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'

// Tunnel de conversion (Sophietall, 2026-11-01, migration 088) : à quelle étape on perd les
// personnes, et pourquoi. Admin seule. Chiffres agrégés uniquement (ni numéro, ni contenu) ;
// une personne = un code anonyme, comptée une fois par étape.

const ETAPES = [
  { cle: 'conversation', label: 'Conversation démarrée' },
  { cle: 'besoin', label: 'Besoin compris' },
  { cle: 'proposition', label: 'Sage-femme proposée' },
  { cle: 'lien', label: 'Accepte : lien Wave envoyé' },
  { cle: 'paiement_declare', label: 'Dit avoir payé' },
  { cle: 'paiement_confirme', label: 'Paiement confirmé' },
  { cle: 'consultation', label: 'Consultation réalisée' },
] as const

type CleEtape = (typeof ETAPES)[number]['cle']

const LIBELLES_BESOIN: Record<string, string> = {
  regles: 'Règles, cycle',
  contraception: 'Contraception',
  fertilite: 'Fertilité',
  gynecologie: 'Gynéco (pertes, douleurs, grossesse…)',
  ist_sexualite: 'IST et sexualité',
  ecoute_bien_etre: 'Écoute et bien-être',
  autre: 'Autre',
}

const LIBELLES_FREIN: Record<string, string> = {
  pas_argent: "Pas d'argent / pas de Wave",
  reflechir: '« Je vais réfléchir »',
  refus: 'Refuse la sage-femme',
  prefere_ecrire: 'Veut écrire, pas d’appel',
  gratuit: '« C’est gratuit ? »',
}

// Les étapes notées par le bot n'existent qu'à partir du déploiement de la migration 088.
const DEBUT_SUIVI_BOT = '1er novembre 2026'

interface StatsTunnel {
  personnes: number
  etapes: Record<CleEtape, number>
  consultations_gratuites: number
  encaisse: number
  besoins: { categorie: string; personnes: number; proposees: number; liens: number; payees: number }[]
  freins: { frein: string; personnes: number }[]
  sources: string[]
}

type Periode = 'jour' | '7j' | '30j' | 'mois' | 'perso'

const PERIODES: { cle: Periode; label: string }[] = [
  { cle: 'jour', label: "Aujourd'hui" },
  { cle: '7j', label: '7 jours' },
  { cle: '30j', label: '30 jours' },
  { cle: 'mois', label: 'Mois en cours' },
  { cle: 'perso', label: 'Période au choix' },
]

const champClasses =
  'h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary'

// Heure d'Abidjan = UTC : les journées sont découpées en UTC.
function bornes(periode: Periode, du: string, au: string): { debut: string; fin: string } {
  const aujourdhui = new Date()
  aujourdhui.setUTCHours(0, 0, 0, 0)
  const demain = new Date(aujourdhui.getTime() + 86_400_000)
  if (periode === 'perso' && du && au) {
    return { debut: new Date(`${du}T00:00:00Z`).toISOString(), fin: new Date(new Date(`${au}T00:00:00Z`).getTime() + 86_400_000).toISOString() }
  }
  if (periode === 'mois') {
    return { debut: new Date(Date.UTC(aujourdhui.getUTCFullYear(), aujourdhui.getUTCMonth(), 1)).toISOString(), fin: demain.toISOString() }
  }
  const jours = periode === 'jour' ? 1 : periode === '7j' ? 7 : 30
  return { debut: new Date(demain.getTime() - jours * 86_400_000).toISOString(), fin: demain.toISOString() }
}

function pourcent(n: number, sur: number): string {
  return sur > 0 ? `${Math.round((n / sur) * 100)} %` : '—'
}

export function TunnelPage() {
  const [periode, setPeriode] = useState<Periode>('7j')
  const [du, setDu] = useState('')
  const [au, setAu] = useState('')
  const [source, setSource] = useState('')
  const [carteJeune, setCarteJeune] = useState<'' | 'oui' | 'non'>('')
  const [inclureTest, setInclureTest] = useState(false)
  const { debut, fin } = useMemo(() => bornes(periode, du, au), [periode, du, au])

  const { data: nomsSources } = useQuery({
    queryKey: ['sources-liens'],
    queryFn: async () => {
      const { data, error } = await supabase.from('sources_liens').select('code, nom')
      if (error) throw new Error(mapErrorToFrench(error))
      return data as { code: string; nom: string }[]
    },
  })
  const nomSource = (code: string) =>
    code === 'inconnue' ? 'Sans lien' : code === 'pub-fb' ? 'Pub Facebook' : nomsSources?.find((s) => s.code === code)?.nom ?? code

  const { data: stats, isLoading, error } = useQuery({
    queryKey: ['stats-tunnel', debut, fin, source, carteJeune, inclureTest],
    queryFn: async (): Promise<StatsTunnel> => {
      const { data, error } = await supabase.rpc('stats_tunnel', {
        p_debut: debut,
        p_fin: fin,
        p_source: source || null,
        p_carte_jeune: carteJeune === '' ? null : carteJeune === 'oui',
        p_inclure_test: inclureTest,
      })
      if (error) throw new Error(mapErrorToFrench(error))
      return data as StatsTunnel
    },
  })

  // Plus grosse perte entre deux étapes mesurées (les deux non nulles).
  const pertes = ETAPES.slice(1).map((e, i) => {
    const avant = stats?.etapes[ETAPES[i].cle] ?? 0
    const apres = stats?.etapes[e.cle] ?? 0
    return avant > 0 ? avant - apres : 0
  })
  const pirePerte = Math.max(0, ...pertes)
  const maxEtape = Math.max(1, ...ETAPES.map((e) => stats?.etapes[e.cle] ?? 0))

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display font-bold text-scale-lg text-text-primary mb-1">Tunnel de conversion</h1>
        <p className="font-body text-scale-sm text-text-secondary">
          Les personnes qui ont écrit au bot sur la période, et jusqu'où chacune est allée (même après la fin de la période).
          Chaque personne n'est comptée qu'une fois par étape. Aucun numéro ni message n'est enregistré ici.
        </p>
        <p className="font-body text-scale-xs text-text-hint mt-2">
          Les 3 premières étapes (conversation, besoin, séance proposée) et les freins sont notés depuis le {DEBUT_SUIVI_BOT}.
          Avant, seuls les liens, paiements et consultations sont connus (depuis le 22 octobre).
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select className={champClasses} value={periode} onChange={(e) => setPeriode(e.target.value as Periode)} aria-label="Période">
          {PERIODES.map((p) => <option key={p.cle} value={p.cle}>{p.label}</option>)}
        </select>
        {periode === 'perso' && (
          <>
            <input type="date" className={champClasses} value={du} onChange={(e) => setDu(e.target.value)} aria-label="Du" />
            <input type="date" className={champClasses} value={au} onChange={(e) => setAu(e.target.value)} aria-label="Au" />
          </>
        )}
        <select className={champClasses} value={source} onChange={(e) => setSource(e.target.value)} aria-label="Source">
          <option value="">Toutes les sources</option>
          {(stats?.sources ?? []).map((s) => <option key={s} value={s}>{nomSource(s)}</option>)}
        </select>
        <select className={champClasses} value={carteJeune} onChange={(e) => setCarteJeune(e.target.value as '' | 'oui' | 'non')} aria-label="Carte Jeune">
          <option value="">Carte Jeune ou non</option>
          <option value="oui">Carte Jeune seulement</option>
          <option value="non">Sans Carte Jeune</option>
        </select>
        <label className="flex items-center gap-2 font-body text-scale-xs text-text-secondary">
          <input type="checkbox" checked={inclureTest} onChange={(e) => setInclureTest(e.target.checked)} />
          Inclure mon numéro de test
        </label>
      </div>

      {error && <p className="font-body text-scale-sm text-error">{error instanceof Error ? error.message : 'Chargement impossible.'}</p>}
      {isLoading && <p className="font-body text-scale-sm text-text-hint">Chargement…</p>}

      {stats && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Chiffre label="Personnes" valeur={stats.personnes} />
            <Chiffre label="Paiements confirmés" valeur={stats.etapes.paiement_confirme} />
            <Chiffre label="Encaissé" valeur={`${Number(stats.encaisse).toLocaleString('fr-FR')} F`} />
            <Chiffre
              label="Conversion globale"
              valeur={pourcent(stats.etapes.paiement_confirme, stats.etapes.conversation || stats.personnes)}
              aide="paiements confirmés ÷ conversations"
            />
          </div>

          <div className="bg-surface-base border border-border rounded-lg shadow-level-1 p-4 flex flex-col gap-3">
            <p className="font-display font-bold text-scale-md text-text-primary">Le parcours, étape par étape</p>
            {ETAPES.map((e, i) => {
              const n = stats.etapes[e.cle]
              const avant = i > 0 ? stats.etapes[ETAPES[i - 1].cle] : 0
              const perte = i > 0 ? pertes[i - 1] : 0
              const pire = i > 0 && perte > 0 && perte === pirePerte
              return (
                <div key={e.cle} className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 font-body text-scale-sm">
                    <span className="text-text-primary">{i + 1}. {e.label}</span>
                    <span className="text-text-primary font-bold">
                      {n}
                      {i > 0 && avant > 0 && (
                        <span className="font-normal text-text-secondary"> · {pourcent(n, avant)} de l'étape d'avant</span>
                      )}
                    </span>
                  </div>
                  <div className="h-3 rounded bg-surface-soft overflow-hidden">
                    <div className={`h-full rounded ${pire ? 'bg-error' : 'bg-brand-primary'}`} style={{ width: `${(n / maxEtape) * 100}%` }} />
                  </div>
                  {i > 0 && perte > 0 && (
                    <span className={`font-body text-scale-xs ${pire ? 'text-error font-bold' : 'text-text-hint'}`}>
                      {perte} personne{perte > 1 ? 's' : ''} perdue{perte > 1 ? 's' : ''} ici{pire ? ' — la plus grosse perte' : ''}
                    </span>
                  )}
                </div>
              )
            })}
            {stats.consultations_gratuites > 0 && (
              <p className="font-body text-scale-xs text-text-hint">
                + {stats.consultations_gratuites} consultation{stats.consultations_gratuites > 1 ? 's' : ''} sans paiement (urgence, grossesse non désirée, saisie à la main), non comptée{stats.consultations_gratuites > 1 ? 's' : ''} ci-dessus.
              </p>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="bg-surface-base border border-border rounded-lg shadow-level-1 p-4 flex flex-col gap-3">
              <p className="font-display font-bold text-scale-md text-text-primary">Pourquoi elles et ils écrivent</p>
              {stats.besoins.length === 0 ? (
                <p className="font-body text-scale-sm text-text-hint">Rien encore sur cette période.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full font-body text-scale-sm">
                    <thead>
                      <tr className="text-left text-text-secondary">
                        <th className="py-1 font-medium">Besoin</th>
                        <th className="py-1 font-medium text-right">Personnes</th>
                        <th className="py-1 font-medium text-right">Proposé</th>
                        <th className="py-1 font-medium text-right">Lien</th>
                        <th className="py-1 font-medium text-right">Payé</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.besoins.map((b) => (
                        <tr key={b.categorie} className="border-t border-border text-text-primary">
                          <td className="py-2 pr-2">{LIBELLES_BESOIN[b.categorie] ?? b.categorie}</td>
                          <td className="py-2 text-right">{b.personnes}</td>
                          <td className="py-2 text-right">{b.proposees}</td>
                          <td className="py-2 text-right">{b.liens}</td>
                          <td className="py-2 text-right">{b.payees}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="bg-surface-base border border-border rounded-lg shadow-level-1 p-4 flex flex-col gap-3">
              <p className="font-display font-bold text-scale-md text-text-primary">Ce qui les freine</p>
              {stats.freins.length === 0 ? (
                <p className="font-body text-scale-sm text-text-hint">Aucun frein noté sur cette période.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {stats.freins.map((f) => (
                    <li key={f.frein} className="flex justify-between gap-2 font-body text-scale-sm text-text-primary border-t border-border pt-2 first:border-0 first:pt-0">
                      <span>{LIBELLES_FREIN[f.frein] ?? f.frein}</span>
                      <span className="font-bold">{f.personnes}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

function Chiffre({ label, valeur, aide }: { label: string; valeur: number | string; aide?: string }) {
  return (
    <div className="bg-surface-base border border-border rounded-lg shadow-level-1 p-3">
      <p className="font-body text-scale-xs text-text-secondary">{label}</p>
      <p className="font-display font-bold text-scale-lg text-text-primary">{valeur}</p>
      {aide && <p className="font-body text-scale-xs text-text-hint">{aide}</p>}
    </div>
  )
}
