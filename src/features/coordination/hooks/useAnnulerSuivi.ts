import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'
import type { MotifAnnulation } from '../types'

interface AnnulerSuiviInput {
  suiviId: string
  motifAnnulation: MotifAnnulation
  motifAnnulationAutre: string | null
}

// Ajouté le 2026-08-21 (Sophietall) : les suivis n'avaient jusqu'ici aucune option
// d'annulation, contrairement aux nouvelles demandes — même pattern que
// useUpdateStatutDemande.ts.
export function useAnnulerSuivi() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (input: AnnulerSuiviInput) => {
      const { error } = await supabase
        .from('suivis')
        .update({
          statut: 'annule',
          motif_annulation: input.motifAnnulation,
          motif_annulation_autre: input.motifAnnulationAutre,
          updated_at: new Date().toISOString(),
        })
        .eq('id', input.suiviId)

      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['suivis', 'liste'] })
      queryClient.invalidateQueries({ queryKey: ['demandes', 'file-attente'] })
      toast.success('Suivi annulé.')
    },
    onError: (error: unknown) => {
      toast.error(mapErrorToFrench(error as { message?: string; code?: string }))
    },
  })
}
