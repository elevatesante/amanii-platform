import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { toast } from '@/components/ui'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { useAuth } from '@/features/auth/hooks/useAuth'

// Paiements Wave par lien fixe, vérifiés à la main (migration 067) : la patiente dit au bot
// qu'elle a payé, la coordinatrice ou l'admin retrouve le paiement dans Wave Business et
// valide — ce qui crée la demande et prévient la patiente sur WhatsApp.

export interface PaiementAVerifier {
  id: string
  tel: string
  telPaiement: string | null
  service: 'conseil' | 'ecoute' | 'echange' | 'cycle_1_mois' | 'cycle_3_mois'
  montant: number
  tarif: 'normal' | 'carte_jeune'
  motif: string | null
  statut: 'en_attente' | 'a_verifier'
  createdAt: string
  declarePayeAt: string | null
}

const KEY = ['paiements-a-verifier'] as const

export function usePaiementsAVerifier() {
  return useQuery({
    queryKey: KEY,
    refetchInterval: 30_000,
    queryFn: async (): Promise<PaiementAVerifier[]> => {
      // Liens envoyés depuis moins de 48 h mais pas encore déclarés payés : affichés à part,
      // au cas où la patiente oublie d'écrire « c'est payé » après avoir payé.
      const depuis = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString()
      const { data, error } = await supabase
        .from('paiements_patientes')
        .select('id, tel, tel_paiement, service, montant, tarif, motif, statut, created_at, declare_paye_at')
        .or(`statut.eq.a_verifier,and(statut.eq.en_attente,created_at.gte.${depuis})`)
        .order('created_at', { ascending: false })
      if (error) throw new Error(mapErrorToFrench(error))
      return (data ?? []).map((p) => ({
        id: p.id,
        tel: p.tel,
        telPaiement: p.tel_paiement,
        service: p.service,
        montant: p.montant,
        tarif: p.tarif,
        motif: p.motif,
        statut: p.statut,
        createdAt: p.created_at,
        declarePayeAt: p.declare_paye_at,
      }))
    },
  })
}

export function useValiderPaiement() {
  const queryClient = useQueryClient()
  const { session } = useAuth()

  return useMutation({
    mutationFn: async ({ id, recu }: { id: string; recu: boolean }) => {
      const { error } = await supabase.rpc('valider_paiement_manuel', { p_paiement_id: id, p_recu: recu })
      if (error) throw new Error(mapErrorToFrench(error))
      // Message WhatsApp à la patiente, côté serveur (accès Twilio).
      await fetch('/api/demandes/notify-new', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify({ paiement_id: id }),
      }).catch((err) => console.error('[useValiderPaiement] message patiente non envoyé', err))
    },
    onSuccess: (_data, { recu }) => {
      toast.success(recu
        ? 'Paiement validé : la demande est dans la file d’attente et la patiente est prévenue.'
        : 'Paiement refusé : la patiente est prévenue et peut redéclarer son paiement.')
      queryClient.invalidateQueries({ queryKey: KEY })
      queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp-conversations'] })
      queryClient.invalidateQueries({ queryKey: ['compteurs-a-faire'] })
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'La validation a échoué.'),
  })
}
