import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { startOfWeek, endOfWeek, format } from 'date-fns'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'
import type { SageFemme, SfFormation, SfGainMois } from '../types'

// 3.1 Liste tous les profils SF
export function useSagesFemmes() {
  return useQuery({
    queryKey: ['sf', 'tous'] as const,
    retry: 0,
    queryFn: async (): Promise<SageFemme[]> => {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 6000)
      try {
        const { data, error } = await supabase
          .from('users')
          .select('id, nom, prenom, diplome, contact, langues, actif, indisponible, created_at')
          .eq('role', 'sage_femme')
          .order('nom')
          .abortSignal(controller.signal)
        if (error) { toast.error(mapErrorToFrench(error)); throw error }
        return (data ?? []) as SageFemme[]
      } finally {
        clearTimeout(timeoutId)
      }
    },
  })
}

// 3.2 Formations avec statut de complétion pour une SF
export function useSfFormations(sfId: string | null) {
  return useQuery({
    queryKey: ['sf', 'formations', sfId] as const,
    enabled: !!sfId,
    retry: 0,
    queryFn: async (): Promise<SfFormation[]> => {
      const { data, error } = await supabase
        .from('formations')
        .select(`
          id, intitule, date_formation,
          completions:formations_completions!formation_id(sf_id, completed_at)
        `)
        .order('date_formation', { ascending: false, nullsFirst: false })
      if (error) { toast.error(mapErrorToFrench(error)); throw error }
      return (data ?? []).map(f => {
        const completion = (f.completions as { sf_id: string; completed_at: string }[])
          .find(c => c.sf_id === sfId)
        return {
          id: f.id,
          intitule: f.intitule,
          date_formation: f.date_formation,
          completedAt: completion?.completed_at ?? null,
        }
      })
    },
  })
}

// 3.3 Historique des gains par mois pour une SF
export function useSfGains(sfId: string | null) {
  return useQuery({
    queryKey: ['sf', 'gains', sfId] as const,
    enabled: !!sfId,
    retry: 0,
    queryFn: async (): Promise<SfGainMois[]> => {
      const { data: gainsData, error: gainsError } = await supabase
        .from('gains')
        .select('montant, mois')
        .eq('sf_id', sfId)
        .order('mois', { ascending: false })
      if (gainsError) { toast.error(mapErrorToFrench(gainsError)); throw gainsError }

      const byMois: Record<string, number> = {}
      for (const g of gainsData ?? []) {
        byMois[g.mois] = (byMois[g.mois] ?? 0) + g.montant
      }

      return Object.entries(byMois).map(([mois, totalDu]) => ({
        mois,
        totalDu,
        totalVerse: 0,
      }))
    },
  })
}

// 3.4 Disponibilités de la semaine courante pour une SF
export function useSfDispoSemaine(sfId: string | null) {
  const weekStart = format(startOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-MM-dd')
  return useQuery({
    queryKey: ['sf', 'dispos-semaine', sfId, weekStart] as const,
    enabled: !!sfId,
    retry: 0,
    queryFn: async () => {
      const now = new Date()
      const debut = format(startOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd')
      const fin   = format(endOfWeek(now,   { weekStartsOn: 1 }), 'yyyy-MM-dd')
      const { data, error } = await supabase
        .from('disponibilites')
        .select('date, creneau, verrouille')
        .eq('sf_id', sfId)
        .gte('date', debut)
        .lte('date', fin)
      if (error) { toast.error(mapErrorToFrench(error)); throw error }
      return data ?? []
    },
  })
}

// 3.5 Mutation : créer un profil SF via RPC create_sf_user
export function useCreateSf() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (params: { nom: string; prenom: string; telephone: string; diplome?: string }) => {
      const { data, error } = await supabase.rpc('create_sf_user', {
        p_nom:       params.nom,
        p_prenom:    params.prenom,
        p_telephone: params.telephone,
        p_diplome:   params.diplome ?? null,
      })
      if (error) { toast.error(mapErrorToFrench(error)); throw error }
      return data as { id: string; telephone: string; pin: string }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sf', 'tous'] })
      queryClient.invalidateQueries({ queryKey: ['sf', 'disponibles'] })
    },
  })
}

// Nouveau code de connexion pour une SF qui a oublié le sien (Sophietall, 2026-11-02,
// migration 091) : tiré au hasard par le serveur, renvoyé une seule fois pour être transmis.
export function useNouveauCodeSf() {
  return useMutation({
    mutationFn: async (sfId: string) => {
      const { data, error } = await supabase.rpc('nouveau_code_sf', { p_user_id: sfId })
      if (error) { toast.error(mapErrorToFrench(error)); throw error }
      return data as string
    },
  })
}

// 3.6 Mutation : mettre à jour un profil SF via UPDATE direct (RLS users_cc_update_sf)
export function useUpdateSf() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (params: { id: string; nom: string; prenom: string; diplome: string | null; contact: string | null; langues: string | null }) => {
      const { error } = await supabase
        .from('users')
        .update({ nom: params.nom, prenom: params.prenom, diplome: params.diplome, contact: params.contact, langues: params.langues, updated_at: new Date().toISOString() })
        .eq('id', params.id)
        .eq('role', 'sage_femme')
      if (error) { toast.error(mapErrorToFrench(error)); throw error }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sf', 'tous'] })
      toast.success('Profil mis à jour.')
    },
  })
}

// 3.7 Mutation : désactiver une SF via RPC deactivate_sf_user
export function useDeactivateSf() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (sfId: string) => {
      const { error } = await supabase.rpc('deactivate_sf_user', { p_user_id: sfId })
      if (error) { toast.error(mapErrorToFrench(error)); throw error }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sf', 'tous'] })
      queryClient.invalidateQueries({ queryKey: ['sf', 'disponibles'] })
      toast.success('Sage-femme désactivée. Son accès est révoqué.')
    },
  })
}

// 3.8 Mutation : réactiver une SF via RPC reactivate_sf_user
export function useReactivateSf() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (sfId: string) => {
      const { error } = await supabase.rpc('reactivate_sf_user', { p_user_id: sfId })
      if (error) { toast.error(mapErrorToFrench(error)); throw error }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sf', 'tous'] })
      queryClient.invalidateQueries({ queryKey: ['sf', 'disponibles'] })
      toast.success('Sage-femme réactivée. Elle peut se reconnecter.')
    },
  })
}

// 3.9 Mutation : supprimer définitivement une SF via RPC delete_sf_user
// N'aboutit que si la SF n'a aucun historique (téléconseils, rapports, gains, paiements,
// formations, demandes/suivis assignés) — sinon utiliser useDeactivateSf à la place.
function mapDeleteSfError(message: string): string {
  if (message.includes('SF_A_DE_L_HISTORIQUE'))
    return 'Impossible de supprimer : cette sage-femme a déjà des téléconseils, paiements ou formations enregistrés. Désactivez-la à la place pour révoquer son accès tout en gardant son historique.'
  if (message.includes('UNAUTHORIZED')) return 'Action non autorisée.'
  if (message.includes('NOT_SF')) return 'Ce profil n\'est pas une sage-femme.'
  return message || 'Erreur lors de la suppression du profil.'
}

export function useDeleteSf() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (sfId: string) => {
      const { error } = await supabase.rpc('delete_sf_user', { p_user_id: sfId })
      if (error) throw new Error(mapDeleteSfError(error.message))
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sf', 'tous'] })
      queryClient.invalidateQueries({ queryKey: ['sf', 'disponibles'] })
      toast.success('Profil sage-femme supprimé.')
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Erreur lors de la suppression du profil.')
    },
  })
}
