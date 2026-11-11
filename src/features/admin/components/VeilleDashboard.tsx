import { useMemo, useState } from 'react'
import { format, parseISO, addDays, differenceInCalendarDays, endOfMonth } from 'date-fns'
import { fr } from 'date-fns/locale'
import { Button } from '@/components/ui'
import {
  useStatsVeille, useBudgetsVeille, useModifierBudgetIa, type StatsVeille, type BudgetsVeille,
} from '@/features/admin/hooks/useVeilleFacebook'

// Onglet Dashboard de la veille Facebook (Sophietall, 2026-09-24), réservé à l'admin.
// Une question : "vais-je dépasser mon budget ce mois-ci, et est-ce que ça rapporte ?".
// D'où, dans l'ordre : les deux jauges de budget avec leur date d'épuisement projetée,
// le coût par commentaire posté, le coût jour par jour, puis le rendement par groupe.

type Periode = 'jour' | '7j' | '30j' | 'mois'

const PERIODES: { cle: Periode; label: string }[] = [
  { cle: 'jour', label: "Aujourd'hui" },
  { cle: '7j', label: '7 jours' },
  { cle: '30j', label: '30 jours' },
  { cle: 'mois', label: 'Mois en cours' },
]

// Couleurs validées (outil de contrôle daltonisme) : magenta de la marque pour l'IA,
// ocre pour Apify. Contraste de l'ocre < 3:1 → toujours accompagnées d'une légende et
// du tableau "Détail par jour".
const COULEUR_IA = '#ab1d79'
const COULEUR_APIFY = '#d98a3a'

// Abidjan = UTC+0 : les jours UTC sont les jours locaux, comme côté base.
function debutPeriode(periode: Periode): string {
  const d = new Date()
  d.setUTCHours(0, 0, 0, 0)
  if (periode === '7j') d.setUTCDate(d.getUTCDate() - 6)
  if (periode === '30j') d.setUTCDate(d.getUTCDate() - 29)
  if (periode === 'mois') d.setUTCDate(1)
  return d.toISOString()
}

function dollars(n: number): string {
  return `${n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`
}

function jourCourt(iso: string): string {
  return format(parseISO(iso), 'd MMM', { locale: fr })
}

