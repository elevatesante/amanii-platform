import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { toast } from '@/components/ui'

// Réservé à l'admin (RPC admin_delete_demande, migration 032) — supprime entièrement une
// demande (et sa chaîne teleconseils/rapport/suivi). Bloqué côté serveur si un gain existe
// déjà sur la chaîne, pour ne jamais effacer une rémunération due ou versée à une SF.
export function useDeleteDemande() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (demandeId: string) => {
      const { error } = await supabase.rpc('admin_delete_demande', { p_demande_id: demandeId })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'consultations'] })
      toast.success('Demande supprimée.')
    },
    onError: (error: { message?: string }) => {
      toast.error(error.message || 'Une erreur est survenue. Veuillez réessayer.')
    },
  })
}
