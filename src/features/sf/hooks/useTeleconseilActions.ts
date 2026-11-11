import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'

// Erreur dont le message est déjà rédigé pour la SF (affiché tel quel, sans mapErrorToFrench).
class MessageSfError extends Error {}

// Échec d'acceptation (2026-10-13) : la SF voyait « Une erreur est survenue. Veuillez
// réessayer. » et réessayait en boucle sur une carte périmée (une SF : 45 essais sur un
// téléconseil déjà remplacé par la coordination). On relit le téléconseil pour lui dire
// pourquoi, et l'appelant recharge la liste.
async function expliquerEchecAcceptation(teleconseilId: string, message: string): Promise<MessageSfError | null> {
  if (message.includes('DEMANDE_DEJA_PRISE')) {
    return new MessageSfError('Une autre sage-femme a déjà accepté cette demande. Votre liste vient d\'être mise à jour.')
  }
  const { data } = await supabase
    .from('teleconseils')
    .select('statut, heure_expiration, heure_action')
    .eq('id', teleconseilId)
    .maybeSingle()
  if (data?.statut === 'accepte') return null // double appui : déjà acceptée, rien à signaler
  const expiree =
    data?.heure_expiration != null &&
    new Date(data.heure_action ?? Date.now()) >= new Date(data.heure_expiration)
  if (expiree) {
    return new MessageSfError('Délai expiré.')
  }
  return new MessageSfError(
    'Cette demande a été modifiée par la coordination. Votre liste vient d\'être mise à jour : acceptez la demande qui s\'affiche maintenant.',
  )
}

async function acceptTeleconseilDirect(teleconseilId: string): Promise<void> {
  const { error } = await supabase.rpc('accept_teleconseil', { p_id: teleconseilId })
  if (error) {
    const explication = await expliquerEchecAcceptation(teleconseilId, error.message ?? '')
    if (explication) throw explication
  }
}

async function refuseTeleconseilDirect(teleconseilId: string): Promise<void> {
  const { error } = await supabase.rpc('refuse_teleconseil', { p_id: teleconseilId })
  if (error) throw new Error('Téléconseil déjà traité ou introuvable')
}

export function useAcceptTeleconseil() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: acceptTeleconseilDirect,
    onSuccess: (_, teleconseilId) => {
      queryClient.invalidateQueries({ queryKey: ['teleconseils'] })
      toast.success('Téléconseil accepté. Vous pouvez maintenant appeler la patiente.')
      navigator.vibrate?.(10)

      // Fire-and-forget : prévient la patiente sur WhatsApp du prénom de la SF qui va
      // l'appeler (même pattern que useAnnulerTeleconseil ci-dessous).
      fetch('/api/whatsapp/notify-dispatch-accepte', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ teleconseil_id: teleconseilId }),
      }).catch((err) => console.error('[useAcceptTeleconseil] notify-dispatch-accepte a échoué', err))
    },
    onError: (error) => {
      queryClient.invalidateQueries({ queryKey: ['teleconseils'] })
      toast.error(error instanceof MessageSfError ? error.message : mapErrorToFrench(error))
    },
  })
}

export function useRefuseTeleconseil() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: refuseTeleconseilDirect,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['teleconseils'] })
      toast.success('Refus enregistré.')
    },
    onError: (error) => {
      toast.error(mapErrorToFrench(error))
    },
  })
}

export type RaisonAnnulation =
  | 'patiente_ne_repond_pas'
  | 'numero_incorrect'
  | 'deja_prise_en_charge'

export function useAnnulerTeleconseil() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, raison }: { id: string; raison: RaisonAnnulation }) => {
      // "Patiente ne répond pas" (Sophietall, 2026-09-17) : ne libère plus la demande tout
      // de suite — elle reste 15 min dans la file de CETTE sage-femme pendant que le bot
      // relance activement la patiente (signaler_patiente_ne_repond_pas, migration 061).
      // Les deux autres motifs gardent le comportement précédent (libération immédiate) :
      // un numéro faux ou une prise en charge ailleurs n'a pas de raison d'attendre.
      const { error } =
        raison === 'patiente_ne_repond_pas'
          ? await supabase.rpc('signaler_patiente_ne_repond_pas', { p_id: id })
          : await supabase.rpc('annuler_teleconseil', { p_id: id, p_raison: raison })
      if (error) throw new Error('Consultation introuvable ou déjà annulée')

      // Prévient la patiente sur WhatsApp qu'on n'a pas réussi à la joindre — sans ça
      // elle n'avait jamais aucune nouvelle (trouvé le 2026-08-16). Fire-and-forget,
      // comme le message post-consultation : ne doit jamais bloquer/faire échouer
      // l'annulation elle-même pour la SF.
      if (raison === 'patiente_ne_repond_pas') {
        fetch('/api/whatsapp/notify-patiente-injoignable', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ teleconseil_id: id }),
        }).catch((err) => console.error('[useAnnulerTeleconseil] notify-patiente-injoignable a échoué', err))
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['teleconseils'] })
      toast.success('Consultation annulée.')
    },
    onError: (error) => {
      toast.error(mapErrorToFrench(error))
    },
  })
}
