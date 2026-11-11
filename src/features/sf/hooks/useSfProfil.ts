import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'

export interface SfProfil {
  prenom: string
  nom: string
}

export function useSfProfil() {
  const { session } = useAuth()
  const userId = session?.user.id

  return useQuery({
    queryKey: ['user-profile', 'sf-profil', { userId }] as const,
    queryFn: async (): Promise<SfProfil | null> => {
      if (!userId) return null
      const { data, error } = await supabase
        .from('users')
        .select('prenom, nom')
        .eq('id', userId)
        .maybeSingle()
      if (error) {
        toast.error(mapErrorToFrench(error))
        return null
      }
      return data ? { prenom: data.prenom, nom: data.nom } : null
    },
    enabled: !!userId,
    staleTime: 5 * 60 * 1000,
  })
}
