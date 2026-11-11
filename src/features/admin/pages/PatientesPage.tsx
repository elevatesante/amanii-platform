import { useState, useEffect, useMemo } from 'react'
import { startOfMonth, endOfMonth, startOfWeek, endOfWeek, parseISO, format } from 'date-fns'
import { fr } from 'date-fns/locale'
import { useAdminPatientes } from '@/features/admin/hooks/useAdminPatientes'
import type { AdminPatiente, PeriodePatientes } from '@/features/admin/types'
import { exportToCsv, exportToExcel } from '@/lib/exportTable'

const EXPORT_HEADERS = ['N° patient', "Date d'arrivée", 'Sage-femme']

function buildExportRows(patientes: AdminPatiente[]): (string | number)[][] {
  return patientes.map(p => [
    p.tel, // @sensitive — export réservé à l'admin, même périmètre que l'affichage écran
    p.heureArriveePatiente ? format(parseISO(p.heureArriveePatiente), 'dd/MM/yyyy', { locale: fr }) : '',
    [p.sfPrenom, p.sfNom].filter(Boolean).join(' '),
  ])
}

function getPeriodDates(
  periode: PeriodePatientes,
  dateDebut: string,
  dateFin: string,
): { start: string | null; end: string | null } {
  const now = new Date()
  if (periode === 'tout') return { start: null, end: null }
  if (periode === 'mois') {
    return {
      start: startOfMonth(now).toISOString(),
      end: endOfMonth(now).toISOString(),
    }
  }
  if (periode === 'semaine') {
    return {
      start: startOfWeek(now, { weekStartsOn: 1 }).toISOString(),
      end: endOfWeek(now, { weekStartsOn: 1 }).toISOString(),
    }
  }
  // 'personnalisee'
  if (dateDebut && dateFin) {
    return {
      start: parseISO(dateDebut + 'T00:00:00').toISOString(),
      end: parseISO(dateFin + 'T23:59:59.999').toISOString(),
    }
  }
  if (dateDebut) {
    return {
      start: parseISO(dateDebut + 'T00:00:00').toISOString(),
      end: new Date().toISOString(),
    }
  }
  if (dateFin) {
    return {
      start: null,
      end: parseISO(dateFin + 'T23:59:59.999').toISOString(),
    }
  }
  return { start: null, end: null }
}

