import { useEffect, useState, useMemo } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { EmptyState, Modal, Skeleton } from '@/components/ui'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import {
  startOfDay, endOfDay,
  startOfWeek, endOfWeek,
  startOfMonth, endOfMonth,
  startOfYear, endOfYear,
  subMonths,
  parseISO,
} from 'date-fns'
import { useTeleconseils } from '@/features/sf/hooks/useTeleconseils'
import { useAvailability } from '@/features/sf/hooks/useAvailability'
import { useAcceptTeleconseil, useRefuseTeleconseil } from '@/features/sf/hooks/useTeleconseilActions'
import { useTeleconseilRealtime } from '@/features/sf/hooks/useTeleconseilRealtime'
import { usePullToRefresh } from '@/features/sf/hooks/usePullToRefresh'
import { ConsultCard } from '@/features/sf/components/ConsultCard'
import { ConsultDetail } from '@/features/sf/components/ConsultDetail'
import type { Teleconseil } from '@/features/sf/hooks/useTeleconseils'
import type { TeleconseilStatus } from '@/types/app'

const STATUTS_EN_COURS: TeleconseilStatus[] = ['en_attente_sf', 'accepte', 'a_faire']

type Periode = 'aujourd_hui' | 'semaine' | 'mois' | '3_mois' | 'annee' | 'personnalise'

const PERIODE_LABELS: Record<Periode, string> = {
  aujourd_hui: "Aujourd'hui",
  semaine: 'Cette semaine',
  mois: 'Ce mois',
  '3_mois': 'Ces 3 derniers mois',
  annee: 'Cette année',
  personnalise: 'Personnalisé',
}

function useUserPrenom() {
  const { session } = useAuth()
  const userId = session?.user.id
  return useQuery({
    queryKey: ['user-profile', 'prenom', { userId }] as const,
    queryFn: async (): Promise<string | null> => {
      if (!userId) return null
      const { data } = await supabase.from('users').select('prenom').eq('id', userId).maybeSingle()
      return data?.prenom ?? null
    },
    enabled: !!userId,
  })
}

type Tab = 'en_cours' | 'termines'

function filterByPeriode(items: Teleconseil[], periode: Periode, dateDebut: string, dateFin: string): Teleconseil[] {
  if (periode === 'personnalise' && !dateDebut) return items
  const n = new Date()
  let debut: Date
  let fin: Date
  switch (periode) {
    case 'aujourd_hui':
      debut = startOfDay(n); fin = endOfDay(n); break
    case 'semaine':
      debut = startOfWeek(n, { weekStartsOn: 1 }); fin = endOfWeek(n, { weekStartsOn: 1 }); break
    case 'mois':
      debut = startOfMonth(n); fin = endOfMonth(n); break
    case '3_mois':
      debut = startOfMonth(subMonths(n, 2)); fin = endOfDay(n); break
    case 'annee':
      debut = startOfYear(n); fin = endOfYear(n); break
    case 'personnalise':
      debut = startOfDay(parseISO(dateDebut))
      fin = dateFin ? endOfDay(parseISO(dateFin)) : endOfDay(n)
      break
  }
  return items.filter(tc => {
    const d = parseISO(tc.heure_dispatch)
    return d >= debut && d <= fin
  })
}

