import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'
import type { StatutTeleconseil, MotifAnnulation, MotifDepassement } from '../types'

interface UpdateStatutInput {
  demandeId: string
  statut: StatutTeleconseil
  notes: string | null
  motifAnnulation: MotifAnnulation | null
  motifAnnulationAutre: string | null
  justificatifDepassement: MotifDepassement | null
  justificatifDepassementAutre: string | null
}

export function useUpdateStatutDemande() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (input: UpdateStatutInput) => {
      const { error } = await supabase
        .from('demandes')
        .update({
          statut: input.statut,
          notes: input.notes,
          motif_annulation: input.motifAnnulation,
          motif_annulation_autre: input.motifAnnulationAutre,
          justificatif_depassement: input.justificatifDepassement,
          justificatif_depassement_autre: input.justificatifDepassementAutre,
          updated_at: new Date().toISOString(),
        })
        .eq('id', input.demandeId)

      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['demandes', 'tous'] })
      queryClient.invalidateQueries({ queryKey: ['demandes', 'file-attente'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'consultations'] })
      toast.success('Statut mis à jour.')
    },
    onError: (error) => {
      toast.error(mapErrorToFrench(error))
    },
  })
}
