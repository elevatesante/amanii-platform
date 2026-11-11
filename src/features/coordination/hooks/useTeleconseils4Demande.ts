import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'
import type { TeleconseilHistorique } from '../types'

export function useTeleconseils4Demande(demandeId: string | null) {
  return useQuery({
    queryKey: ['teleconseils', 'par-demande', demandeId] as const,
    enabled: !!demandeId,
    retry: 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('teleconseils')
        .select(`
          id,
          sf_id,
          statut,
          ordre_dispatch,
          heure_dispatch,
          heure_expiration,
          action_sf,
          heure_action,
          sf:users!sf_id(nom, prenom)
        `)
        .eq('demande_id', demandeId!)
        .order('ordre_dispatch', { ascending: true })

      if (error) {
        toast.error(mapErrorToFrench(error))
        return [] as TeleconseilHistorique[]
      }

      return (data ?? []) as TeleconseilHistorique[]
    },
  })
}
