import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { toast } from '@/components/ui'
import { mapErrorToFrench } from '@/lib/errorMessages'
import type { IdeeFormation } from '../types'

export function useIdeesFormation() {
  return useQuery({
    queryKey: ['idees-formation'] as const,
    staleTime: 60_000,
    retry: 0,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<IdeeFormation[]> => {
      const { data, error } = await supabase
        .from('idees_formation')
        .select(`
          id, theme, pourquoi, raisons, raison_autre, statut, formation_id, created_at,
          sf:users!sf_id(id, nom, prenom)
        `)
        .order('created_at', { ascending: false })

      if (error) {
        toast.error(mapErrorToFrench(error))
        throw error
      }

      return (data ?? []).map(row => ({
        id: row.id,
        theme: row.theme,
        pourquoi: row.pourquoi,
        raisons: row.raisons ? row.raisons.split(' | ').map((r: string) => r.trim()).filter(Boolean) : [],
        raisonAutre: row.raison_autre,
        statut: row.statut,
        formationId: row.formation_id,
        createdAt: row.created_at,
        sf: row.sf as unknown as { id: string; nom: string; prenom: string },
      }))
    },
  })
}

interface TransformerIdeesInput {
  ideeIds: string[]
  intitule: string
  description?: string
  dateFormation?: string
  lienDrive?: string
}

// Crée la formation puis relie la/les idée(s) d'origine — "regrouper" se traduit ici par le
// fait de lier plusieurs idées similaires à la même formation nouvellement créée.
export function useTransformerIdeesEnFormation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ ideeIds, intitule, description, dateFormation, lienDrive }: TransformerIdeesInput) => {
      const { data: authData } = await supabase.auth.getUser()
      const { data: formation, error: errFormation } = await supabase
        .from('formations')
        .insert({
          intitule,
          description: description || null,
          date_formation: dateFormation || null,
          lien_drive: lienDrive || null,
          created_by: authData.user?.id ?? null,
        })
        .select('id')
        .single()
      if (errFormation) throw errFormation

      const { error: errIdees } = await supabase
        .from('idees_formation')
        .update({ statut: 'traitee', formation_id: formation.id })
        .in('id', ideeIds)
      if (errIdees) throw errIdees
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['idees-formation'] })
      queryClient.invalidateQueries({ queryKey: ['formations', 'catalogue'] })
      queryClient.invalidateQueries({ queryKey: ['sf', 'formations'] })
      toast.success('Formation créée à partir de la/des idée(s) sélectionnée(s).')
    },
    onError: (error) => {
      toast.error(mapErrorToFrench(error))
    },
  })
}