export function VeilleDashboard() {
  const [periode, setPeriode] = useState<Periode>('7j')
  const debut = useMemo(() => debutPeriode(periode), [periode])
  const { data: stats, isLoading } = useStatsVeille(debut)
  const { data: budgets } = useBudgetsVeille()

  return (
    <div className="flex flex-col gap-6">
      {budgets && stats && <Bandeaux budgets={budgets} stats={stats} />}

      <div className="grid gap-4 md:grid-cols-2">
        <JaugeApify budgets={budgets} rythme={stats?.apify24h ?? 0} />
        <JaugeIa budget={budgets?.budgetIaMensuel ?? 30} depense={stats?.iaMois ?? 0} rythme={stats?.ia24h ?? 0} />
      </div>

      <div className="flex gap-2 overflow-x-auto -mx-4 px-4 pb-1 sm:mx-0 sm:px-0 sm:pb-0 sm:flex-wrap sm:overflow-visible" role="tablist" aria-label="Période">
        {PERIODES.map(({ cle, label }) => (
          <button
            key={cle}
            role="tab"
            aria-selected={periode === cle}
            onClick={() => setPeriode(cle)}
            className={`shrink-0 h-11 sm:h-8 px-4 sm:px-3 rounded-full font-body text-scale-base sm:text-scale-sm whitespace-nowrap transition-colors ${
              periode === cle
                ? 'bg-brand-primary text-white'
                : 'bg-surface-base border border-border text-text-secondary hover:text-text-primary'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {isLoading || !stats ? (
        <p className="font-body text-scale-sm text-text-secondary">Chargement…</p>
      ) : (
        <>
          <Tuiles stats={stats} />
          <CoutParJour parJour={stats.parJour} />
          <ParGroupe groupes={stats.parGroupe} />
        </>
      )}

      <p className="font-body text-scale-sm sm:text-scale-xs text-text-hint">
        Le coût IA est calculé par Amanii à partir de chaque analyse (approximation). Le solde réel de ton compte
        Anthropic se vérifie sur console.anthropic.com → Billing. Le coût Apify vient directement de ton compte Apify.
      </p>
    </div>
  )
}

function Bandeaux({ budgets, stats }: { budgets: BudgetsVeille; stats: StatsVeille }) {
  const messages: { niveau: 'alerte' | 'epuise'; texte: string }[] = []
  if (budgets.apify) {
    const part = budgets.apify.usage / budgets.apify.limite
    if (part >= 1) messages.push({ niveau: 'epuise', texte: 'Crédit Apify épuisé : la collecte des posts est en pause jusqu\'au prochain cycle, ou jusqu\'à ce que tu augmentes ta limite sur Apify.' })
    else if (part >= 0.8) messages.push({ niveau: 'alerte', texte: `Crédit Apify utilisé à ${Math.round(part * 100)} %.` })
  }
  const partIa = stats.iaMois / budgets.budgetIaMensuel
  if (partIa >= 1) messages.push({ niveau: 'epuise', texte: "Budget IA du mois atteint : l'analyse des nouveaux posts est en pause. Augmente le budget ci-dessous pour la relancer." })
  else if (partIa >= 0.8) messages.push({ niveau: 'alerte', texte: `Budget IA du mois utilisé à ${Math.round(partIa * 100)} %.` })

  if (messages.length === 0) return null
  return (
    <div className="flex flex-col gap-2">
      {messages.map((m) => (
        <p
          key={m.texte}
          role="alert"
          className={`p-3 rounded-lg font-body text-scale-sm font-medium ${
            m.niveau === 'epuise' ? 'bg-error-light text-error' : 'bg-warning-light text-warning'
          }`}
        >
          {m.niveau === 'epuise' ? '⛔ ' : '⚠️ '}{m.texte}
        </p>
      ))}
    </div>
  )
}

// Projection : au rythme des dernières 24 h, quand le budget sera-t-il épuisé, et est-ce
// avant la fin de la période de facturation ?
function projection(depense: number, limite: number, rythmeJour: number, fin: Date): string {
  if (depense >= limite) return 'Épuisé.'
  if (rythmeJour <= 0) return 'Aucune dépense ces dernières 24 h.'
  const jours = (limite - depense) / rythmeJour
  const epuisement = addDays(new Date(), jours)
  const rythme = `Au rythme des dernières 24 h (${dollars(rythmeJour)} par jour)`
  if (epuisement >= fin) return `${rythme}, ça tient jusqu'au ${format(fin, 'd MMMM', { locale: fr })}.`
  return `${rythme}, épuisé vers le ${format(epuisement, 'd MMMM', { locale: fr })}, soit ${differenceInCalendarDays(fin, epuisement)} jour(s) avant la fin de la période.`
}

function Jauge({ titre, sousTitre, depense, limite, texteProjection, enfant }: {
  titre: string
  sousTitre: string
  depense: number
  limite: number
  texteProjection: string
  enfant?: React.ReactNode
}) {
  const part = limite > 0 ? depense / limite : 0
  const etat = part >= 1 ? { couleur: 'bg-error', label: '⛔ Épuisé' }
    : part >= 0.8 ? { couleur: 'bg-warning', label: '⚠️ Bientôt épuisé' }
    : { couleur: 'bg-success', label: '✓ OK' }
  return (
    <div className="bg-surface-base border border-border rounded-lg shadow-level-1 p-4 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-display font-bold text-scale-md text-text-primary">{titre}</p>
          <p className="font-body text-scale-xs text-text-hint">{sousTitre}</p>
        </div>
        <span className="font-body text-scale-xs font-bold text-text-secondary">{etat.label}</span>
      </div>
      <p className="font-body text-scale-sm text-text-primary">
        <span className="font-display font-bold text-scale-lg">{dollars(depense)}</span> sur {dollars(limite)}
      </p>
      <div
        className="h-3 rounded-full bg-surface-soft overflow-hidden"
        role="progressbar"
        aria-valuenow={Math.round(part * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${titre} : ${Math.round(part * 100)} % utilisé`}
      >
        <div className={`h-full rounded-full ${etat.couleur}`} style={{ width: `${Math.min(part, 1) * 100}%` }} />
      </div>
      <p className="font-body text-scale-sm sm:text-scale-xs text-text-secondary">{texteProjection}</p>
      {enfant}
    </div>
  )
}

function JaugeApify({ budgets, rythme }: { budgets: BudgetsVeille | undefined; rythme: number }) {
  if (!budgets?.apify) {
    return (
      <div className="bg-surface-base border border-border rounded-lg p-4 font-body text-scale-sm text-text-secondary">
        Crédit Apify : pas encore de relevé (il se met à jour toutes les 5 minutes).
      </div>
    )
  }
  const { usage, limite, debutCycle, finCycle } = budgets.apify
  return (
    <Jauge
      titre="Apify : collecte des posts"
      sousTitre={`Cycle du ${jourCourt(debutCycle)} au ${jourCourt(finCycle)}`}
      depense={usage}
      limite={limite}
      texteProjection={projection(usage, limite, rythme, parseISO(finCycle))}
    />
  )
}

function JaugeIa({ budget, depense, rythme }: { budget: number; depense: number; rythme: number }) {
  const modifier = useModifierBudgetIa()
  const [edition, setEdition] = useState(false)
  const [valeur, setValeur] = useState(String(budget))
  const maintenant = new Date()

  return (
    <Jauge
      titre="IA : tri et réponses"
      sousTitre={`Mois de ${format(maintenant, 'MMMM', { locale: fr })} · budget fixé par toi`}
      depense={depense}
      limite={budget}
      texteProjection={projection(depense, budget, rythme, endOfMonth(maintenant))}
      enfant={
        edition ? (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              const n = parseFloat(valeur.replace(',', '.'))
              if (n > 0) modifier.mutate(n, { onSuccess: () => setEdition(false) })
            }}
          >
            <input
              type="number"
              min="1"
              step="1"
              className="h-11 sm:h-8 w-24 px-2 rounded-lg border border-border bg-surface-base font-body text-base sm:text-scale-sm"
              value={valeur}
              onChange={(e) => setValeur(e.target.value)}
              aria-label="Budget IA mensuel en dollars"
            />
            <span className="font-body text-scale-sm text-text-secondary">$ / mois</span>
            <Button type="submit" size="sm" className="h-11 sm:h-9" loading={modifier.isPending}>Enregistrer</Button>
          </form>
        ) : (
          <button onClick={() => { setValeur(String(budget)); setEdition(true) }} className="self-start inline-flex items-center min-h-11 sm:min-h-0 font-body text-scale-base sm:text-scale-xs text-brand-primary underline">
            Modifier le budget
          </button>
        )
      }
    />
  )
}

function Tuile({ label, valeur, detail }: { label: string; valeur: string; detail?: string }) {
  return (
    <div className="bg-surface-base border border-border rounded-lg p-4 flex flex-col gap-1">
      <p className="font-body text-scale-xs text-text-secondary">{label}</p>
      <p className="font-display font-bold text-scale-lg text-text-primary">{valeur}</p>
      {detail && <p className="font-body text-scale-xs text-text-hint">{detail}</p>}
    </div>
  )
}

function Tuiles({ stats }: { stats: StatsVeille }) {
  const total = stats.parJour.reduce((t, j) => t + Number(j.apify) + Number(j.ia), 0)
  const { releves, utiles, commentes } = stats.entonnoir
  return (
    <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
      <Tuile label="Dépensé" valeur={dollars(total)} detail="Apify + IA" />
      <Tuile label="Posts relus" valeur={String(releves)} />
      <Tuile label="Posts utiles" valeur={String(utiles)} detail={releves ? `${Math.round((utiles / releves) * 100)} % des posts relus` : undefined} />
      <Tuile label="Commentés" valeur={String(commentes)} detail={utiles ? `${Math.round((commentes / utiles) * 100)} % des posts utiles` : undefined} />
      <Tuile
        label="Coût par commentaire"
        valeur={commentes ? dollars(total / commentes) : '—'}
        detail="Ce que coûte chaque commentaire posté"
      />
    </div>
  )
}

function CoutParJour({ parJour }: { parJour: StatsVeille['parJour'] }) {
  const [detail, setDetail] = useState(false)
  const max = Math.max(...parJour.map((j) => Number(j.apify) + Number(j.ia)), 0.01)
  const HAUTEUR = 140

  return (
    <div className="bg-surface-base border border-border rounded-lg shadow-level-1 p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-display font-bold text-scale-md text-text-primary">Coût par jour</p>
        <div className="flex items-center gap-4 font-body text-scale-xs text-text-secondary">
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm" style={{ background: COULEUR_APIFY }} />Apify</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm" style={{ background: COULEUR_IA }} />IA</span>
        </div>
      </div>

      <div className="flex gap-2">
        <div className="flex flex-col justify-between font-body text-scale-xs text-text-hint" style={{ height: HAUTEUR }}>
          <span>{dollars(max)}</span>
          <span>0</span>
        </div>
        <div className="flex-1 flex items-end gap-0.5 border-b border-border" style={{ height: HAUTEUR }}>
          {parJour.map((j) => {
            const apify = Number(j.apify)
            const ia = Number(j.ia)
            return (
              <div
                key={j.jour}
                className="flex-1 h-full flex flex-col justify-end gap-0.5 group cursor-default"
                title={`${jourCourt(j.jour)} · Apify ${dollars(apify)} · IA ${dollars(ia)} · total ${dollars(apify + ia)}`}
              >
                {ia > 0 && <div className="rounded-t-sm" style={{ height: (ia / max) * HAUTEUR, background: COULEUR_IA }} />}
                {apify > 0 && (
                  <div className={ia > 0 ? '' : 'rounded-t-sm'} style={{ height: (apify / max) * HAUTEUR, background: COULEUR_APIFY }} />
                )}
              </div>
            )
          })}
        </div>
      </div>
      <div className="flex justify-between pl-10 font-body text-scale-xs text-text-hint">
        <span>{jourCourt(parJour[0]?.jour ?? new Date().toISOString())}</span>
        {parJour.length > 1 && <span>{jourCourt(parJour[parJour.length - 1].jour)}</span>}
      </div>

      <button onClick={() => setDetail((d) => !d)} className="self-start inline-flex items-center min-h-11 sm:min-h-0 font-body text-scale-base sm:text-scale-xs text-brand-primary underline">
        {detail ? 'Masquer le détail par jour' : 'Voir le détail par jour'}
      </button>
      {detail && (
        <div className="overflow-x-auto">
        <table className="w-full font-body text-scale-base sm:text-scale-sm">
          <thead>
            <tr className="text-left text-text-secondary">
              <th className="py-1 font-medium">Jour</th>
              <th className="py-1 font-medium text-right">Apify</th>
              <th className="py-1 font-medium text-right">IA</th>
              <th className="py-1 font-medium text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {[...parJour].reverse().map((j) => (
              <tr key={j.jour} className="border-t border-border text-text-primary">
                <td className="py-1">{jourCourt(j.jour)}</td>
                <td className="py-1 text-right">{dollars(Number(j.apify))}</td>
                <td className="py-1 text-right">{dollars(Number(j.ia))}</td>
                <td className="py-1 text-right font-medium">{dollars(Number(j.apify) + Number(j.ia))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </div>
  )
}

function ParGroupe({ groupes }: { groupes: StatsVeille['parGroupe'] }) {
  if (groupes.length === 0) return null
  return (
    <div className="bg-surface-base border border-border rounded-lg shadow-level-1 p-4 flex flex-col gap-3">
      <div>
        <p className="font-display font-bold text-scale-md text-text-primary">Rendement par groupe</p>
        <p className="font-body text-scale-sm sm:text-scale-xs text-text-hint">Chaque post relu coûte la même chose : un groupe avec peu de posts utiles coûte cher pour rien.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full font-body text-scale-base sm:text-scale-sm">
          <thead>
            <tr className="text-left text-text-secondary">
              <th className="py-1 font-medium">Groupe</th>
              <th className="py-1 font-medium text-right">Relus</th>
              <th className="py-1 font-medium text-right">Utiles</th>
              <th className="py-1 font-medium text-right">Commentés</th>
            </tr>
          </thead>
          <tbody>
            {groupes.map((g) => {
              const partUtile = g.releves ? g.utiles / g.releves : 0
              return (
                <tr key={g.nom} className="border-t border-border text-text-primary">
                  <td className="py-2 pr-2 break-words">
                    {g.nom}
                    {g.releves >= 20 && partUtile < 0.2 && (
                      <span className="ml-2 font-body text-scale-sm sm:text-scale-xs text-warning font-bold">⚠️ peu utile</span>
                    )}
                  </td>
                  <td className="py-2 text-right">{g.releves}</td>
                  <td className="py-2 text-right">{g.utiles} ({Math.round(partUtile * 100)} %)</td>
                  <td className="py-2 text-right">{g.commentes}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
