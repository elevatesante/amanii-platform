import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'
import type { NouvelleDemandeFormData } from '../types'

export interface CreerDemandeResult {
  demandeId: string
  identifiantUnique: string
}

function buildTimestamp(timeInput: string): string {
  const today = new Date().toISOString().slice(0, 10)
  return `${today}T${timeInput}:00`
}

export function useCreerDemande() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (formData: NouvelleDemandeFormData): Promise<CreerDemandeResult> => {
      const { data: userData } = await supabase.auth.getUser()
      const userId = userData?.user?.id
      if (!userId) throw new Error('Session expirée. Veuillez vous reconnecter.')

      // Insertion de la demande — reste au statut par défaut 'a_faire' (colonne "À assigner")
      // jusqu'à ce que la coordinatrice choisisse manuellement une SF via le DispatchPanel.
      const { data: nouvelleDemande, error: errDemande } = await supabase
        .from('demandes')
        .insert({
          tel: formData.tel, // @sensitive
          canal: formData.canal,
          heure_arrivee_patiente: buildTimestamp(formData.heure_arrivee_patiente),
          message_patiente: formData.message_patiente || null,
          created_by: userId,
        })
        .select('id, identifiant_unique')
        .single()

      if (errDemande) throw errDemande

      return {
        demandeId: nouvelleDemande.id,
        identifiantUnique: nouvelleDemande.identifiant_unique,
      }
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['demandes', 'file-attente'] })
      toast.success('Demande créée — elle apparaît dans "À assigner".')

      // Fire-and-forget : notifie CC/Admin d'une nouvelle demande. Ne doit jamais bloquer
      // ni faire échouer la création côté coordinatrice (même pattern que
      // src/features/sf/hooks/useReportForm.ts → notify-post-consultation).
      fetch('/api/demandes/notify-new', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ demande_id: result.demandeId }),
      }).catch((err) => console.error('[useCreerDemande] notify-new a échoué', err))
    },
    onError: (error) => {
      toast.error(mapErrorToFrench(error))
    },
  })
}
