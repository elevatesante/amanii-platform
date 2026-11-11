import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'

export interface DispatcherSfInput {
  demandeId: string
  sfId: string
  sfPrenom: string
  sfNom: string
  messagePat: string | null
  ordreDispatch: number
}

export function useDispatcherSf() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      demandeId,
      sfId,
      messagePat,
      ordreDispatch,
    }: DispatcherSfInput) => {
      const heureExpiration = new Date(Date.now() + 15 * 60 * 1000).toISOString()

      const { error: errTele } = await supabase.from('teleconseils').insert({
        demande_id: demandeId,
        sf_id: sfId,
        statut: 'en_attente_sf',
        ordre_dispatch: ordreDispatch,
        heure_expiration: heureExpiration,
        message_patiente: messagePat,
      })

      if (errTele) throw errTele

      const { error: errUpdate } = await supabase
        .from('demandes')
        .update({ sf_assignee_id: sfId, statut: 'en_attente_sf' })
        .eq('id', demandeId)

      if (errUpdate) throw errUpdate
    },
    onSuccess: (_, { sfId, sfPrenom, sfNom, demandeId }) => {
      queryClient.invalidateQueries({ queryKey: ['demandes', 'file-attente'] })
      queryClient.invalidateQueries({ queryKey: ['teleconseils', 'par-demande', demandeId] })
      toast.success(`SF assignée : ${sfPrenom} ${sfNom}.`)

      // Fire-and-forget : notifie la SF assignée (même pattern que useCreerDemande.ts /
      // useReportForm.ts). On ne connaît pas l'id du teleconseil créé ici (pas retourné par
      // la mutation) — le endpoint le retrouve via demande_id + sf_id + statut en_attente_sf.
      fetch('/api/teleconseils/notify-dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ demande_id: demandeId, sf_id: sfId }),
      }).catch((err) => console.error('[useDispatcherSf] notify-dispatch a échoué', err))
    },
    onError: (error) => {
      toast.error(mapErrorToFrench(error))
    },
  })
}
