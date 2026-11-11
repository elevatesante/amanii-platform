import { useState, useEffect, useMemo } from 'react'
import { Modal } from '@/components/ui'
import {
  useAdminPaiements,
  useEnregistrerVersement,
  useUpdatePaiement,
  type SfCycleSolde,
  type VersementLigne,
} from '@/features/admin/hooks/useAdminPaiements'
import { exportToCsv, exportToExcel } from '@/lib/exportTable'
import { formatMois, formatDate, fcfa, fcfaCourt } from '@/features/admin/lib/periodePaiements'
import type { StatutPaiement } from '@/features/admin/types'

type Onglet = 'a_verser' | 'journal'

const COULEUR_VERSE = '#2d9b6b'
const COULEUR_RESTE = '#e8930a'

function statutSolde(s: SfCycleSolde): string {
  if (s.reste > 0) return s.verse > 0 ? 'Partiel' : 'À payer'
  if (s.avance > 0) return 'En avance'
  return 'À jour'
}

function cycleVersement(v: VersementLigne): string {
  if (v.periodeDebut && v.periodeFin) return `${formatDate(v.periodeDebut)} → ${formatDate(v.periodeFin)}`
  return formatMois(v.mois) // versement historique (avant migration 056)
}

function IconPencil(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
      <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
    </svg>
  )
}

// ─── KPI ────────────────────────────────────────────────────────────────────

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

// ─── Panneau détail d'une sage-femme (cycle) ─────────────────────────────────

