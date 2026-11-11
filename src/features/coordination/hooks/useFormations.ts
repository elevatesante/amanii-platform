import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'
import type { FormationAvecStats, SfCompletionStatus } from '../types'

export function useFormationsCatalogue() {
  return useQuery({
    queryKey: ['formations', 'catalogue'] as const,
    staleTime: 2 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: 0,
    queryFn: async (): Promise<FormationAvecStats[]> => {
      // Essai avec lien_drive ; fallback si colonne absente en DB (migration 014 non encore appliquée)
      let rawFormations: Record<string, unknown>[] | null = null
      let hasLienDrive = true

      const { data: f1, error: e1 } = await supabase
        .from('formations')
        .select('id, intitule, description, date_formation, created_at, created_by, lien_drive, ordre, completions:formations_completions(count)')
        .order('ordre', { ascending: true })

      if (e1) {
        if ((e1 as { code?: string }).code === '42703') {
          // Colonne lien_drive inexistante — on réessaie sans elle
          hasLienDrive = false
          const { data: f2, error: e2 } = await supabase
            .from('formations')
            .select('id, intitule, description, date_formation, created_at, created_by, ordre, completions:formations_completions(count)')
            .order('ordre', { ascending: true })
          if (e2) { toast.error(mapErrorToFrench(e2)); throw e2 }
          rawFormations = (f2 ?? []) as Record<string, unknown>[]
        } else {
          toast.error(mapErrorToFrench(e1))
          throw e1
        }
      } else {
        rawFormations = (f1 ?? []) as Record<string, unknown>[]
      }

      const { count: totalSfActives, error: uError } = await supabase
        .from('users')
        .select('*', { count: 'exact', head: true })
        .eq('role', 'sage_femme')
        .eq('actif', true)
      if (uError) { toast.error(mapErrorToFrench(uError)); throw uError }

      const total = totalSfActives ?? 0
      return rawFormations.map(f => {
        const nbCompletes = ((f.completions as { count: number }[] | undefined)?.[0]?.count) ?? 0
        return {
          id: f.id as string,
          intitule: f.intitule as string,
          description: (f.description as string | null) ?? null,
          date_formation: (f.date_formation as string | null) ?? null,
          created_at: f.created_at as string,
          created_by: (f.created_by as string | null) ?? null,
          lien_drive: hasLienDrive ? ((f.lien_drive as string | null) ?? null) : null,
          ordre: f.ordre as number,
          nbCompletes,
          tauxCompletion: total > 0 ? Math.round((nbCompletes / total) * 100) : 0,
        }
      })
    },
  })
}

export function useFormationDetail(formationId: string | null) {
  return useQuery({
    queryKey: ['formations', 'detail', formationId] as const,
    enabled: !!formationId,
    retry: 0,
    queryFn: async (): Promise<SfCompletionStatus[]> => {
      const { data: allSfs, error: sError } = await supabase
        .from('users')
        .select('id, nom, prenom')
        .eq('role', 'sage_femme')
        .eq('actif', true)
        .order('nom')
      if (sError) { toast.error(mapErrorToFrench(sError)); throw sError }

      const { data: completions, error: cError } = await supabase
        .from('formations_completions')
        .select('sf_id, completed_at')
        .eq('formation_id', formationId!)
      if (cError) { toast.error(mapErrorToFrench(cError)); throw cError }

      const completionMap = new Map(
        (completions ?? []).map(c => [c.sf_id, c.completed_at])
      )

      return (allSfs ?? [])
        .map(sf => ({
          id: sf.id,
          nom: sf.nom,
          prenom: sf.prenom,
          completedAt: completionMap.get(sf.id) ?? null,
        }))
        .sort((a, b) => {
          if (a.completedAt && !b.completedAt) return -1
          if (!a.completedAt && b.completedAt) return 1
          return a.nom.localeCompare(b.nom)
        })
    },
  })
}

export function useCreateFormation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (params: {
      intitule: string
      description?: string
      date_formation?: string
      lien_drive?: string
    }) => {
      const { data: authData } = await supabase.auth.getUser()
      const { error } = await supabase
        .from('formations')
        .insert({
          intitule: params.intitule,
          description: params.description ?? null,
          date_formation: params.date_formation ?? null,
          lien_drive: params.lien_drive ?? null,
          created_by: authData.user?.id ?? null,
        })
      if (error) { toast.error(mapErrorToFrench(error)); throw error }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['formations', 'catalogue'] })
      queryClient.invalidateQueries({ queryKey: ['sf', 'formations'] })
      toast.success('Formation ajoutée au catalogue.')
    },
  })
}

export function useReorderFormation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ordre }: { id: string; ordre: number }) => {
      const { error } = await supabase.from('formations').update({ ordre }).eq('id', id)
      if (error) { toast.error(mapErrorToFrench(error)); throw error }
    },
    onSuccess: () => {
      // Clé large : rafraîchit à la fois le catalogue (admin/coordinatrice) et la liste SF.
      queryClient.invalidateQueries({ queryKey: ['formations'] })
    },
  })
}

export function useDeleteFormation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (formationId: string) => {
      const { error } = await supabase
        .from('formations')
        .delete()
        .eq('id', formationId)
      if (error) { toast.error(mapErrorToFrench(error)); throw error }
    },
    onSuccess: (_data, formationId) => {
      queryClient.invalidateQueries({ queryKey: ['formations', 'catalogue'] })
      queryClient.invalidateQueries({ queryKey: ['formations', 'detail', formationId] })
      queryClient.invalidateQueries({ queryKey: ['sf', 'formations'] })
      toast.success('Formation supprimée du catalogue.')
    },
  })
}
