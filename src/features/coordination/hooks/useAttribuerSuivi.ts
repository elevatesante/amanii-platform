import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'

interface AttribuerSuiviInput {
  suiviId: string
  tel: string // @sensitive
  ancienTeleconseilId: string | null // suivi déjà attribué mais jamais fait : réattribution
  sfId: string
  sfPrenom: string
  sfNom: string
}

export function useAttribuerSuivi() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (input: AttribuerSuiviInput) => {
      // Réattribution (Sophietall, 2026-10-19) : le rappel resté en attente chez la première
      // sage-femme est annulé, sinon il resterait dans sa liste et dans la file d'attente.
      if (input.ancienTeleconseilId) {
        const { data: ancien, error: errAncien } = await supabase
          .from('teleconseils')
          .update({ statut: 'annule' })
          .eq('id', input.ancienTeleconseilId)
          .in('statut', ['a_faire', 'en_attente_sf', 'accepte', 'timeout_sf'])
          .select('demande_id')
        if (errAncien) throw errAncien
        const demandeId = ancien?.[0]?.demande_id
        if (demandeId) {
          const { error: errDemandeAncienne } = await supabase
            .from('demandes')
            .update({
              statut: 'annule',
              motif_annulation: 'autre',
              motif_annulation_autre: 'Suivi réattribué à une autre sage-femme',
              updated_at: new Date().toISOString(),
            })
            .eq('id', demandeId)
            .neq('statut', 'realise')
          if (errDemandeAncienne) throw errDemandeAncienne
        }
      }

      // Step 1 : créer la demande de type 'suivi'
      const { data: nouvelleDemande, error: errDemande } = await supabase
        .from('demandes')
        .insert({
          tel: input.tel, // @sensitive
          type: 'suivi',
          canal: 'whatsapp',
          heure_arrivee_patiente: new Date().toISOString(),
          sf_assignee_id: input.sfId,
          statut: 'en_attente_sf',
        })
        .select('id')
        .single()
      if (errDemande) throw errDemande
      const demandeId: string = nouvelleDemande.id

      // Step 2 : créer le teleconseil
      const heureExpiration = new Date(Date.now() + 15 * 60 * 1000).toISOString()
      const { data: nouveauTeleconseil, error: errTele } = await supabase
        .from('teleconseils')
        .insert({
          demande_id: nouvelleDemande.id,
          sf_id: input.sfId,
          statut: 'en_attente_sf',
          ordre_dispatch: 1,
          heure_expiration: heureExpiration,
          message_patiente: null,
        })
        .select('id')
        .single()
      if (errTele) throw errTele

      // Step 3 : mettre à jour le suivi — teleconseil_id permet à submit_rapport() de
      // clôturer ce suivi (statut 'realise') une fois le rappel effectué par la SF.
      const { data: suiviMaj, error: errSuivi } = await supabase
        .from('suivis')
        .update({
          statut: 'attribue',
          sf_assignee_id: input.sfId,
          teleconseil_id: nouveauTeleconseil.id,
          updated_at: new Date().toISOString(),
        })
        .eq('id', input.suiviId)
        .select('id')
      if (errSuivi) throw errSuivi
      if (!suiviMaj || suiviMaj.length === 0) throw new Error('Suivi introuvable — mise à jour annulée.')

      return { demandeId }
    },
    onSuccess: ({ demandeId }, input) => {
      queryClient.invalidateQueries({ queryKey: ['suivis', 'liste'] })
      queryClient.invalidateQueries({ queryKey: ['demandes', 'file-attente'] })
      toast.success(`Suivi attribué à ${input.sfPrenom} ${input.sfNom}.`)

      // Fire-and-forget : même endpoint que useDispatcherSf.ts (le téléconseil créé ici est
      // retrouvé de la même façon via demande_id + sf_id + statut en_attente_sf). Avant ce
      // correctif, aucune notification n'était envoyée du tout pour un suivi attribué (ni à
      // la SF, ni à la CC/l'admin) — bug remonté par Sophietall le 2026-08-28.
      fetch('/api/teleconseils/notify-dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ demande_id: demandeId, sf_id: input.sfId }),
      }).catch((err) => console.error('[useAttribuerSuivi] notify-dispatch a échoué', err))
    },
    onError: (error: unknown) => {
      toast.error(mapErrorToFrench(error as { message?: string; code?: string }))
    },
  })
}
