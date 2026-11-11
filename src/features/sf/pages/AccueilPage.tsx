import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { EmptyState, Skeleton, toast } from '@/components/ui'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { useProchainTeleconseil } from '@/features/sf/hooks/useTeleconseils'
import { usePullToRefresh } from '@/features/sf/hooks/usePullToRefresh'
import { NextTeleconseilCard } from '@/features/sf/components/NextTeleconseilCard'

function useUserPrenom() {
  const { session } = useAuth()
  const userId = session?.user.id

  return useQuery({
    queryKey: ['user-profile', 'prenom', { userId }] as const,
    queryFn: async (): Promise<string | null> => {
      if (!userId) return null
      const { data, error } = await supabase
        .from('users')
        .select('prenom')
        .eq('id', userId)
        .maybeSingle()
      if (error) {
        toast.error(mapErrorToFrench(error))
        return null
      }
      return data?.prenom ?? null
    },
    enabled: !!userId,
  })
}

export function AccueilPage() {
  const { data: prenom } = useUserPrenom()
  const { data: teleconseil, isLoading, refetch } = useProchainTeleconseil()
  const { containerRef, isRefreshing } = usePullToRefresh(() => refetch())

  // AC-5 : skeleton uniquement si le chargement dépasse 300ms
  const [showSkeleton, setShowSkeleton] = useState(false)
  useEffect(() => {
    if (!isLoading) { setShowSkeleton(false); return }
    const timer = setTimeout(() => setShowSkeleton(true), 300)
    return () => clearTimeout(timer)
  }, [isLoading])

  const greeting = prenom ? `Bonjour ${prenom} !` : 'Bonjour !'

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

      <h1 className="text-scale-lg font-display font-bold text-text-primary mb-6">
        {greeting}
      </h1>

      <section aria-label="Prochain téléconseil">
        <h2 className="text-scale-sm font-body text-text-secondary mb-3">Aujourd'hui</h2>

        {showSkeleton ? (
          <Skeleton height={96} className="rounded-lg" />
        ) : !isLoading && teleconseil ? (
          <NextTeleconseilCard
            identifiantUnique={teleconseil.demandes?.identifiant_unique ?? teleconseil.id}
            statut={teleconseil.statut}
            heureDispatch={teleconseil.heure_dispatch}
          />
        ) : !isLoading ? (
          <EmptyState
            title="Aucun téléconseil aujourd'hui"
            description="Profitez-en pour vérifier vos disponibilités."
          />
        ) : null}
      </section>
    </div>
  )
}
