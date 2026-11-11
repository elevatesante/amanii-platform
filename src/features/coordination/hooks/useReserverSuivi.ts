import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'

interface ReserverSuiviInput {
  suiviId: string
  sf: { id: string; prenom: string; nom: string } | null // null = annule la réservation
  date: string | null // YYYY-MM-DD
}

// Le suivi revient d'abord à la sage-femme initiale (Sophietall, 2026-10-19) : si elle n'est
// pas dispo aujourd'hui, on le réserve sur sa prochaine dispo. Ce jour-là, il remonte dans
// « Aujourd'hui » sur la page Suivi pour lui être envoyé.
export function useReserverSuivi() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ suiviId, sf, date }: ReserverSuiviInput) => {
      const { error } = await supabase
        .from('suivis')
        .update({ sf_prevue_id: sf?.id ?? null, rappel_prevu_le: sf ? date : null, updated_at: new Date().toISOString() })
        .eq('id', suiviId)
      if (error) throw error
    },
    onSuccess: (_d, { sf }) => {
      queryClient.invalidateQueries({ queryKey: ['suivis', 'liste'] })
      toast.success(sf ? `Suivi réservé pour ${sf.prenom} ${sf.nom}.` : 'Réservation annulée.')
    },
    onError: (error: unknown) => {
      toast.error(mapErrorToFrench(error as { message?: string; code?: string }))
    },
  })
}
