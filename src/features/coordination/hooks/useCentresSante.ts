import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'
import type { CentreSante } from '../types'

export function useCentresSante() {
  return useQuery({
    queryKey: ['centres', 'liste'] as const,
    retry: 0,
    queryFn: async (): Promise<CentreSante[]> => {
      const { data, error } = await supabase
        .from('centres_sante')
        .select('id, nom, ville, localite, telephone, region, district, pays, actif, created_at, updated_at')
        .eq('actif', true)
        .order('nom')
      if (error) throw error
      return data ?? []
    },
  })
}

export function useCreateCentre() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (params: {
      nom: string
      ville: string
      localite?: string
      telephone?: string
      region?: string
      district?: string
      pays?: string
    }) => {
      const { error } = await supabase
        .from('centres_sante')
        .insert({
          nom: params.nom.trim(),
          ville: params.ville.trim(),
          localite: params.localite?.trim() || null,
          telephone: params.telephone?.trim() || null,
          region: params.region?.trim() || null,
          district: params.district?.trim() || null,
          ...(params.pays?.trim() ? { pays: params.pays.trim() } : {}),
        })
      if (error) { toast.error(mapErrorToFrench(error)); throw error }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['centres', 'liste'] })
      toast.success('Centre ajouté.')
    },
  })
}

export function useUpdateCentre() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (params: {
      id: string
      nom: string
      ville: string
      localite?: string
      telephone?: string
      region?: string
      district?: string
      pays?: string
    }) => {
      const { error } = await supabase
        .from('centres_sante')
        .update({
          nom: params.nom.trim(),
          ville: params.ville.trim(),
          localite: params.localite?.trim() || null,
          telephone: params.telephone?.trim() || null,
          region: params.region?.trim() || null,
          district: params.district?.trim() || null,
          ...(params.pays?.trim() ? { pays: params.pays.trim() } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq('id', params.id)
      if (error) { toast.error(mapErrorToFrench(error)); throw error }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['centres', 'liste'] })
      toast.success('Centre mis à jour.')
    },
  })
}

export function useDeleteCentre() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (centreId: string) => {
      const { error } = await supabase
        .from('centres_sante')
        .delete()
        .eq('id', centreId)
      if (error) { toast.error(mapErrorToFrench(error)); throw error }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['centres', 'liste'] })
      toast.success('Centre supprimé.')
    },
  })
}