function SfDetailPanel({
  solde,
  versements,
  cycleTxt,
  onClose,
  onPayer,
}: {
  solde: SfCycleSolde
  versements: VersementLigne[]
  cycleTxt: string
  onClose: () => void
  onPayer: (s: SfCycleSolde) => void
}) {
  const versementsSf = useMemo(
    () => versements.filter(v => v.sfId === solde.sfId).sort((a, b) => b.datePaiement.localeCompare(a.datePaiement)),
    [versements, solde.sfId],
  )

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/30" onClick={onClose} aria-hidden="true" />
      <div className="fixed inset-y-0 right-0 z-50 flex flex-col w-full max-w-md bg-surface-base shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border shrink-0">
          <div>
            <p className="font-display font-bold text-scale-md text-text-primary">{solde.sfPrenom} {solde.sfNom}</p>
            <p className="font-body text-scale-sm text-text-secondary">
              {solde.nbConsultations} consultation{solde.nbConsultations > 1 ? 's' : ''} · {cycleTxt}
            </p>
            <p className="font-body text-scale-xs text-text-hint">
              {solde.nbConseil} Conseil (900F) · {solde.nbEcoute} Écoute (1800F)
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-md text-text-secondary hover:text-text-primary hover:bg-surface-lavender"
            aria-label="Fermer"
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" stroke="currentColor" fill="none" strokeWidth={2}>
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="flex gap-3 px-6 py-4 border-b border-border shrink-0">
          <div className="flex-1 text-center">
            <p className="font-display font-bold text-scale-lg text-brand-primary tabular-nums">{fcfaCourt(solde.gagne)}</p>
            <p className="font-body text-scale-xs text-text-secondary">Gagné (FCFA)</p>
          </div>
          <div className="flex-1 text-center">
            <p className="font-display font-bold text-scale-lg tabular-nums" style={{ color: COULEUR_VERSE }}>{fcfaCourt(solde.verse)}</p>
            <p className="font-body text-scale-xs text-text-secondary">Versé (FCFA)</p>
          </div>
          <div className="flex-1 text-center">
            <p className="font-display font-bold text-scale-lg tabular-nums" style={{ color: solde.reste > 0 ? COULEUR_RESTE : 'var(--color-text-secondary)' }}>
              {fcfaCourt(solde.reste)}
            </p>
            <p className="font-body text-scale-xs text-text-secondary">Reste (FCFA)</p>
          </div>
        </div>

        {solde.avance > 0 && (
          <div className="px-6 py-3 border-b border-border shrink-0">
            <p className="font-body text-scale-xs text-text-secondary bg-green-50 border border-green-100 rounded-lg px-3 py-2">
              En avance de <span className="font-medium" style={{ color: COULEUR_VERSE }}>{fcfa(solde.avance)}</span> — versé au-delà de ce qui est dû sur ce cycle.
            </p>
          </div>
        )}

        {solde.reste > 0 && (
          <div className="px-6 py-3 border-b border-border shrink-0">
            <button
              onClick={() => onPayer(solde)}
              className="w-full h-10 rounded-lg bg-brand-primary text-white font-body font-medium text-scale-sm hover:opacity-90 active:opacity-80 transition-opacity"
            >
              Payer le solde — {fcfa(solde.reste)}
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-6">
          {/* Consultations du cycle */}
          <div className="space-y-2">
            <p className="font-body font-medium text-scale-sm text-text-secondary uppercase tracking-wide">
              Consultations du cycle ({solde.nbConsultations})
            </p>
            {solde.consultations.length === 0 ? (
              <p className="font-body text-scale-sm text-text-secondary py-1">Aucune consultation sur ce cycle.</p>
            ) : (
              <div className="border border-border rounded-lg divide-y divide-border">
                {solde.consultations.map((c, i) => (
                  <div key={i} className="flex items-center justify-between gap-2 px-3 py-2 font-body text-scale-xs">
                    <span className="text-text-secondary tabular-nums shrink-0">{formatDate(c.date.slice(0, 10))}</span>
                    <span
                      className={`shrink-0 px-1.5 py-0.5 rounded-full text-scale-xs ${
                        c.type === 'ecoute' ? 'bg-purple-100 text-purple-700' : 'bg-surface-lavender text-text-secondary'
                      }`}
                    >
                      {c.type === 'ecoute' ? 'Écoute' : c.type === 'conseil' ? 'Conseil' : '—'}
                    </span>
                    <span className="text-text-primary flex-1 truncate px-2">{c.service}</span>
                    <span className="text-brand-primary tabular-nums shrink-0">{fcfaCourt(c.montant)} FCFA</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Versements rattachés à ce cycle */}
          <div className="space-y-2">
            <p className="font-body font-medium text-scale-sm text-text-secondary uppercase tracking-wide">
              Versements sur ce cycle
            </p>
            {versementsSf.length === 0 ? (
              <p className="font-body text-scale-sm text-text-secondary py-1">Aucun versement rattaché à ce cycle.</p>
            ) : (
              versementsSf.map(v => (
                <div key={v.id} className="border border-border rounded-lg px-3 py-2.5">
                  <p className="font-body text-scale-sm tabular-nums" style={{ color: COULEUR_VERSE }}>{fcfa(v.montant)}</p>
                  <p className="font-body text-scale-xs text-text-secondary">
                    payé le {formatDate(v.datePaiement)} · cycle {cycleVersement(v)}
                  </p>
                  {v.notes && <p className="font-body text-scale-xs text-text-hint truncate">Réf. : {v.notes}</p>}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </>
  )
}

// ─── Onglet « À verser » ────────────────────────────────────────────────────

function TableauAVerser({
  soldes,
  onSelectSf,
  onPayer,
  isPending,
  pendingSfId,
}: {
  soldes: SfCycleSolde[]
  onSelectSf: (s: SfCycleSolde) => void
  onPayer: (s: SfCycleSolde) => void
  isPending: boolean
  pendingSfId?: string
}) {
  if (soldes.length === 0) {
    return (
      <div className="bg-surface-base border border-border rounded-lg px-4 py-10 text-center font-body text-scale-sm text-text-secondary">
        Aucune sage-femme à régler sur ce cycle. Tout est à jour.
      </div>
    )
  }
  return (
    <div className="bg-surface-base border border-border rounded-lg shadow-level-1 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full font-body text-scale-sm">
          <thead>
            <tr className="border-b border-border bg-surface-soft">
              <th className="text-left px-4 py-3 font-display font-bold text-text-primary">Sage-femme</th>
              <th className="text-right px-4 py-3 font-display font-bold text-text-primary">Conseil<br /><span className="font-body font-normal text-scale-xs text-text-hint">900F</span></th>
              <th className="text-right px-4 py-3 font-display font-bold text-text-primary">Écoute<br /><span className="font-body font-normal text-scale-xs text-text-hint">1800F</span></th>
              <th className="text-right px-4 py-3 font-display font-bold text-text-primary">Total consult.</th>
              <th className="text-left px-4 py-3 font-display font-bold text-text-primary">1re consult.</th>
              <th className="text-right px-4 py-3 font-display font-bold text-text-primary bg-amber-50">À verser</th>
              <th className="text-right px-4 py-3 font-display font-bold text-text-primary">Action</th>
            </tr>
          </thead>
          <tbody>
            {soldes.map(s => {
              const enCours = isPending && pendingSfId === s.sfId
              return (
                <tr key={s.sfId} className="border-b border-border last:border-0 hover:bg-surface-lavender/20">
                  <td className="px-4 py-3 whitespace-nowrap">
                    <button
                      onClick={() => onSelectSf(s)}
                      className="font-medium text-text-primary hover:text-brand-primary transition-colors"
                      title="Voir le détail"
                    >
                      {s.sfPrenom} {s.sfNom}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right text-text-secondary tabular-nums">{s.nbConseil}</td>
                  <td className="px-4 py-3 text-right text-text-secondary tabular-nums">{s.nbEcoute}</td>
                  <td className="px-4 py-3 text-right text-text-primary font-medium tabular-nums">{s.nbConsultations}</td>
                  <td className="px-4 py-3 text-text-secondary whitespace-nowrap tabular-nums">
                    {s.premiereConsultation ? formatDate(s.premiereConsultation.slice(0, 10)) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right bg-amber-50/60 whitespace-nowrap">
                    <span className="font-display font-bold text-scale-base tabular-nums" style={{ color: COULEUR_RESTE }}>
                      {fcfa(s.reste)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      onClick={() => onPayer(s)}
                      disabled={enCours}
                      className="px-4 h-8 rounded-lg bg-brand-primary text-white font-body font-medium text-scale-xs hover:opacity-90 active:opacity-80 transition-opacity disabled:opacity-50"
                    >
                      {enCours ? 'En cours…' : 'Payer'}
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ─── Onglet « Journal des versements » ──────────────────────────────────────

function TableauJournal({
  versements,
  onEdit,
}: {
  versements: VersementLigne[]
  onEdit: (v: VersementLigne) => void
}) {
  if (versements.length === 0) {
    return (
      <div className="bg-surface-base border border-border rounded-lg px-4 py-10 text-center font-body text-scale-sm text-text-secondary">
        Aucun versement rattaché à ce cycle. Choisissez « Tout » pour l'historique complet.
      </div>
    )
  }
  return (
    <div className="bg-surface-base border border-border rounded-lg shadow-level-1 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full font-body text-scale-sm">
          <thead>
            <tr className="border-b border-border bg-surface-soft">
              <th className="text-left px-4 py-3 font-display font-bold text-text-primary">Date du paiement</th>
              <th className="text-left px-4 py-3 font-display font-bold text-text-primary">Sage-femme</th>
              <th className="text-right px-4 py-3 font-display font-bold text-text-primary">Montant versé</th>
              <th className="text-left px-4 py-3 font-display font-bold text-text-primary">Cycle réglé</th>
              <th className="text-left px-4 py-3 font-display font-bold text-text-primary">Référence / moyen</th>
              <th className="text-right px-4 py-3 font-display font-bold text-text-primary"></th>
            </tr>
          </thead>
          <tbody>
            {versements.map(v => (
              <tr key={v.id} className="border-b border-border last:border-0 hover:bg-surface-lavender/20">
                <td className="px-4 py-3 whitespace-nowrap tabular-nums">{formatDate(v.datePaiement)}</td>
                <td className="px-4 py-3 font-medium text-text-primary whitespace-nowrap">{v.sfPrenom} {v.sfNom}</td>
                <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap" style={{ color: COULEUR_VERSE }}>{fcfa(v.montant)}</td>
                <td className="px-4 py-3 text-text-secondary whitespace-nowrap tabular-nums">{cycleVersement(v)}</td>
                <td className="px-4 py-3 text-text-secondary">{v.notes || '—'}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <button
                    onClick={() => onEdit(v)}
                    className="p-1.5 rounded-md text-text-secondary hover:text-text-primary hover:bg-surface-lavender"
                    aria-label={`Corriger le versement du ${formatDate(v.datePaiement)}`}
                    title="Corriger / annuler"
                  >
                    <IconPencil className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ─── Page ───────────────────────────────────────────────────────────────────

const EXPORT_HEADERS = ['Sage-femme', 'Cycle', 'Conseil (900F)', 'Écoute (1800F)', 'Total consult.', 'Gagné', 'Versé', 'Reste à verser', 'Statut']

export function PaiementsAdminPage() {
  const [customDebut, setCustomDebut] = useState('')
  const [customFin, setCustomFin] = useState('')
  const [onglet, setOnglet] = useState<Onglet>('a_verser')
  const [showSkeleton, setShowSkeleton] = useState(false)
  const [selectedSfId, setSelectedSfId] = useState<string | null>(null)

  const [payTarget, setPayTarget] = useState<SfCycleSolde | null>(null)
  const [payMontant, setPayMontant] = useState('')
  const [payRef, setPayRef] = useState('')
  const [payDebut, setPayDebut] = useState('')
  const [payFin, setPayFin] = useState('')

  const [editTarget, setEditTarget] = useState<VersementLigne | null>(null)
  const [editMontant, setEditMontant] = useState('')
  const [editStatut, setEditStatut] = useState<StatutPaiement>('paye')
  const [editDate, setEditDate] = useState('')

  const start = customDebut || null
  const end = customFin || null
  const { data, isLoading, isError } = useAdminPaiements({ dateDebut: start, dateFin: end })
  const { mutate: enregistrer, isPending, variables: payVars } = useEnregistrerVersement()
  const { mutate: updatePaiement, isPending: isUpdating } = useUpdatePaiement()

  useEffect(() => {
    if (!isLoading) { setShowSkeleton(false); return }
    const t = setTimeout(() => setShowSkeleton(true), 300)
    return () => clearTimeout(t)
  }, [isLoading])

  const soldes = useMemo(() => data?.soldes ?? [], [data])
  const versements = useMemo(() => data?.versements ?? [], [data])

  const aVerser = useMemo(() => soldes.filter(s => s.reste > 0), [soldes])
  const enAvance = useMemo(() => soldes.filter(s => s.avance > 0), [soldes])

  const selectedSolde = selectedSfId ? soldes.find(s => s.sfId === selectedSfId) ?? null : null
  const cycleTxt = customDebut && customFin
    ? `${formatDate(customDebut)} → ${formatDate(customFin)}`
    : customDebut
      ? `à partir du ${formatDate(customDebut)}`
      : customFin
        ? `jusqu'au ${formatDate(customFin)}`
        : 'tout l’historique'

  const kpis = useMemo(() => {
    const totalAVerser = soldes.reduce((s, x) => s + x.reste, 0)
    const totalVerse = versements.reduce((s, v) => s + v.montant, 0)
    return { totalAVerser, totalVerse, nbAPayer: aVerser.length }
  }, [soldes, versements, aVerser])

  function openPay(s: SfCycleSolde) {
    setPayTarget(s)
    setPayMontant(String(s.reste))
    setPayRef('')
    setPayDebut(start ?? '')
    setPayFin(end ?? '')
  }

  function confirmPay() {
    if (!payTarget) return
    const montant = parseInt(payMontant, 10)
    if (isNaN(montant) || montant <= 0 || !payDebut || !payFin || payDebut > payFin) return
    enregistrer(
      { sfId: payTarget.sfId, montant, periodeDebut: payDebut, periodeFin: payFin, notes: payRef },
      { onSuccess: () => setPayTarget(null) },
    )
  }

  function openEdit(v: VersementLigne) {
    setEditTarget(v)
    setEditMontant(String(v.montant))
    setEditStatut('paye')
    setEditDate(v.datePaiement || new Date().toISOString().slice(0, 10))
  }

  function confirmEdit() {
    if (!editTarget) return
    const montant = parseInt(editMontant, 10)
    if (isNaN(montant) || montant <= 0 || !editDate) return
    updatePaiement(
      { id: editTarget.id, sfId: editTarget.sfId, montant, statut: editStatut, datePaiement: editDate },
      { onSuccess: () => setEditTarget(null) },
    )
  }

  const payValide = (() => {
    const n = parseInt(payMontant, 10)
    return !isNaN(n) && n > 0 && !!payDebut && !!payFin && payDebut <= payFin
  })()
  const editMontantValide = (() => {
    const n = parseInt(editMontant, 10)
    return !isNaN(n) && n > 0 && !!editDate
  })()

  function handleExport(type: 'csv' | 'excel') {
    const rows = soldes.map(s => [
      `${s.sfPrenom} ${s.sfNom}`.trim(),
      cycleTxt,
      s.nbConseil,
      s.nbEcoute,
      s.nbConsultations,
      s.gagne,
      s.verse,
      s.reste,
      statutSolde(s),
    ])
    const base = `amanii-paiements-sf-${new Date().toISOString().slice(0, 10)}`
    if (type === 'csv') exportToCsv(EXPORT_HEADERS, rows, base)
    else exportToExcel(EXPORT_HEADERS, rows, base, 'Paiements SF')
  }

  const onglets: { value: Onglet; label: string; count: number }[] = [
    { value: 'a_verser', label: 'À verser', count: aVerser.length },
    { value: 'journal',  label: 'Journal des versements', count: versements.length },
  ]

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="font-display font-bold text-scale-xl text-text-primary">Paiements des sages-femmes</h1>
          <p className="font-body text-scale-sm text-text-secondary mt-1">
            Cycle : <span className="font-medium text-text-primary">{cycleTxt}</span> — gagné dans le cycle, versé pour le cycle, reste à payer.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => handleExport('csv')}
            disabled={soldes.length === 0}
            className="px-4 h-9 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary hover:bg-surface-lavender disabled:opacity-50 transition-colors"
          >
            Exporter CSV
          </button>
          <button
            onClick={() => handleExport('excel')}
            disabled={soldes.length === 0}
            className="px-4 h-9 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary hover:bg-surface-lavender disabled:opacity-50 transition-colors"
          >
            Exporter Excel
          </button>
        </div>
      </div>

      {/* Cycle de paie — une seule fenêtre de dates, pas de filtres génériques */}
      <div className="bg-surface-base border border-border rounded-lg p-4">
        <p className="font-body font-medium text-scale-sm text-text-primary mb-2">Cycle de paie</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-body text-scale-xs text-text-secondary">Du</span>
            <input
              type="date" value={customDebut} onChange={e => setCustomDebut(e.target.value)}
              aria-label="Début du cycle"
              className="h-10 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-body text-scale-xs text-text-secondary">Au</span>
            <input
              type="date" value={customFin} onChange={e => setCustomFin(e.target.value)}
              aria-label="Fin du cycle"
              className="h-10 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
            />
          </label>
          {(customDebut || customFin) && (
            <button
              type="button"
              onClick={() => { setCustomDebut(''); setCustomFin('') }}
              className="h-10 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-xs text-text-secondary hover:bg-surface-lavender transition-colors"
            >
              Tout l’historique
            </button>
          )}
        </div>
        <p className="font-body text-scale-xs text-text-hint mt-2">
          Le calcul se fait à la date réelle de chaque consultation. « Gagné » et « versé » ne comptent que ce cycle.
        </p>
      </div>

      {isError ? (
        <div className="bg-surface-base border border-border rounded-lg px-4 py-8 text-center text-text-secondary">
          Une erreur est survenue. Veuillez réessayer.
        </div>
      ) : showSkeleton ? (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-24 bg-surface-soft rounded-lg animate-pulse" />
            ))}
          </div>
          <div className="h-64 bg-surface-soft rounded-lg animate-pulse" />
        </div>
      ) : isLoading ? null : soldes.length === 0 ? (
        <div className="bg-surface-base border border-border rounded-lg px-4 py-8 text-center text-text-secondary">
          Aucune activité ni versement sur ce cycle.
        </div>
      ) : (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <KpiTile label="Total à verser (cycle)" value={fcfa(kpis.totalAVerser)} accent={COULEUR_RESTE} />
            <KpiTile label="Sages-femmes à payer" value={String(kpis.nbAPayer)} />
            <KpiTile label="Total versé (cycle)" value={fcfa(kpis.totalVerse)} accent={COULEUR_VERSE} />
          </div>

          {/* Onglets */}
          <div className="flex rounded-lg border border-border overflow-hidden w-fit" role="tablist" aria-label="Vue des paiements">
            {onglets.map(({ value, label, count }) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={onglet === value}
                onClick={() => setOnglet(value)}
                className={`px-4 py-2 font-body text-scale-sm transition-colors ${
                  onglet === value
                    ? 'bg-brand-primary text-white'
                    : 'bg-surface-base text-text-secondary hover:bg-surface-lavender'
                }`}
              >
                {label} <span className={onglet === value ? 'opacity-80' : 'opacity-60'}>({count})</span>
              </button>
            ))}
          </div>

          {onglet === 'a_verser' ? (
            <>
              <TableauAVerser
                soldes={aVerser}
                onSelectSf={s => setSelectedSfId(s.sfId)}
                onPayer={openPay}
                isPending={isPending}
                pendingSfId={payVars?.sfId}
              />
              {enAvance.length > 0 && (
                <div className="flex items-start gap-2.5 px-4 py-3 bg-green-50 border border-green-100 rounded-lg">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={COULEUR_VERSE} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="shrink-0 mt-0.5">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                  <p className="font-body text-scale-sm text-text-primary">
                    {enAvance.length} sage{enAvance.length > 1 ? 's' : ''}-femme{enAvance.length > 1 ? 's' : ''} en avance sur ce cycle
                    {' '}({fcfa(enAvance.reduce((s, x) => s + x.avance, 0))} de trop-perçu). Rien à faire.
                  </p>
                </div>
              )}
            </>
          ) : (
            <TableauJournal versements={versements} onEdit={openEdit} />
          )}
        </>
      )}

      {selectedSolde && (
        <SfDetailPanel
          solde={selectedSolde}
          versements={versements}
          cycleTxt={cycleTxt}
          onClose={() => setSelectedSfId(null)}
          onPayer={openPay}
        />
      )}

      {/* Modale de paiement */}
      <Modal
        isOpen={payTarget !== null}
        onClose={() => setPayTarget(null)}
        title={payTarget ? `Payer — ${payTarget.sfPrenom} ${payTarget.sfNom}` : ''}
        confirmLabel={isPending ? 'Enregistrement…' : 'Confirmer le paiement'}
        cancelLabel="Annuler"
        onConfirm={confirmPay}
        loading={isPending}
        confirmDisabled={!payValide}
      >
        {payTarget && (
          <div className="flex flex-col gap-4">
            <div className="rounded-lg border border-border bg-surface-soft/40 divide-y divide-border font-body text-scale-sm">
              <div className="flex justify-between px-3 py-2">
                <span className="text-text-secondary">Consultations du cycle</span>
                <span className="text-text-primary tabular-nums">{payTarget.nbConsultations}</span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-text-secondary">Gagné</span>
                <span className="text-text-primary tabular-nums">{fcfa(payTarget.gagne)}</span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-text-secondary">Déjà versé pour ce cycle</span>
                <span className="tabular-nums" style={{ color: COULEUR_VERSE }}>{fcfa(payTarget.verse)}</span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-text-secondary font-medium">Reste à verser</span>
                <span className="font-display font-bold tabular-nums" style={{ color: COULEUR_RESTE }}>{fcfa(payTarget.reste)}</span>
              </div>
            </div>

            <div>
              <label className="block font-body text-scale-sm text-text-primary mb-1">Cycle réglé par ce versement</label>
              <div className="flex gap-2">
                <input
                  type="date" value={payDebut} onChange={e => setPayDebut(e.target.value)}
                  aria-label="Début du cycle réglé"
                  className="flex-1 h-11 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
                />
                <input
                  type="date" value={payFin} onChange={e => setPayFin(e.target.value)}
                  aria-label="Fin du cycle réglé"
                  className="flex-1 h-11 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
                />
              </div>
              {(!payDebut || !payFin) && (
                <p className="mt-1 font-body text-scale-xs text-text-hint">Indique la fenêtre de dates du cycle que tu règles.</p>
              )}
              {payDebut && payFin && payDebut > payFin && (
                <p className="mt-1 font-body text-scale-xs text-error">La date de début doit précéder la date de fin.</p>
              )}
            </div>

            <div>
              <label className="block font-body text-scale-sm text-text-primary mb-1">Montant réellement versé (FCFA)</label>
              <input
                type="text" inputMode="numeric" pattern="[0-9]*"
                value={payMontant}
                onChange={e => setPayMontant(e.target.value.replace(/[^0-9]/g, ''))}
                className="w-full h-11 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
              />
              {payMontant !== '' && parseInt(payMontant, 10) > 0 && parseInt(payMontant, 10) < payTarget.reste && (
                <p className="mt-1 font-body text-scale-xs text-text-hint">
                  Paiement partiel — il restera {fcfa(payTarget.reste - parseInt(payMontant, 10))} à verser sur ce cycle.
                </p>
              )}
            </div>

            <div>
              <label className="block font-body text-scale-sm text-text-primary mb-1">
                Référence / moyen de paiement <span className="text-text-hint">(facultatif)</span>
              </label>
              <input
                type="text"
                value={payRef}
                onChange={e => setPayRef(e.target.value)}
                placeholder="Ex. Wave · réf. 4F2K9"
                className="w-full h-11 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
              />
            </div>
          </div>
        )}
      </Modal>

      {/* Modale de correction d'un versement */}
      <Modal
        isOpen={editTarget !== null}
        onClose={() => setEditTarget(null)}
        title={editTarget ? `Corriger — ${editTarget.sfPrenom} ${editTarget.sfNom}` : ''}
        confirmLabel={isUpdating ? 'Enregistrement…' : 'Enregistrer'}
        cancelLabel="Annuler"
        onConfirm={confirmEdit}
        loading={isUpdating}
        confirmDisabled={!editMontantValide}
      >
        {editTarget && (
          <div className="flex flex-col gap-3">
            <p className="font-body text-scale-sm text-text-secondary">
              Versement du {formatDate(editTarget.datePaiement)} · cycle {cycleVersement(editTarget)}
            </p>
            <div>
              <label className="block font-body text-scale-sm text-text-primary mb-1">État</label>
              <select
                value={editStatut}
                onChange={e => setEditStatut(e.target.value as StatutPaiement)}
                className="w-full h-11 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
              >
                <option value="paye">Valide (compté)</option>
                <option value="en_attente">Annulé (non compté)</option>
              </select>
            </div>
            <div>
              <label className="block font-body text-scale-sm text-text-primary mb-1">Montant (FCFA)</label>
              <input
                type="text" inputMode="numeric" pattern="[0-9]*"
                value={editMontant}
                onChange={e => setEditMontant(e.target.value.replace(/[^0-9]/g, ''))}
                className="w-full h-11 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
              />
            </div>
            <div>
              <label className="block font-body text-scale-sm text-text-primary mb-1">Date de paiement</label>
              <input
                type="date"
                value={editDate}
                onChange={e => setEditDate(e.target.value)}
                className="w-full h-11 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
