import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'

export function useUpdateConfig() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ valeur }: { valeur: string }) => {
      const { error } = await supabase
        .from('config')
        .update({ valeur, updated_at: new Date().toISOString() })
        .eq('cle', 'modele_message_satisfaction')

      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['config', 'modele-satisfaction'] })
      toast.success('Modèle enregistré.')
    },
    onError: (error) => {
      toast.error(mapErrorToFrench(error))
    },
  })
}
