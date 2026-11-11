import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'

export function useConfigAttribution() {
  return useQuery({
    queryKey: ['config', 'modele-attribution'] as const,
    retry: 0,
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<string> => {
      const { data, error } = await supabase
        .from('config')
        .select('valeur')
        .eq('cle', 'modele_message_attribution')
        .single()

      if (error) {
        toast.error(mapErrorToFrench(error))
        return ''
      }
      return data?.valeur ?? ''
    },
  })
}
