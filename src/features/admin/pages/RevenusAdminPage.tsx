import { useState, useEffect, useMemo } from 'react'
import { useAdminRevenus } from '@/features/admin/hooks/useAdminRevenus'
import { exportToCsv, exportToExcel } from '@/lib/exportTable'
import {
  PERIODES, getCycleBounds, cycleLabel, formatMois, fcfa, fcfaCourt,
} from '@/features/admin/lib/periodePaiements'
import type { PeriodeFiltre } from '@/features/admin/types'

const COULEUR_VERSE = '#2d9b6b'

type VueTable = 'sf' | 'mois'

function KpiTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-surface-base border border-border rounded-lg shadow-level-1 p-5">
      <p className="font-display font-bold text-scale-xl text-text-primary">{value}</p>
      <p className="font-body text-scale-sm text-text-secondary mt-1">{label}</p>
    </div>
  )
}

export function RevenusAdminPage() {
  const [periode, setPeriode] = useState<PeriodeFiltre>('tout')
  const [customDebut, setCustomDebut] = useState('')
  const [customFin, setCustomFin] = useState('')
  const [vue, setVue] = useState<VueTable>('sf')
  const [histoSfId, setHistoSfId] = useState<string>('') // '' = toutes les sages-femmes
  const [showSkeleton, setShowSkeleton] = useState(false)

  const { start, end } = getCycleBounds(periode, customDebut, customFin)
  const { data, isLoading, isError } = useAdminRevenus({ dateDebut: start, dateFin: end })

  useEffect(() => {
    if (!isLoading) { setShowSkeleton(false); return }
    const t = setTimeout(() => setShowSkeleton(true), 300)
    return () => clearTimeout(t)
  }, [isLoading])

  const parSf = useMemo(() => data?.parSf ?? [], [data])
  const parMois = useMemo(() => data?.parMois ?? [], [data])
  const gains = useMemo(() => data?.gains ?? [], [data])

  // Histogramme : recalculé pour la SF sélectionnée (ou toutes)
  const histo = useMemo(() => {
    const source = histoSfId ? gains.filter(g => g.sfId === histoSfId) : gains
    const m = new Map<string, number>()
    for (const g of source) m.set(g.mois, (m.get(g.mois) ?? 0) + g.montant)
    // On garde tous les mois de la période (même à 0 pour la SF filtrée) pour un axe stable
    const moisAxe = parMois.map(x => x.mois)
    return moisAxe.map(mois => ({ mois, revenu: m.get(mois) ?? 0 }))
  }, [gains, histoSfId, parMois])

  const histoMax = Math.max(1, ...histo.map(h => h.revenu))
  const histoTotal = histo.reduce((s, h) => s + h.revenu, 0)

  function handleExport(type: 'csv' | 'excel') {
    const periodeTxt = cycleLabel(periode, start, end)
    let headers: string[]
    let rows: (string | number)[][]
    if (vue === 'sf') {
      headers = ['Sage-femme', 'Période', 'Consultations', 'Revenu généré (FCFA)']
      rows = parSf.map(r => [`${r.sfPrenom} ${r.sfNom}`.trim(), periodeTxt, r.nbConsultations, r.revenu])
    } else {
      headers = ['Mois', 'Consultations', 'Revenu généré (FCFA)']
      rows = parMois.map(r => [formatMois(r.mois), r.nbConsultations, r.revenu])
    }
    const base = `amanii-revenus-${new Date().toISOString().slice(0, 10)}`
    if (type === 'csv') exportToCsv(headers, rows, base)
    else exportToExcel(headers, rows, base, 'Revenus')
  }

  const totalRevenu = data?.totalRevenu ?? 0
  const totalConsultations = data?.totalConsultations ?? 0
  const nbSfActives = data?.nbSfActives ?? 0
  const revenuMoyenParSf = data?.revenuMoyenParSf ?? 0

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="font-display font-bold text-scale-xl text-text-primary">Revenus &amp; activité</h1>
          <p className="font-body text-scale-sm text-text-secondary mt-1">
            Vue de lecture — l'activité générée par les sages-femmes. Aucune action, aucune notion de dette.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => handleExport('csv')}
            disabled={parSf.length === 0}
            className="px-4 h-9 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary hover:bg-surface-lavender disabled:opacity-50 transition-colors"
          >
            Exporter CSV
          </button>
          <button
            onClick={() => handleExport('excel')}
            disabled={parSf.length === 0}
            className="px-4 h-9 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary hover:bg-surface-lavender disabled:opacity-50 transition-colors"
          >
            Exporter Excel
          </button>
        </div>
      </div>

      {/* Filtres période */}
      <div className="flex flex-wrap gap-2">
        {PERIODES.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            onClick={() => { setPeriode(value); if (value !== 'personnalise') { setCustomDebut(''); setCustomFin('') } }}
            className={`px-4 h-9 rounded-full font-body text-scale-sm transition-colors ${
              periode === value
                ? 'bg-brand-primary text-white'
                : 'bg-surface-lavender text-text-secondary hover:bg-surface-lavender/70'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {periode === 'personnalise' && (
        <div className="flex flex-col gap-1 -mt-2">
          <div className="flex gap-2">
            <input
              type="date" value={customDebut} onChange={e => setCustomDebut(e.target.value)}
              aria-label="Date de début"
              className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
            />
            <input
              type="date" value={customFin} onChange={e => setCustomFin(e.target.value)}
              aria-label="Date de fin"
              className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
            />
          </div>
        </div>
      )}

      {isError ? (
        <div className="bg-surface-base border border-border rounded-lg px-4 py-8 text-center text-text-secondary">
          Une erreur est survenue. Veuillez réessayer.
        </div>
      ) : showSkeleton ? (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-24 bg-surface-soft rounded-lg animate-pulse" />
            ))}
          </div>
          <div className="h-64 bg-surface-soft rounded-lg animate-pulse" />
          <div className="h-64 bg-surface-soft rounded-lg animate-pulse" />
        </div>
      ) : isLoading ? null : parSf.length === 0 ? (
        <div className="bg-surface-base border border-border rounded-lg px-4 py-8 text-center text-text-secondary">
          Aucune activité sur cette période.
        </div>
      ) : (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiTile label="Consultations réalisées" value={totalConsultations.toLocaleString('fr-FR')} />
            <KpiTile label="Revenu généré (SF)" value={fcfa(totalRevenu)} />
            <KpiTile label="Sages-femmes actives" value={String(nbSfActives)} />
            <KpiTile label="Revenu moyen / sage-femme" value={fcfa(revenuMoyenParSf)} />
          </div>

          {/* Bascule */}
          <div className="flex rounded-lg border border-border overflow-hidden w-fit">
            {([['sf', 'Par sage-femme'], ['mois', 'Par mois']] as [VueTable, string][]).map(([v, label]) => (
              <button
                key={v}
                type="button"
                onClick={() => setVue(v)}
                aria-pressed={vue === v}
                className={`px-4 py-2 font-body text-scale-sm transition-colors ${
                  vue === v ? 'bg-brand-primary text-white' : 'bg-surface-base text-text-secondary hover:bg-surface-lavender'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Tableau */}
          <div className="bg-surface-base border border-border rounded-lg shadow-level-1 overflow-hidden">
            <div className="overflow-x-auto">
              {vue === 'sf' ? (
                <table className="w-full font-body text-scale-sm">
                  <thead>
                    <tr className="border-b border-border bg-surface-soft">
                      <th className="text-left px-4 py-3 font-display font-bold text-text-primary">Sage-femme</th>
                      <th className="text-right px-4 py-3 font-display font-bold text-text-primary">Consultations</th>
                      <th className="text-right px-4 py-3 font-display font-bold text-text-primary">Revenu généré</th>
                      <th className="text-left px-4 py-3 font-display font-bold text-text-primary w-[220px]">Part du total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parSf.map(r => {
                      const pct = totalRevenu > 0 ? (r.revenu / totalRevenu) * 100 : 0
                      return (
                        <tr key={r.sfId} className="border-b border-border last:border-0 hover:bg-surface-lavender/20">
                          <td className="px-4 py-3 font-medium text-text-primary whitespace-nowrap">{r.sfPrenom} {r.sfNom}</td>
                          <td className="px-4 py-3 text-right text-text-secondary tabular-nums">{r.nbConsultations}</td>
                          <td className="px-4 py-3 text-right text-text-primary tabular-nums whitespace-nowrap">{fcfa(r.revenu)}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-2 rounded-full bg-surface-lavender overflow-hidden">
                                <div className="h-full rounded-full bg-brand-primary" style={{ width: `${pct}%` }} />
                              </div>
                              <span className="w-10 text-right font-body text-scale-xs text-text-secondary tabular-nums">{Math.round(pct)}%</span>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              ) : (
                <table className="w-full font-body text-scale-sm">
                  <thead>
                    <tr className="border-b border-border bg-surface-soft">
                      <th className="text-left px-4 py-3 font-display font-bold text-text-primary">Mois</th>
                      <th className="text-right px-4 py-3 font-display font-bold text-text-primary">Consultations</th>
                      <th className="text-right px-4 py-3 font-display font-bold text-text-primary">Revenu généré</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parMois.map(r => (
                      <tr key={r.mois} className="border-b border-border last:border-0 hover:bg-surface-lavender/20">
                        <td className="px-4 py-3 text-text-primary capitalize whitespace-nowrap">{formatMois(r.mois)}</td>
                        <td className="px-4 py-3 text-right text-text-secondary tabular-nums">{r.nbConsultations}</td>
                        <td className="px-4 py-3 text-right text-text-primary tabular-nums whitespace-nowrap">{fcfa(r.revenu)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Histogramme mensuel — pleine largeur, montant au-dessus de chaque barre */}
          <div className="bg-surface-base border border-border rounded-lg shadow-level-1 p-6">
            <div className="flex items-start justify-between gap-4 flex-wrap mb-6">
              <div>
                <h2 className="font-display font-bold text-scale-md text-text-primary">Évolution mensuelle du revenu</h2>
                <p className="font-body text-scale-xs text-text-hint mt-0.5">
                  Revenu total généré, mois par mois — {fcfa(histoTotal)} sur la sélection
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="histo-sf" className="font-body text-scale-sm text-text-secondary">Voir :</label>
                <select
                  id="histo-sf"
                  value={histoSfId}
                  onChange={e => setHistoSfId(e.target.value)}
                  className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
                >
                  <option value="">Toutes les sages-femmes</option>
                  {parSf.map(r => (
                    <option key={r.sfId} value={r.sfId}>{r.sfPrenom} {r.sfNom}</option>
                  ))}
                </select>
              </div>
            </div>

            {histo.length === 0 ? (
              <p className="font-body text-scale-sm text-text-secondary text-center py-6">Aucune donnée sur la période.</p>
            ) : (
              <div className="overflow-x-auto">
                <div className="flex items-end gap-4 min-w-[480px]" style={{ height: 220 }}>
                  {histo.map(h => {
                    const hauteur = Math.round((h.revenu / histoMax) * 176)
                    return (
                      <div key={h.mois} className="flex-1 flex flex-col items-center gap-2">
                        <span className="font-body text-scale-xs font-bold text-text-primary tabular-nums">{fcfaCourt(h.revenu)}</span>
                        <div
                          className="w-full max-w-[64px] rounded-t-md"
                          style={{ height: Math.max(hauteur, h.revenu > 0 ? 4 : 0), backgroundColor: COULEUR_VERSE }}
                          title={`${formatMois(h.mois)} : ${fcfa(h.revenu)}`}
                        />
                        <span className="font-body text-scale-xs text-text-secondary capitalize">{formatMois(h.mois)}</span>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
