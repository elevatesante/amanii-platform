import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { toast } from '@/components/ui'
import { useAuth } from '@/features/auth/hooks/useAuth'

export function useTeleconseilRealtime() {
  const { session } = useAuth()
  const sfId = session?.user.id
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!sfId) return

    const channel = supabase
      .channel(`teleconseils-sf-${sfId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'teleconseils',
          filter: `sf_id=eq.${sfId}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ['teleconseils', 'liste', { sfId }] })
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'teleconseils',
          filter: `sf_id=eq.${sfId}`,
        },
        (payload) => {
          const newRow = payload.new as { statut?: string; action_sf?: string }
          // Toast uniquement si timeout détecté par CC (pas refus explicite SF)
          if (newRow.statut === 'timeout_sf' && newRow.action_sf === 'timeout') {
            toast.success('Ce téléconseil a été réattribué — délai dépassé.')
          }
          queryClient.invalidateQueries({ queryKey: ['teleconseils', 'liste', { sfId }] })
        },
      )
      .subscribe()

    // Cleanup obligatoire (ARCH-6)
    return () => {
      supabase.removeChannel(channel)
    }
  }, [sfId, queryClient])
}
