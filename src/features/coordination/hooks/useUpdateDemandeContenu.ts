import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'
import type { CanalContact } from '../types'

interface UpdateDemandeContenuInput {
  demandeId: string
  tel: string
  canal: CanalContact
  heureArriveePatiente: string // ISO
  messagePatiente: string
}

// Corrige le contenu d'une demande (tel, canal, heure d'arrivée, motif) après création —
// distinct de useUpdateStatutDemande qui gère le cycle de vie (statut/annulation/dépassement).
export function useUpdateDemandeContenu() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (input: UpdateDemandeContenuInput) => {
      const { error } = await supabase
        .from('demandes')
        .update({
          tel: input.tel,
          canal: input.canal,
          heure_arrivee_patiente: input.heureArriveePatiente,
          message_patiente: input.messagePatiente || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', input.demandeId)

      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['demandes', 'tous'] })
      queryClient.invalidateQueries({ queryKey: ['demandes', 'file-attente'] })
      toast.success('Demande mise à jour.')
    },
    onError: (error) => {
      toast.error(mapErrorToFrench(error))
    },
  })
}
