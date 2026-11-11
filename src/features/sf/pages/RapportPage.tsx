import { useParams, useNavigate, Navigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { ReportForm } from '@/features/sf/components/ReportForm/ReportForm'
import { Skeleton } from '@/components/ui'

export function RapportPage() {
  const { teleconseilId } = useParams<{ teleconseilId: string }>()
  const navigate = useNavigate()

  // IDs mock (préfixe 'mock-') → mode démo, pas de vérification Supabase
  const isMockDemo = !!teleconseilId?.startsWith('mock-')

  const { data, isLoading, error } = useQuery({
    queryKey: ['teleconseil-eligibilite', teleconseilId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('teleconseils')
        .select('statut')
        .eq('id', teleconseilId!)
        .single()
      if (error) throw error
      return data
    },
    retry: 0,
    enabled: !!teleconseilId && !isMockDemo,
    refetchOnWindowFocus: false,
    staleTime: Infinity,
  })

  if (!teleconseilId) return <Navigate to="/sf/teleconseils" replace />
  if (!isMockDemo && isLoading) return <div className="p-4"><Skeleton height={24} className="w-full" /></div>
  if (!isMockDemo && (error || !data || data.statut !== 'accepte')) return <Navigate to="/sf/teleconseils" replace />

  return (
    <div className="pt-6 pb-4">
      <ReportForm
        teleconseilId={teleconseilId}
        onComplete={() => navigate('/sf/teleconseils', { replace: true })}
      />
    </div>
  )
}
