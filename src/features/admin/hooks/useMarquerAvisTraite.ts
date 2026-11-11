import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'

// Marque/démarque un avis patiente comme "traité" (suivi qualité, AvisPatientesPage.tsx).
// Passe par une RPC SECURITY DEFINER (migration 055) plutôt qu'un update direct : la
// coordinatrice n'a pas de droit UPDATE sur rapports_conseil (réservé à l'admin, migration
// 031) et cette RPC ne touche volontairement que la colonne avis_traite_at.
export function useMarquerAvisTraite() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ rapportId, traite }: { rapportId: string; traite: boolean }) => {
      const { error } = await supabase.rpc('marquer_avis_traite', {
        p_rapport_id: rapportId,
        p_traite: traite,
      })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'consultations'] })
    },
    onError: (error) => {
      toast.error(mapErrorToFrench(error))
    },
  })
}