export function TeleconseilsPage() {
  const { data: prenom } = useUserPrenom()
  const { data: teleconseils = [], isLoading, refetch } = useTeleconseils()
  const { indisponible, isTogglePending, toggleIndisponible } = useAvailability()
  const { containerRef, isRefreshing } = usePullToRefresh(() => refetch())
  const [tab, setTab] = useState<Tab>('en_cours')
  const [selected, setSelected] = useState<Teleconseil | null>(null)
  const [periode, setPeriode] = useState<Periode>('aujourd_hui')
  const [showPicker, setShowPicker] = useState(false)
  const [dateDebut, setDateDebut] = useState('')
  const [dateFin, setDateFin] = useState('')
  const [searchParams, setSearchParams] = useSearchParams()

  useTeleconseilRealtime()

  // Lien direct depuis une notification push (?teleconseil=<id>) — ouvre directement le
  // panneau ConsultDetail plutôt que de faire défiler une carte dans la liste.
  useEffect(() => {
    const teleconseilId = searchParams.get('teleconseil')
    if (!teleconseilId || isLoading) return

    const match = teleconseils.find((tc) => tc.id === teleconseilId)
    if (match) setSelected(match)

    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.delete('teleconseil')
      return next
    }, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, teleconseils])

  const acceptMutation = useAcceptTeleconseil()
  const refuseMutation = useRefuseTeleconseil()
  const [pendingAcceptId, setPendingAcceptId] = useState<string | null>(null)
  const [pendingRefuseId, setPendingRefuseId] = useState<string | null>(null)

  const [showSkeleton, setShowSkeleton] = useState(false)
  useEffect(() => {
    if (!isLoading) { setShowSkeleton(false); return }
    const t = setTimeout(() => setShowSkeleton(true), 300)
    return () => clearTimeout(t)
  }, [isLoading])

  // FIFO : les plus anciens en premier pour les consultations en cours
  const telEnCours = useMemo(() => {
    const items = teleconseils.filter(tc => STATUTS_EN_COURS.includes(tc.statut))
    return [...items].sort((a, b) => a.heure_dispatch.localeCompare(b.heure_dispatch))
  }, [teleconseils])

  const telTermines = useMemo(() => {
    const items = teleconseils.filter(tc => !STATUTS_EN_COURS.includes(tc.statut))
    return filterByPeriode(items, periode, dateDebut, dateFin)
  }, [teleconseils, periode, dateDebut, dateFin])

  const displayEnCours = telEnCours
  const displayTermines = telTermines
  const displayed = tab === 'en_cours' ? displayEnCours : displayTermines

  const liveSelected = selected ? (teleconseils.find(tc => tc.id === selected.id) ?? null) : null

  function handleAcceptConfirm() {
    if (!pendingAcceptId) return
    acceptMutation.mutate(pendingAcceptId, {
      onSuccess: () => {
        setPendingAcceptId(null)
        if (selected?.id === pendingAcceptId) setSelected(null)
      },
    })
  }

  function handleRefuseConfirm() {
    if (!pendingRefuseId) return
    refuseMutation.mutate(pendingRefuseId, {
      onSuccess: () => {
        setPendingRefuseId(null)
        if (selected?.id === pendingRefuseId) setSelected(null)
      },
    })
  }

  function selectPeriode(p: Periode) {
    setPeriode(p)
    if (p !== 'personnalise') setShowPicker(false)
  }

  return (
    <div
      ref={(el) => { containerRef.current = el as HTMLElement | null }}
      className="pt-6 pb-4"
    >
      {isRefreshing && (
        <div className="flex justify-center pb-3">
          <span className="text-scale-sm font-body text-text-hint">Actualisation…</span>
        </div>
      )}

      {/* Greeting + toggle disponibilité */}
      <div className="flex items-start justify-between gap-3 mb-5">
        <h1 className="font-display font-bold text-scale-lg text-text-primary">
          Bonjour la sage {prenom || ''} !
        </h1>
        <button
          type="button"
          onClick={() => toggleIndisponible(indisponible)}
          disabled={isTogglePending}
          className={cn(
            'shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full',
            'font-body font-medium text-scale-sm border transition-colors disabled:opacity-60',
            indisponible
              ? 'bg-red-50 border-red-300 text-red-600'
              : 'bg-green-50 border-green-300 text-green-700',
          )}
          aria-pressed={!indisponible}
        >
          <span className={cn('w-2 h-2 rounded-full', indisponible ? 'bg-red-500' : 'bg-green-500')} />
          {indisponible ? 'Indisponible' : 'Disponible'}
        </button>
      </div>

      <Link
        to="/sf/impact"
        className="mb-5 flex items-center justify-between rounded-lg border border-border bg-surface-base px-4 py-3 font-body text-scale-sm text-text-primary hover:border-brand-primary"
      >
        <span>💜 Mon impact : ce que les jeunes disent de vous et ce qu'ils sont devenus</span>
        <span className="text-text-hint">›</span>
      </Link>

      {/* Onglets */}
      <div className="flex gap-2 mb-4">
        {(['en_cours', 'termines'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => { setTab(t); setShowPicker(false) }}
            className={cn(
              'flex-1 py-2 rounded-xl font-body font-medium text-scale-sm transition-colors',
              tab === t
                ? 'bg-brand-primary text-white'
                : 'bg-surface-lavender text-text-secondary hover:bg-surface-lavender/80',
            )}
          >
            {t === 'en_cours'
              ? `En cours${displayEnCours.length > 0 ? ` (${displayEnCours.length})` : ''}`
              : `Terminés${displayTermines.length > 0 ? ` (${displayTermines.length})` : ''}`}
          </button>
        ))}
      </div>

      {/* Bouton période — onglet Terminés uniquement */}
      {tab === 'termines' && (
        <div className="mb-4">
          <button
            type="button"
            onClick={() => setShowPicker(v => !v)}
            className={cn(
              'flex items-center gap-1.5 px-3 py-1.5 rounded-full border font-body font-medium text-scale-sm transition-colors',
              showPicker
                ? 'bg-brand-primary text-white border-brand-primary'
                : 'bg-surface-soft border-border text-text-primary',
            )}
          >
            {PERIODE_LABELS[periode]}
            <svg
              className={cn('w-3.5 h-3.5 transition-transform', showPicker && 'rotate-180')}
              viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2"
            >
              <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>

          {showPicker && (
            <div className="mt-2 rounded-xl border border-border bg-surface-base shadow-sm overflow-hidden">
              {(Object.keys(PERIODE_LABELS) as Periode[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => selectPeriode(p)}
                  className={cn(
                    'w-full text-left px-4 py-2.5 font-body text-scale-sm transition-colors',
                    'border-b border-border/50 last:border-0',
                    periode === p
                      ? 'bg-brand-primary/10 text-brand-primary font-medium'
                      : 'text-text-primary hover:bg-surface-soft',
                  )}
                >
                  {PERIODE_LABELS[p]}
                </button>
              ))}

              {periode === 'personnalise' && (
                <div className="flex gap-2 px-4 pb-3 pt-1 items-center border-t border-border">
                  <input
                    type="date"
                    value={dateDebut}
                    onChange={(e) => setDateDebut(e.target.value)}
                    className="flex-1 rounded-lg border border-border bg-surface-soft px-2 py-1.5 font-body text-scale-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
                  />
                  <span className="text-text-hint text-scale-xs">→</span>
                  <input
                    type="date"
                    value={dateFin}
                    onChange={(e) => setDateFin(e.target.value)}
                    className="flex-1 rounded-lg border border-border bg-surface-soft px-2 py-1.5 font-body text-scale-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {showSkeleton ? (
        <div className="flex flex-col gap-3">
          <Skeleton height={80} className="rounded-lg" />
          <Skeleton height={80} className="rounded-lg" />
        </div>
      ) : displayed.length === 0 ? (
        <EmptyState
          title={tab === 'en_cours' ? 'Aucun téléconseil en cours' : 'Aucun téléconseil sur cette période'}
          description={
            tab === 'en_cours'
              ? 'Vos téléconseils assignés apparaîtront ici.'
              : 'Essayez une période plus large.'
          }
        />
      ) : (
        <div className="flex flex-col gap-3">
          {displayed.map((tc) => (
            <ConsultCard
              key={tc.id}
              teleconseil={tc}
              onTap={() => setSelected(tc)}
              onAccept={() => { setPendingRefuseId(null); setPendingAcceptId(tc.id) }}
              onRefuse={() => { setPendingAcceptId(null); setPendingRefuseId(tc.id) }}
            />
          ))}
        </div>
      )}

      <ConsultDetail
        teleconseil={liveSelected}
        onClose={() => setSelected(null)}
        onAccept={liveSelected ? () => { setPendingRefuseId(null); setPendingAcceptId(liveSelected.id) } : undefined}
        onRefuse={liveSelected ? () => { setPendingAcceptId(null); setPendingRefuseId(liveSelected.id) } : undefined}
      />

      <Modal
        isOpen={!!pendingAcceptId}
        title="Confirmer l'acceptation"
        onClose={() => setPendingAcceptId(null)}
        onConfirm={handleAcceptConfirm}
        confirmLabel={acceptMutation.isPending ? 'Confirmation…' : 'Confirmer'}
        cancelLabel="Annuler"
        loading={acceptMutation.isPending}
      >
        <p>Vous vous engagez à appeler la patiente dans les 15 prochaines minutes.</p>
      </Modal>

      <Modal
        isOpen={!!pendingRefuseId}
        title="Refuser le téléconseil"
        onClose={() => setPendingRefuseId(null)}
        onConfirm={handleRefuseConfirm}
        confirmLabel={refuseMutation.isPending ? 'Refus…' : 'Refuser'}
        cancelLabel="Annuler"
        variant="danger"
        loading={refuseMutation.isPending}
      >
        <p>Êtes-vous sûre de refuser ce téléconseil ?</p>
      </Modal>
    </div>
  )
}
