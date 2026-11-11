import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'

export function useConfig() {
  return useQuery({
    queryKey: ['config', 'modele-satisfaction'] as const,
    retry: 0,
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<string> => {
      const { data, error } = await supabase
        .from('config')
        .select('valeur')
        .eq('cle', 'modele_message_satisfaction')
        .single()

      if (error) {
        toast.error(mapErrorToFrench(error))
        return ''
      }
      return data?.valeur ?? ''
    },
  })
}
