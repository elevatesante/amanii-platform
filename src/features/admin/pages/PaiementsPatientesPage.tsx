import { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { format, parseISO, startOfMonth, endOfMonth, startOfWeek, startOfQuarter, endOfQuarter, startOfDay, endOfDay } from 'date-fns'
import { fr } from 'date-fns/locale'
import { useAdminPaiementsPatientes } from '@/features/admin/hooks/useAdminPaiementsPatientes'
import { SectionPaiementsAVerifier } from '@/features/admin/pages/PaiementsAVerifierPage'
import type { AdminPaiementPatienteLigne, StatutPaiementPatiente } from '@/features/admin/types'
import { SERVICE_PATIENTE_LABELS } from '@/features/coordination/types'

type PeriodeFiltre = 'tout' | 'jour' | 'semaine' | 'mois' | 'trimestre' | 'personnalise'
type FiltreStatut = 'tous' | StatutPaiementPatiente

const PERIODES: { value: PeriodeFiltre; label: string }[] = [
  { value: 'tout',        label: 'Tout' },
  { value: 'jour',        label: "Aujourd'hui" },
  { value: 'semaine',     label: 'Cette semaine' },
  { value: 'mois',        label: 'Ce mois-ci' },
  { value: 'trimestre',   label: 'Ce trimestre' },
  { value: 'personnalise', label: 'Personnalisé' },
]

const STATUT_LABELS: Record<StatutPaiementPatiente, string> = {
  en_attente: 'En attente',
  // Patiente qui dit avoir payé : se valide sur la page « Paiements à vérifier » (Sophietall, 2026-10-25).
  a_verifier: 'Payé selon elle · à vérifier',
  paye: 'Payé',
  echoue: 'Échoué',
  annule: 'Annulé',
  expire: 'Expiré',
}

const STATUT_STYLES: Record<StatutPaiementPatiente, string> = {
  en_attente: 'bg-amber-100 text-amber-700',
  a_verifier: 'bg-orange-100 text-orange-700 font-semibold',
  paye: 'bg-green-100 text-green-700',
  echoue: 'bg-red-100 text-red-700',
  annule: 'bg-surface-lavender text-text-secondary',
  expire: 'bg-surface-lavender text-text-secondary',
}

function getBounds(periode: PeriodeFiltre, customDebut: string, customFin: string): { start: string | null; end: string | null } {
  const now = new Date()
  if (periode === 'jour') return { start: startOfDay(now).toISOString(), end: endOfDay(now).toISOString() }
  if (periode === 'semaine') return { start: startOfWeek(now, { weekStartsOn: 1 }).toISOString(), end: endOfDay(now).toISOString() }
  if (periode === 'mois') return { start: startOfMonth(now).toISOString(), end: endOfMonth(now).toISOString() }
  if (periode === 'trimestre') return { start: startOfQuarter(now).toISOString(), end: endOfQuarter(now).toISOString() }
  if (periode === 'personnalise') {
    return {
      start: customDebut ? startOfDay(parseISO(customDebut)).toISOString() : null,
      end: customFin ? endOfDay(parseISO(customFin)).toISOString() : null,
    }
  }
  return { start: null, end: null }
}

function fcfa(n: number): string {
  return `${n.toLocaleString('fr-FR')} FCFA`
}

// @sensitive — masquage partiel du numéro patiente, même logique que DemandeCard
function masquerTel(tel: string): string {
  if (!tel || tel.length < 6) return '••••••'
  return tel.slice(0, -4).replace(/\d/g, '•') + tel.slice(-2)
}

function formatDate(iso: string | null): string {
  if (!iso) return '—'
  try { return format(parseISO(iso), 'dd/MM/yyyy HH:mm', { locale: fr }) } catch { return iso }
}

function KpiTile({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="bg-surface-base border border-border rounded-lg shadow-level-1 p-6">
      <p className="font-display font-bold text-scale-2xl" style={{ color: accent ?? 'var(--color-brand-primary)' }}>
        {value}
      </p>
      <p className="font-body text-scale-sm text-text-secondary mt-1">{label}</p>
    </div>
  )
}

export function PaiementsPatientesPage() {
  const [periode, setPeriode] = useState<PeriodeFiltre>('mois')
  const [customDebut, setCustomDebut] = useState('')
  const [customFin, setCustomFin] = useState('')
  const [filtreStatut, setFiltreStatut] = useState<FiltreStatut>('tous')
  const [showSkeleton, setShowSkeleton] = useState(false)

  const { start, end } = getBounds(periode, customDebut, customFin)
  const { data, isLoading, isError } = useAdminPaiementsPatientes({ dateDebut: start, dateFin: end })

  useEffect(() => {
    if (!isLoading) { setShowSkeleton(false); return }
    const t = setTimeout(() => setShowSkeleton(true), 300)
    return () => clearTimeout(t)
  }, [isLoading])

  const lignes: AdminPaiementPatienteLigne[] = useMemo(() => {
    if (!data) return []
    if (filtreStatut === 'tous') return data
    return data.filter(l => l.statut === filtreStatut)
  }, [data, filtreStatut])

  const kpis = useMemo(() => {
    const totalLiens = data?.length ?? 0
    const payes = (data ?? []).filter(l => l.statut === 'paye')
    const caTotal = payes.reduce((s, l) => s + l.montant, 0)
    const tauxConversion = totalLiens > 0 ? Math.round((payes.length / totalLiens) * 100) : 0
    const parCarteJeune = payes.filter(l => l.carteJeune).length
    const nbConseil = payes.filter(l => l.service === 'conseil').length
    const nbEcoute = payes.filter(l => l.service === 'ecoute').length
    return { totalLiens, nbPayes: payes.length, caTotal, tauxConversion, parCarteJeune, nbConseil, nbEcoute }
  }, [data])

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <h1 className="font-display font-bold text-scale-xl text-text-primary">Paiements patientes</h1>
      </div>

      <section className="flex flex-col gap-3 rounded-lg border-2 border-orange-200 bg-orange-50/40 p-4">
        <h2 className="font-display font-bold text-scale-md text-text-primary">À vérifier</h2>
        <SectionPaiementsAVerifier />
      </section>

      <h2 className="font-display font-bold text-scale-md text-text-primary">Historique</h2>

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
        <div className="flex gap-2 -mt-2">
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
      )}

      {/* Filtre statut */}
      <div className="-mt-2">
        <select
          value={filtreStatut}
          onChange={e => setFiltreStatut(e.target.value as FiltreStatut)}
          aria-label="Filtrer par statut"
          className="px-4 h-9 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
        >
          <option value="tous">Tous les statuts</option>
          <option value="paye">Payé</option>
          <option value="a_verifier">À vérifier</option>
          <option value="en_attente">En attente</option>
          <option value="echoue">Échoué</option>
          <option value="annule">Annulé</option>
          <option value="expire">Expiré</option>
        </select>
      </div>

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
        </div>
      ) : isLoading ? null : lignes.length === 0 ? (
        <div className="bg-surface-base border border-border rounded-lg px-4 py-8 text-center text-text-secondary">
          {data && data.length > 0
            ? 'Aucun paiement trouvé pour les filtres sélectionnés.'
            : 'Aucun paiement patiente pour le moment.'}
        </div>
      ) : (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiTile label="Liens générés" value={String(kpis.totalLiens)} />
            <KpiTile label="Paiements confirmés" value={String(kpis.nbPayes)} accent="#2d9b6b" />
            <KpiTile label="Taux de conversion" value={`${kpis.tauxConversion}%`} />
            <KpiTile label="CA généré (période)" value={fcfa(kpis.caTotal)} />
          </div>
          {/* Retour de Conseil / Écoute le 2026-10-28 (offre unique « Échange 20 min » du 19 au 28/10). */}
          <div className="grid grid-cols-3 gap-4">
            <KpiTile label="Conseils payés" value={String(kpis.nbConseil)} />
            <KpiTile label="Écoutes payées" value={String(kpis.nbEcoute)} />
            <KpiTile label="Dont Carte Jeune" value={String(kpis.parCarteJeune)} />
          </div>

          {/* Tableau */}
          <div className="bg-surface-base border border-border rounded-lg shadow-level-1 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full font-body text-scale-sm">
                <thead>
                  <tr className="border-b border-border bg-surface-soft">
                    <th className="text-left px-4 py-3 font-display font-bold text-text-primary">Numéro patiente</th>
                    <th className="text-left px-4 py-3 font-display font-bold text-text-primary">Service</th>
                    <th className="text-right px-4 py-3 font-display font-bold text-text-primary">Montant</th>
                    <th className="text-left px-4 py-3 font-display font-bold text-text-primary">Statut</th>
                    <th className="text-left px-4 py-3 font-display font-bold text-text-primary">Lien généré</th>
                    <th className="text-left px-4 py-3 font-display font-bold text-text-primary">Confirmé le</th>
                  </tr>
                </thead>
                <tbody>
                  {lignes.map(l => (
                    <tr key={l.id} className="border-b border-border last:border-0 hover:bg-surface-lavender/20">
                      <td className="px-4 py-3 text-text-primary font-medium whitespace-nowrap">{masquerTel(l.tel)}</td>
                      <td className="px-4 py-3 text-text-secondary whitespace-nowrap">{SERVICE_PATIENTE_LABELS[l.service]}</td>
                      <td className="px-4 py-3 text-right text-text-primary font-medium tabular-nums whitespace-nowrap">{fcfa(l.montant)}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {l.statut === 'a_verifier' ? (
                          <Link to="/admin/paiements-patientes" className={`inline-flex px-2 py-0.5 rounded-full font-body text-scale-xs underline ${STATUT_STYLES[l.statut]}`}>
                            {STATUT_LABELS[l.statut]} ›
                          </Link>
                        ) : (
                          <span className={`inline-flex px-2 py-0.5 rounded-full font-body text-scale-xs ${STATUT_STYLES[l.statut]}`}>
                            {STATUT_LABELS[l.statut]}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-text-secondary whitespace-nowrap">{formatDate(l.createdAt)}</td>
                      <td className="px-4 py-3 text-text-secondary whitespace-nowrap">{formatDate(l.confirmedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
