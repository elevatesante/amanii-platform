import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'
import { useAuth } from '@/features/auth/hooks/useAuth'

// Données du site vitrine amanii.chat (migration 074) : messages du formulaire de contact,
// abonnées aux notifications et historique des notifications envoyées.

export interface MessageSite {
  id: string
  nom: string
  telephone: string
  email: string | null
  message: string | null
  traite: boolean
  traiteLe: string | null
  createdAt: string
}

export interface NotificationSite {
  id: string
  titre: string
  corps: string
  url: string
  nbDestinataires: number
  nbRecues: number
  createdAt: string
}

const KEY = ['admin', 'site-vitrine'] as const

export function useMessagesSite() {
  return useQuery({
    queryKey: [...KEY, 'messages'],
    queryFn: async (): Promise<MessageSite[]> => {
      const { data, error } = await supabase
        .from('messages_site')
        .select('id, nom, telephone, email, message, traite, traite_le, created_at')
        .order('created_at', { ascending: false })
        .limit(500)
      if (error) throw error
      return (data ?? []).map((m) => ({
        id: m.id,
        nom: m.nom,
        telephone: m.telephone,
        email: m.email,
        message: m.message,
        traite: m.traite,
        traiteLe: m.traite_le,
        createdAt: m.created_at,
      }))
    },
  })
}

export function useMarquerMessageSiteTraite() {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  return useMutation({
    mutationFn: async ({ id, traite }: { id: string; traite: boolean }) => {
      const { error } = await supabase
        .from('messages_site')
        .update({ traite, traite_le: traite ? new Date().toISOString() : null, traite_par: traite ? session?.user.id ?? null : null })
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...KEY, 'messages'] }),
    onError: (error) => toast.error(mapErrorToFrench(error)),
  })
}

export function useNotificationsSite() {
  return useQuery({
    queryKey: [...KEY, 'notifications'],
    queryFn: async () => {
      const [abonnees, historique] = await Promise.all([
        supabase.from('abonnements_push_site').select('id', { count: 'exact', head: true }),
        supabase
          .from('notifications_site')
          .select('id, titre, corps, url, nb_destinataires, nb_recues, created_at')
          .order('created_at', { ascending: false })
          .limit(50),
      ])
      if (abonnees.error) throw abonnees.error
      if (historique.error) throw historique.error
      return {
        nbAbonnees: abonnees.count ?? 0,
        historique: (historique.data ?? []).map((n): NotificationSite => ({
          id: n.id,
          titre: n.titre,
          corps: n.corps,
          url: n.url,
          nbDestinataires: n.nb_destinataires,
          nbRecues: n.nb_recues,
          createdAt: n.created_at,
        })),
      }
    },
  })
}

export function useEnvoyerNotificationSite() {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  return useMutation({
    mutationFn: async (input: { titre: string; corps: string; url: string }) => {
      const reponse = await fetch('/api/site?action=diffuser', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify(input),
      })
      const corps = (await reponse.json().catch(() => ({}))) as { error?: string; recues?: number; destinataires?: number }
      if (!reponse.ok) throw new Error(corps.error ?? 'L’envoi a échoué.')
      return corps
    },
    onSuccess: ({ recues = 0, destinataires = 0 }) => {
      toast.success(`Notification envoyée : reçue par ${recues} téléphone${recues > 1 ? 's' : ''} sur ${destinataires}.`)
      queryClient.invalidateQueries({ queryKey: [...KEY, 'notifications'] })
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'L’envoi a échoué.'),
  })
}
