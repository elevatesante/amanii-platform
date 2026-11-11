import { useState, useMemo } from 'react'
import { Modal } from '@/components/ui'
import {
  usePucesDotations,
  useEnregistrerDotations,
  useSupprimerDotation,
  useEnregistrerNumeroPuce,
  FORFAIT_DEFAUT,
  SEUIL_ORANGE,
  SEUIL_ROUGE,
  type PuceSf,
  type EtatPuce,
  type Dotation,
} from '@/features/coordination/hooks/usePucesDotations'
import { formatDate, fcfa } from '@/features/admin/lib/periodePaiements'
import { exportToCsv, exportToExcel } from '@/lib/exportTable'

const INPUT_CLS =
  'w-full h-11 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary'

const ETATS: Record<EtatPuce, { label: string; cls: string }> = {
  expiree: { label: 'Forfait expiré', cls: 'bg-red-100 text-red-700' },
  rouge:   { label: 'Presque vide',   cls: 'bg-red-100 text-red-700' },
  orange:  { label: 'Bientôt vide',   cls: 'bg-amber-100 text-amber-800' },
  aucune:  { label: 'Pas de recharge', cls: 'bg-surface-soft text-text-secondary' },
  ok:      { label: 'OK',             cls: 'bg-green-100 text-green-800' },
}

function BadgeEtat({ etat }: { etat: EtatPuce }) {
  const e = ETATS[etat]
  return (
    <span className={`inline-flex px-2 py-0.5 rounded-full font-body font-medium text-scale-xs whitespace-nowrap ${e.cls}`}>
      {e.label}
    </span>
  )
}

function KpiTile({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="bg-surface-base border border-border rounded-lg shadow-level-1 p-5">
      <p className="font-display font-bold text-scale-2xl" style={{ color: accent ?? 'var(--color-brand-primary)' }}>
        {value}
      </p>
      <p className="font-body text-scale-sm text-text-secondary mt-1">{label}</p>
    </div>
  )
}

function formatNumero(n: string | null): string {
  if (!n) return ''
  const d = n.replace(/\D/g, '')
  return d.length === 10 ? d.replace(/(\d{2})(?=\d)/g, '$1 ') : n
}

// ─── Formulaire de recharge (une SF ou plusieurs) ──────────────────────────────

interface FormRecharge {
  date: string
  forfait: string
  montant: string
  minutes: string
  sms: string
  dataMo: string
  validite: string
  notes: string
}

function formDefaut(): FormRecharge {
  return {
    date: new Date().toISOString().slice(0, 10),
    forfait: FORFAIT_DEFAUT.forfait,
    montant: String(FORFAIT_DEFAUT.montant),
    minutes: String(FORFAIT_DEFAUT.minutes),
    sms: String(FORFAIT_DEFAUT.sms),
    dataMo: String(FORFAIT_DEFAUT.dataMo),
    validite: String(FORFAIT_DEFAUT.validiteJours),
    notes: '',
  }
}

function entier(v: string): number | null {
  const n = parseInt(v, 10)
  return isNaN(n) || n < 0 ? null : n
}

function formValide(f: FormRecharge): boolean {
  return !!f.date && f.forfait.trim() !== ''
    && entier(f.montant) !== null && entier(f.minutes) !== null && entier(f.sms) !== null
    && entier(f.dataMo) !== null && (entier(f.validite) ?? 0) > 0
}

function ChampsRecharge({ form, setForm }: { form: FormRecharge; setForm: (f: FormRecharge) => void }) {
  const champ = (cle: keyof FormRecharge, label: string, type: 'number' | 'text' | 'date' = 'number') => (
    <div>
      <label className="block font-body text-scale-sm text-text-primary mb-1">{label}</label>
      <input
        type={type}
        inputMode={type === 'number' ? 'numeric' : undefined}
        min={type === 'number' ? 0 : undefined}
        value={form[cle]}
        onChange={e => setForm({ ...form, [cle]: e.target.value })}
        className={INPUT_CLS}
      />
    </div>
  )
  const estMardi = form.date ? new Date(`${form.date}T00:00:00Z`).getUTCDay() === 2 : false
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        {champ('date', 'Date de la recharge', 'date')}
        {champ('montant', 'Montant (F)')}
      </div>
      {champ('forfait', 'Forfait', 'text')}
      <div className="grid grid-cols-3 gap-3">
        {champ('minutes', 'Minutes reçues')}
        {champ('sms', 'SMS')}
        {champ('dataMo', 'Internet (Mo)')}
      </div>
      {estMardi && (
        <p className="font-body text-scale-xs text-text-secondary bg-surface-lavender/50 rounded-md px-3 py-2">
          C'est un mardi : si MTN a doublé les minutes, mets le nombre réellement reçu (ex. 500), visible par SMS ou avec *105#.
        </p>
      )}
      {champ('validite', 'Validité (jours)')}
      <div>
        <label className="block font-body text-scale-sm text-text-primary mb-1">Note (facultatif)</label>
        <input
          type="text"
          value={form.notes}
          onChange={e => setForm({ ...form, notes: e.target.value })}
          placeholder="ex. référence de la transaction"
          className={INPUT_CLS}
        />
      </div>
    </div>
  )
}

