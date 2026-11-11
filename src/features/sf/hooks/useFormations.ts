import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'

export interface Formation {
  id: string
  intitule: string
  description: string | null
  date_formation: string | null
  lien_drive: string | null
}

export interface FormationAvecStatut extends Formation {
  completee: boolean
  completed_at: string | null
}

export function useFormations() {
  const { session } = useAuth()
  const sfId = session?.user.id

  return useQuery({
    queryKey: ['formations', { sfId }] as const,
    queryFn: async (): Promise<FormationAvecStatut[]> => {
      if (!sfId) return []

      const { data: formationsData, error: formationsError } = await supabase
        .from('formations')
        .select('id, intitule, description, date_formation, lien_drive')
        .order('ordre', { ascending: true })
      if (formationsError) {
        toast.error(mapErrorToFrench(formationsError))
        return []
      }

      const { data: completionsData, error: completionsError } = await supabase
        .from('formations_completions')
        .select('formation_id, completed_at')
        .eq('sf_id', sfId)
      if (completionsError) {
        toast.error(mapErrorToFrench(completionsError))
        return []
      }

      const completedMap = new Map<string, string>()
      for (const c of completionsData ?? []) {
        completedMap.set(c.formation_id as string, c.completed_at as string)
      }

      const merged: FormationAvecStatut[] = (formationsData ?? []).map(f => ({
        id: f.id as string,
        intitule: f.intitule as string,
        description: f.description as string | null,
        date_formation: f.date_formation as string | null,
        lien_drive: (f.lien_drive as string | null) ?? null,
        completee: completedMap.has(f.id as string),
        completed_at: completedMap.get(f.id as string) ?? null,
      }))

      const aFaire = merged
        .filter(f => !f.completee)
        .sort((a, b) => {
          if (a.date_formation === null && b.date_formation === null) return 0
          if (a.date_formation === null) return 1
          if (b.date_formation === null) return -1
          return a.date_formation.localeCompare(b.date_formation)
        })

      const completees = merged
        .filter(f => f.completee)
        .sort((a, b) => {
          if (!a.completed_at || !b.completed_at) return 0
          return b.completed_at.localeCompare(a.completed_at)
        })

      return [...aFaire, ...completees]
    },
    enabled: !!sfId,
    retry: 0,
  })
}

export function useMarquerFormationComplete() {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const sfId = session?.user.id

  return useMutation({
    mutationFn: async (formationId: string) => {
      if (!sfId) throw new Error('Non authentifié')
      const { error } = await supabase
        .from('formations_completions')
        .insert({ formation_id: formationId, sf_id: sfId })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['formations'] })
      toast.success('Formation marquée comme complétée.')
      navigator.vibrate?.(10)
    },
    onError: (error) => {
      toast.error(mapErrorToFrench(error))
    },
  })
}
