import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'

export interface ReattributionInput {
  demandeId: string
}

// Un refus ou une non-réponse SF ne réattribue plus automatiquement à une autre SF
// (celle-ci n'a pas donné son accord) : la demande retourne dans « À assigner »
// pour attribution manuelle par la coordonnatrice.
export function useReattributionAuto() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ demandeId }: ReattributionInput) => {
      // Marquer le teleconseil in-flight en timeout, s'il est encore en_attente_sf
      // (un refus explicite est déjà passé à timeout_sf/action_sf='refuse' par le RPC SF)
      const { data: existants, error: errFind } = await supabase
        .from('teleconseils')
        .select('id')
        .eq('demande_id', demandeId)
        .eq('statut', 'en_attente_sf')
      if (errFind) throw errFind

      const inFlight = existants?.[0]
      if (inFlight) {
        const { error: errTimeout } = await supabase
          .from('teleconseils')
          .update({
            statut: 'timeout_sf',
            action_sf: 'timeout',
            heure_action: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', inFlight.id)
          .eq('statut', 'en_attente_sf')
        if (errTimeout) throw errTimeout
      }

      const { error: errUpdate } = await supabase
        .from('demandes')
        .update({ sf_assignee_id: null, statut: 'a_faire' })
        .eq('id', demandeId)
      if (errUpdate) throw errUpdate
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['demandes', 'file-attente'] })
      queryClient.invalidateQueries({
        queryKey: ['teleconseils', 'par-demande', variables.demandeId],
      })
    },
    onError: (error) => {
      toast.error(mapErrorToFrench(error))
    },
  })
}

export function useArreterDispatch() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      demandeId,
      teleconseilId,
      teleconseilStatut,
    }: {
      demandeId: string
      teleconseilId: string | undefined
      // Statut actuel du teleconseil ciblé — détermine comment le clore proprement :
      // 'accepte' (la SF avait déjà pris la patiente) => annulé, sinon => sans réponse.
      teleconseilStatut?: 'en_attente_sf' | 'accepte'
    }) => {
      if (teleconseilId) {
        if (teleconseilStatut === 'accepte') {
          const { error: errAnnule } = await supabase
            .from('teleconseils')
            .update({
              statut: 'annule',
              action_sf: 'annule_cc',
              heure_action: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq('id', teleconseilId)
            .eq('statut', 'accepte')
          if (errAnnule) throw errAnnule
        } else {
          const { error: errTimeout } = await supabase
            .from('teleconseils')
            .update({
              statut: 'timeout_sf',
              action_sf: 'timeout',
              heure_action: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq('id', teleconseilId)
            .eq('statut', 'en_attente_sf')
          if (errTimeout) throw errTimeout
        }
      }

      const { error } = await supabase
        .from('demandes')
        .update({ sf_assignee_id: null, statut: 'a_faire' })
        .eq('id', demandeId)
      if (error) throw error
    },
    onSuccess: (_, { demandeId }) => {
      queryClient.invalidateQueries({ queryKey: ['demandes', 'file-attente'] })
      queryClient.invalidateQueries({ queryKey: ['teleconseils', 'par-demande', demandeId] })
    },
    onError: (error) => {
      toast.error(mapErrorToFrench(error))
    },
  })
}