// ─── Page ──────────────────────────────────────────────────────────────────────

export function PucesDotationsPage() {
  const { data: puces = [], isLoading, isError, refetch } = usePucesDotations()
  const { mutate: enregistrer, isPending } = useEnregistrerDotations()
  const { mutate: supprimer, isPending: suppressionEnCours } = useSupprimerDotation()
  const { mutate: enregistrerNumero, isPending: numeroEnCours } = useEnregistrerNumeroPuce()

  // Recharge : cibles = 1 SF (bouton de ligne) ou plusieurs (recharge du mois)
  const [rechargeOuverte, setRechargeOuverte] = useState(false)
  const [cibles, setCibles] = useState<Set<string>>(new Set())
  const [groupee, setGroupee] = useState(false)
  const [form, setForm] = useState<FormRecharge>(formDefaut)

  const [numeroCible, setNumeroCible] = useState<PuceSf | null>(null)
  const [numeroSaisi, setNumeroSaisi] = useState('')

  const [historiqueCible, setHistoriqueCible] = useState<PuceSf | null>(null)
  const [aSupprimer, setASupprimer] = useState<Dotation | null>(null)

  const moisCourant = new Date().toISOString().slice(0, 7)
  const kpis = useMemo(() => {
    const alerte = puces.filter(p => p.etat === 'rouge' || p.etat === 'expiree').length
    const bientot = puces.filter(p => p.etat === 'orange').length
    const aRecharger = puces.filter(p => !p.historique.some(d => d.dateDotation.startsWith(moisCourant))).length
    const coutMois = puces.reduce(
      (s, p) => s + p.historique.filter(d => d.dateDotation.startsWith(moisCourant)).reduce((t, d) => t + d.montant, 0),
      0,
    )
    return { alerte, bientot, aRecharger, coutMois }
  }, [puces, moisCourant])

  const alertes = puces.filter(p => p.etat === 'rouge' || p.etat === 'orange' || p.etat === 'expiree')

  function ouvrirRecharge(p: PuceSf | null) {
    setForm(formDefaut())
    if (p) {
      setGroupee(false)
      setCibles(new Set([p.sfId]))
    } else {
      setGroupee(true)
      // Par défaut : toutes les SF pas encore rechargées ce mois-ci
      setCibles(new Set(puces.filter(x => !x.historique.some(d => d.dateDotation.startsWith(moisCourant))).map(x => x.sfId)))
    }
    setRechargeOuverte(true)
  }

  function confirmerRecharge() {
    if (!formValide(form) || cibles.size === 0) return
    enregistrer(
      [...cibles].map(sfId => ({
        sfId,
        dateDotation: form.date,
        forfait: form.forfait.trim(),
        montant: entier(form.montant)!,
        minutes: entier(form.minutes)!,
        sms: entier(form.sms)!,
        dataMo: entier(form.dataMo)!,
        validiteJours: entier(form.validite)!,
        notes: form.notes,
      })),
      { onSuccess: () => setRechargeOuverte(false) },
    )
  }

  function basculerCible(sfId: string) {
    const s = new Set(cibles)
    if (s.has(sfId)) s.delete(sfId)
    else s.add(sfId)
    setCibles(s)
  }

  function ouvrirNumero(p: PuceSf) {
    setNumeroCible(p)
    setNumeroSaisi(formatNumero(p.numero))
  }

  const numeroPropre = numeroSaisi.replace(/\s+/g, '')
  const numeroValide = numeroPropre === '' || /^\+?\d{8,15}$/.test(numeroPropre)

  function handleExport(type: 'csv' | 'excel') {
    const headers = ['Sage-femme', 'N° puce', 'Dernière recharge', 'Forfait', 'Montant (F)', 'Minutes reçues',
      'Minutes déclarées', 'Appels', 'Minutes restantes (estim.)', 'Expire le', 'État']
    const rows = puces.map(p => [
      `${p.sfPrenom} ${p.sfNom}`.trim(),
      formatNumero(p.numero),
      p.derniere ? formatDate(p.derniere.dateDotation) : '',
      p.derniere?.forfait ?? '',
      p.derniere?.montant ?? '',
      p.derniere?.minutes ?? '',
      p.derniere ? p.minutesDeclarees : '',
      p.derniere ? p.nbAppels : '',
      p.minutesRestantes ?? '',
      p.dateExpiration ? formatDate(p.dateExpiration) : '',
      ETATS[p.etat].label,
    ])
    const base = `amanii-puces-sf-${new Date().toISOString().slice(0, 10)}`
    if (type === 'csv') exportToCsv(headers, rows, base)
    else exportToExcel(headers, rows, base, 'Puces SF')
  }

  const ciblesNoms = puces.filter(p => cibles.has(p.sfId))

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="font-display font-bold text-scale-xl text-text-primary">Puces & dotations</h1>
          <p className="font-body text-scale-sm text-text-secondary mt-1">
            Recharge mensuelle des puces MTN des sages-femmes, et minutes qui leur restent d'après les durées d'appel déclarées.
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={() => handleExport('csv')}
            disabled={puces.length === 0}
            className="px-4 h-9 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary hover:bg-surface-lavender disabled:opacity-50 transition-colors"
          >
            Exporter CSV
          </button>
          <button
            onClick={() => handleExport('excel')}
            disabled={puces.length === 0}
            className="px-4 h-9 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary hover:bg-surface-lavender disabled:opacity-50 transition-colors"
          >
            Exporter Excel
          </button>
          <button
            onClick={() => ouvrirRecharge(null)}
            disabled={puces.length === 0}
            className="px-4 h-9 rounded-lg bg-brand-primary text-white font-body font-medium text-scale-sm hover:opacity-90 disabled:opacity-50 transition-opacity"
          >
            Recharge du mois
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiTile label={`Presque vides (≤ ${SEUIL_ROUGE} min) ou expirées`} value={String(kpis.alerte)} accent={kpis.alerte > 0 ? '#dc2626' : undefined} />
        <KpiTile label={`Bientôt vides (≤ ${SEUIL_ORANGE} min)`} value={String(kpis.bientot)} accent={kpis.bientot > 0 ? '#e8930a' : undefined} />
        <KpiTile label="Pas encore rechargées ce mois" value={String(kpis.aRecharger)} />
        <KpiTile label="Dépensé en recharges ce mois" value={fcfa(kpis.coutMois)} />
      </div>

      {alertes.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 font-body text-scale-sm text-amber-900">
          <p className="font-medium mb-1">À surveiller :</p>
          <ul className="list-disc pl-5 space-y-0.5">
            {alertes.map(p => (
              <li key={p.sfId}>
                {p.sfPrenom} {p.sfNom} —{' '}
                {p.etat === 'expiree'
                  ? `forfait expiré depuis le ${formatDate(p.dateExpiration!)}`
                  : `environ ${p.minutesRestantes} min restantes`}
              </li>
            ))}
          </ul>
        </div>
      )}

      {isLoading ? (
        <p className="font-body text-scale-sm text-text-secondary">Chargement…</p>
      ) : isError ? (
        <div className="font-body text-scale-sm text-error">
          Impossible de charger les puces.{' '}
          <button onClick={() => refetch()} className="underline">Réessayer</button>
        </div>
      ) : (
        <div className="bg-surface-base border border-border rounded-lg shadow-level-1 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full font-body text-scale-sm">
              <thead>
                <tr className="border-b border-border bg-surface-soft">
                  <th className="text-left px-4 py-3 font-display font-bold text-text-primary">Sage-femme</th>
                  <th className="text-left px-4 py-3 font-display font-bold text-text-primary">N° puce</th>
                  <th className="text-left px-4 py-3 font-display font-bold text-text-primary">Dernière recharge</th>
                  <th className="text-right px-4 py-3 font-display font-bold text-text-primary">Reçues</th>
                  <th className="text-right px-4 py-3 font-display font-bold text-text-primary">Déclarées</th>
                  <th className="text-right px-4 py-3 font-display font-bold text-text-primary bg-amber-50">Restantes</th>
                  <th className="text-left px-4 py-3 font-display font-bold text-text-primary">État</th>
                  <th className="text-right px-4 py-3 font-display font-bold text-text-primary">Action</th>
                </tr>
              </thead>
              <tbody>
                {puces.map(p => (
                  <tr key={p.sfId} className="border-b border-border last:border-0 hover:bg-surface-lavender/20">
                    <td className="px-4 py-3 whitespace-nowrap font-medium text-text-primary">
                      {p.sfPrenom} {p.sfNom}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <button
                        onClick={() => ouvrirNumero(p)}
                        className={`tabular-nums hover:text-brand-primary transition-colors ${p.numero ? 'text-text-primary' : 'text-brand-primary underline'}`}
                        title="Modifier le numéro"
                      >
                        {p.numero ? formatNumero(p.numero) : 'Ajouter'}
                      </button>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-text-secondary">
                      {p.derniere ? (
                        <>
                          <span className="text-text-primary tabular-nums">{formatDate(p.derniere.dateDotation)}</span>
                          <br />
                          <span className="text-scale-xs text-text-hint">expire le {formatDate(p.dateExpiration!)}</span>
                        </>
                      ) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right text-text-secondary tabular-nums">{p.derniere ? `${p.derniere.minutes} min` : '—'}</td>
                    <td className="px-4 py-3 text-right text-text-secondary tabular-nums whitespace-nowrap">
                      {p.derniere ? (
                        <>
                          {p.minutesDeclarees} min
                          <br />
                          <span className="text-scale-xs text-text-hint">{p.nbAppels} appel{p.nbAppels > 1 ? 's' : ''}</span>
                        </>
                      ) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right bg-amber-50/60 whitespace-nowrap">
                      {p.minutesRestantes !== null ? (
                        <>
                          <span className="font-display font-bold text-scale-base tabular-nums text-text-primary">≈ {p.minutesRestantes} min</span>
                          {p.joursAvantEpuisement !== null && p.etat !== 'expiree' && p.minutesRestantes > 0 && (
                            <>
                              <br />
                              <span className="text-scale-xs text-text-hint">vide dans ~{p.joursAvantEpuisement} j</span>
                            </>
                          )}
                        </>
                      ) : '—'}
                    </td>
                    <td className="px-4 py-3"><BadgeEtat etat={p.etat} /></td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="flex justify-end gap-2">
                        {p.historique.length > 0 && (
                          <button
                            onClick={() => setHistoriqueCible(p)}
                            className="px-3 h-8 rounded-lg border border-border bg-surface-base font-body text-scale-xs text-text-primary hover:bg-surface-lavender transition-colors"
                          >
                            Historique
                          </button>
                        )}
                        <button
                          onClick={() => ouvrirRecharge(p)}
                          className="px-4 h-8 rounded-lg bg-brand-primary text-white font-body font-medium text-scale-xs hover:opacity-90 transition-opacity"
                        >
                          Recharger
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <p className="font-body text-scale-xs text-text-hint">
        Les minutes restantes sont une <strong>estimation</strong> : minutes reçues à la dernière recharge, moins les durées d'appel
        déclarées par la sage-femme dans ses rapports depuis cette date. Les appels sans réponse et les appels non déclarés ne sont pas
        comptés : le solde réel peut être plus bas (vérifiable sur la puce avec *105#).
      </p>

      {/* ── Modale recharge ─────────────────────────────────────────────── */}
      <Modal
        isOpen={rechargeOuverte}
        onClose={() => setRechargeOuverte(false)}
        title={groupee ? 'Recharge du mois' : `Recharger — ${ciblesNoms[0]?.sfPrenom ?? ''} ${ciblesNoms[0]?.sfNom ?? ''}`}
        confirmLabel={isPending ? 'Enregistrement…' : groupee ? `Enregistrer ${cibles.size} recharge${cibles.size > 1 ? 's' : ''}` : 'Enregistrer la recharge'}
        cancelLabel="Annuler"
        onConfirm={confirmerRecharge}
        loading={isPending}
        confirmDisabled={!formValide(form) || cibles.size === 0}
        className="max-w-lg max-h-[90vh] overflow-y-auto"
      >
        <div className="flex flex-col gap-4">
          {!groupee && ciblesNoms[0] && (
            <p className="font-body text-scale-sm text-text-secondary">
              Puce : <span className="text-text-primary tabular-nums">{ciblesNoms[0].numero ? formatNumero(ciblesNoms[0].numero) : 'numéro non renseigné'}</span>
            </p>
          )}
          {groupee && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="font-body text-scale-sm text-text-primary">Sages-femmes rechargées</span>
                <div className="flex gap-3 font-body text-scale-xs">
                  <button onClick={() => setCibles(new Set(puces.map(p => p.sfId)))} className="text-brand-primary underline">Toutes</button>
                  <button onClick={() => setCibles(new Set())} className="text-brand-primary underline">Aucune</button>
                </div>
              </div>
              <div className="max-h-48 overflow-y-auto rounded-lg border border-border divide-y divide-border">
                {puces.map(p => (
                  <label key={p.sfId} className="flex items-center gap-3 px-3 py-2 font-body text-scale-sm cursor-pointer hover:bg-surface-lavender/30">
                    <input type="checkbox" checked={cibles.has(p.sfId)} onChange={() => basculerCible(p.sfId)} className="w-4 h-4" />
                    <span className="flex-1 text-text-primary">{p.sfPrenom} {p.sfNom}</span>
                    <span className="text-text-hint tabular-nums text-scale-xs">{p.numero ? formatNumero(p.numero) : 'pas de numéro'}</span>
                  </label>
                ))}
              </div>
              <p className="mt-1 font-body text-scale-xs text-text-hint">
                Cochées par défaut : celles pas encore rechargées ce mois-ci. Total : {fcfa(cibles.size * (entier(form.montant) ?? 0))}
              </p>
            </div>
          )}
          <ChampsRecharge form={form} setForm={setForm} />
        </div>
      </Modal>

      {/* ── Modale numéro ───────────────────────────────────────────────── */}
      <Modal
        isOpen={numeroCible !== null}
        onClose={() => setNumeroCible(null)}
        title={numeroCible ? `Puce de ${numeroCible.sfPrenom} ${numeroCible.sfNom}` : ''}
        confirmLabel={numeroEnCours ? 'Enregistrement…' : 'Enregistrer'}
        cancelLabel="Annuler"
        loading={numeroEnCours}
        confirmDisabled={!numeroValide}
        onConfirm={() => {
          if (!numeroCible || !numeroValide) return
          enregistrerNumero({ sfId: numeroCible.sfId, numero: numeroSaisi }, { onSuccess: () => setNumeroCible(null) })
        }}
      >
        <div>
          <label className="block font-body text-scale-sm text-text-primary mb-1">Numéro de la puce Amanii (MTN)</label>
          <input
            type="tel"
            value={numeroSaisi}
            onChange={e => setNumeroSaisi(e.target.value)}
            placeholder="05 00 00 00 00"
            className={INPUT_CLS}
          />
          {!numeroValide && <p className="mt-1 font-body text-scale-xs text-error">Numéro invalide.</p>}
          <p className="mt-1 font-body text-scale-xs text-text-hint">Laisser vide pour retirer le numéro.</p>
        </div>
      </Modal>

      {/* ── Modale historique ───────────────────────────────────────────── */}
      <Modal
        isOpen={historiqueCible !== null && aSupprimer === null}
        onClose={() => setHistoriqueCible(null)}
        title={historiqueCible ? `Recharges — ${historiqueCible.sfPrenom} ${historiqueCible.sfNom}` : ''}
        cancelLabel="Fermer"
        className="max-w-lg"
      >
        {historiqueCible && (
          <div className="rounded-lg border border-border divide-y divide-border font-body text-scale-sm max-h-80 overflow-y-auto">
            {historiqueCible.historique.map(d => (
              <div key={d.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <div>
                  <p className="text-text-primary tabular-nums">{formatDate(d.dateDotation)} — {fcfa(d.montant)}</p>
                  <p className="text-scale-xs text-text-hint">
                    {d.forfait} · {d.minutes} min · {d.sms} SMS · {d.dataMo} Mo · {d.validiteJours} j{d.notes ? ` · ${d.notes}` : ''}
                  </p>
                </div>
                <button onClick={() => setASupprimer(d)} className="text-scale-xs text-error underline shrink-0">Supprimer</button>
              </div>
            ))}
          </div>
        )}
      </Modal>

      <Modal
        isOpen={aSupprimer !== null}
        onClose={() => setASupprimer(null)}
        title="Supprimer cette recharge ?"
        variant="danger"
        confirmLabel={suppressionEnCours ? 'Suppression…' : 'Supprimer'}
        cancelLabel="Annuler"
        loading={suppressionEnCours}
        onConfirm={() => {
          if (!aSupprimer) return
          supprimer(aSupprimer.id, {
            onSuccess: () => {
              setASupprimer(null)
              setHistoriqueCible(null)
            },
          })
        }}
      >
        {aSupprimer && (
          <p className="font-body text-scale-sm text-text-secondary">
            Recharge du {formatDate(aSupprimer.dateDotation)} ({fcfa(aSupprimer.montant)}). À utiliser seulement en cas d'erreur de saisie.
          </p>
        )}
      </Modal>
    </div>
  )
}
