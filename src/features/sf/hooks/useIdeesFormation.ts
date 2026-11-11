import { useMutation } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { toast } from '@/components/ui'
import { mapErrorToFrench } from '@/lib/errorMessages'

export interface IdeeFormationInput {
  theme: string
  pourquoi: string
  raisons: string[]
  raisonAutre: string
}

export function useSubmitIdeeFormation() {
  return useMutation({
    mutationFn: async (input: IdeeFormationInput) => {
      const { data: authData } = await supabase.auth.getUser()
      const { error } = await supabase.from('idees_formation').insert({
        sf_id: authData.user?.id,
        theme: input.theme.trim(),
        pourquoi: input.pourquoi.trim(),
        raisons: input.raisons.length > 0 ? input.raisons.join(' | ') : null,
        raison_autre: input.raisonAutre.trim() || null,
      })
      if (error) throw error
    },
    onSuccess: () => {
      toast.success('Idée de formation envoyée. Merci !')
    },
    onError: (error) => {
      toast.error(mapErrorToFrench(error))
    },
  })
}