export function PatientesPage() {
  const [periode, setPeriode] = useState<PeriodePatientes>('tout')
  const [recherche, setRecherche] = useState('')
  const [dateDebut, setDateDebut] = useState('')
  const [dateFin, setDateFin] = useState('')
  const [showSkeleton, setShowSkeleton] = useState(false)

  const { start, end } = useMemo(
    () => getPeriodDates(periode, dateDebut, dateFin),
    [periode, dateDebut, dateFin],
  )

  const { data, isLoading, isError } = useAdminPatientes({ dateDebut: start, dateFin: end })

  useEffect(() => {
    if (!isLoading) {
      setShowSkeleton(false)
      return
    }
    const t = setTimeout(() => setShowSkeleton(true), 300)
    return () => clearTimeout(t)
  }, [isLoading])

  // @sensitive — filtrage client-side sur tel, pas de requête Supabase à chaque frappe
  const patientesFiltrees = useMemo(() => {
    const patientes = data ?? []
    if (!recherche.trim()) return patientes
    const q = recherche.toLowerCase().replace(/\s/g, '')
    return patientes.filter(p =>
      p.tel.toLowerCase().replace(/\s/g, '').includes(q)
    )
  }, [data, recherche])

  function handleExport(type: 'csv' | 'excel') {
    const filenameBase = `amanii-patientes-${format(new Date(), 'yyyy-MM-dd')}`
    const rows = buildExportRows(patientesFiltrees)
    if (type === 'csv') exportToCsv(EXPORT_HEADERS, rows, filenameBase)
    else exportToExcel(EXPORT_HEADERS, rows, filenameBase, 'Patientes')
  }

  return (
    <div data-testid="patientes-page">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <h1 className="font-display font-bold text-scale-xl text-text-primary">
          Patientes — Base de données clients
        </h1>
      </div>

      {/* Filtres */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        {/* Sélecteur de période */}
        <select
          className="px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
          value={periode}
          onChange={e => {
            setPeriode(e.target.value as PeriodePatientes)
            setDateDebut('')
            setDateFin('')
          }}
          aria-label="Filtrer par période"
        >
          <option value="tout">Tout le temps</option>
          <option value="mois">Ce mois-ci</option>
          <option value="semaine">Cette semaine</option>
          <option value="personnalisee">Personnalisée</option>
        </select>

        {periode === 'personnalisee' && (
          <>
            <input
              type="date"
              className="px-3 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
              value={dateDebut}
              onChange={e => setDateDebut(e.target.value)}
              aria-label="Date de début"
            />
            <input
              type="date"
              className="px-3 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
              value={dateFin}
              onChange={e => setDateFin(e.target.value)}
              aria-label="Date de fin"
            />
          </>
        )}

        {/* Barre de recherche numéro patient */}
        <input
          type="text"
          className="px-3 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary min-w-[220px]"
          placeholder="Rechercher un numéro patient…"
          value={recherche}
          onChange={e => setRecherche(e.target.value)}
          aria-label="Rechercher un numéro patient"
        />

        <div className="flex gap-2 ml-auto">
          <button
            onClick={() => handleExport('csv')}
            disabled={isLoading || patientesFiltrees.length === 0}
            className="px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary hover:bg-surface-lavender disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-brand-primary"
          >
            Extraire CSV
          </button>
          <button
            onClick={() => handleExport('excel')}
            disabled={isLoading || patientesFiltrees.length === 0}
            className="px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary hover:bg-surface-lavender disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-brand-primary"
          >
            Extraire Excel
          </button>
        </div>
      </div>

      {/* Tableau */}
      <div className="bg-surface-base border border-border rounded-lg shadow-[0_1px_4px_rgba(100,42,133,0.08)] overflow-x-auto">
        <table className="w-full font-body text-scale-sm" data-testid="patientes-table">
          <thead>
            <tr className="border-b border-border">
              <th className="text-left px-4 py-3 font-display font-bold text-text-primary">
                N° patient
              </th>
              <th className="text-left px-4 py-3 font-display font-bold text-text-primary">
                Date d'arrivée
              </th>
              <th className="text-left px-4 py-3 font-display font-bold text-text-primary">
                Sage-femme
              </th>
            </tr>
          </thead>
          <tbody>
            {isError ? (
              <tr>
                <td colSpan={3} className="px-4 py-8 text-center text-text-secondary">
                  Une erreur est survenue. Veuillez réessayer.
                </td>
              </tr>
            ) : showSkeleton ? (
              Array.from({ length: 8 }).map((_, i) => (
                <tr key={i} className="border-b border-border">
                  <td className="px-4 py-3">
                    <div className="animate-pulse bg-surface-lavender rounded h-4 w-32" />
                  </td>
                  <td className="px-4 py-3">
                    <div className="animate-pulse bg-surface-lavender rounded h-4 w-36" />
                  </td>
                  <td className="px-4 py-3">
                    <div className="animate-pulse bg-surface-lavender rounded h-4 w-28" />
                  </td>
                </tr>
              ))
            ) : !isLoading && patientesFiltrees.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-4 py-8 text-center text-text-secondary">
                  {recherche.trim()
                    ? 'Aucun résultat pour votre recherche.'
                    : 'Aucune consultation trouvée pour cette période.'}
                </td>
              </tr>
            ) : (
              patientesFiltrees.map(p => (
                <tr
                  key={p.demandeId}
                  className="border-b border-border last:border-0 hover:bg-surface-lavender/30"
                >
                  <td className="px-4 py-3 text-text-primary font-body">
                    {p.tel /* @sensitive */}
                  </td>
                  <td className="px-4 py-3 text-text-secondary">
                    {p.heureArriveePatiente
                      ? format(parseISO(p.heureArriveePatiente), 'dd/MM/yyyy', { locale: fr })
                      : '—'}
                  </td>
                  <td className="px-4 py-3 text-text-secondary">
                    {[p.sfPrenom, p.sfNom].filter(Boolean).join(' ') || '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
