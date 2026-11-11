import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { toast } from '@/components/ui'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { extraireMotsCles } from '@/lib/motsCles'
import { useAuth } from '@/features/auth/hooks/useAuth'
import type { AdminWhatsappConversation, AdminWhatsappStats, StatutConversationWhatsapp, WhatsappMessage } from '@/features/admin/types'

const QUERY_KEY = ['admin', 'whatsapp-conversations'] as const

// La relation demande:demandes(...) est typée en tableau par les types générés Supabase
// (pas de FK unique déclarée côté schéma), même si demande_id référence une seule ligne en
// pratique — on tolère donc les deux formes (objet ou tableau à un élément) sans risquer une
// erreur d'exécution si le schéma généré change.
function extraireChampDemande(demande: unknown, champ: 'identifiant_unique' | 'statut' | 'created_at'): string | null {
  const row = Array.isArray(demande) ? demande[0] : demande
  if (!row || typeof row !== 'object' || !(champ in row)) return null
  const valeur = (row as Record<string, unknown>)[champ]
  return typeof valeur === 'string' ? valeur : null
}

// Vue sur les conversations du bot d'accueil WhatsApp (Claude) — alimentée par
// api/whatsapp/webhook.ts côté serveur. La prise en main (statut/assignation) s'écrit
// directement depuis le client (RLS admin+coordinatrice, migration 041) ; l'envoi
// effectif d'un message manuel passe par api/whatsapp/manual-reply.ts (secrets Twilio
// server-only).
export function useAdminWhatsappConversations() {
  return useQuery({
    queryKey: QUERY_KEY,
    staleTime: 15_000,
    retry: 0,
    refetchOnWindowFocus: false,
    refetchInterval: 20_000, // pour voir arriver les messages entrants sans recharger
    queryFn: async (): Promise<AdminWhatsappConversation[]> => {
      const [{ data, error }, { data: aVerifier }] = await Promise.all([
        supabase
          .from('whatsapp_conversations')
          // « * » plutôt qu'une liste : les heures d'entrée dans « À traiter » (migration 093) sont
          // lues si elles existent, sans casser la page si la migration n'est pas encore appliquée.
          .select('*, demande:demandes(identifiant_unique, statut, created_at)')
          .order('updated_at', { ascending: false })
          .limit(500),
        // « Paiement à vérifier » affiché sur la conversation (Sophietall, 2026-10-22).
        supabase.from('paiements_patientes').select('id, tel, montant, tel_paiement, created_at').eq('statut', 'a_verifier'),
      ])
      const paiementsParTel = new Map((aVerifier ?? []).map(p => [p.tel as string, {
        id: p.id as string,
        montant: p.montant as number,
        telPaiement: p.tel_paiement as string | null,
        creeLe: p.created_at as string | null,
      }]))

      if (error) {
        toast.error(mapErrorToFrench(error))
        throw error
      }

      return (data ?? []).map(row => ({
        tel: row.tel as string,
        messages: (row.messages ?? []) as WhatsappMessage[],
        demandeId: row.demande_id as string | null,
        demandeIdentifiant: extraireChampDemande(row.demande, 'identifiant_unique'),
        demandeStatut: extraireChampDemande(row.demande, 'statut'),
        paiementAVerifier: paiementsParTel.has(row.tel as string),
        paiement: paiementsParTel.get(row.tel as string) ?? null,
        statut: row.statut as StatutConversationWhatsapp,
        assigneeId: row.assignee_id as string | null,
        assignedAt: row.assigned_at as string | null,
        updatedAt: row.updated_at as string,
        createdAt: row.created_at as string,
        aPrendreEnChargeAt: (row as Record<string, unknown>).a_prendre_en_charge_at as string | null | undefined,
        attenteDepuis: (row as Record<string, unknown>).attente_depuis as string | null | undefined,
        demandeCreeeLe: extraireChampDemande(row.demande, 'created_at'),
      }))
    },
  })
}

export function usePrendreLaMain() {
  const queryClient = useQueryClient()
  const { session } = useAuth()

  return useMutation({
    // N'écrase la ligne que si elle est encore "bot"/"a_prendre_en_charge" — évite que
    // deux personnes qui cliquent en même temps s'écrasent silencieusement l'une l'autre
    // (trouvé lors de la revue du 2026-08-16). `.select()` renvoie les lignes vraiment
    // modifiées : un tableau vide veut dire que quelqu'un d'autre a pris la main juste avant.
    mutationFn: async (tel: string) => {
      const { data, error } = await supabase
        .from('whatsapp_conversations')
        .update({
          statut: 'assignee',
          assignee_id: session?.user.id,
          assigned_at: new Date().toISOString(),
          notifie_a_prendre_en_charge_at: null,
        })
        .eq('tel', tel)
        .in('statut', ['bot', 'a_prendre_en_charge'])
        .select('tel')
      if (error) throw error
      if (!data || data.length === 0) throw new Error('Déjà prise en main par quelqu\'un d\'autre — actualise la page.')
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
    onError: (error) => toast.error(error instanceof Error ? error.message : mapErrorToFrench(error as { message?: string })),
  })
}

// Rendre la main ne fait plus un simple update de statut côté client (bug du
// 2026-09-17 : si la patiente avait écrit pendant la prise en main, ce message restait
// sans réponse indéfiniment — rien ne relançait jamais le bot tant qu'elle n'envoyait
// pas un nouveau message). Passe désormais par le serveur, qui relance immédiatement un
// tour Claude si un message de la patiente est resté sans réponse.
export function useRendreAuBot() {
  const queryClient = useQueryClient()
  const { session } = useAuth()

  return useMutation({
    mutationFn: async (tel: string) => {
      const res = await fetch('/api/whatsapp/rendre-la-main', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({ tel }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || "La main n'a pas pu être rendue.")
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
    onError: (error) => toast.error(error instanceof Error ? error.message : mapErrorToFrench(error as { message?: string })),
  })
}

// Sortir une conversation de « À traiter » sans la prendre en main : le bot reste en charge,
// il ne réécrit pas à la patiente.
export function useMarquerTraitee() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (tel: string) => {
      const { data, error } = await supabase
        .from('whatsapp_conversations')
        .update({ statut: 'bot', notifie_a_prendre_en_charge_at: null })
        .eq('tel', tel)
        .eq('statut', 'a_prendre_en_charge')
        .select('tel')
      if (error) throw error
      // Aucune ligne modifiée (Sophietall, 2026-11-05, ••95 : « impossible de mettre c'est
      // traité ») : l'appli affichait quand même « C'est noté ». On le dit, et on recharge.
      if (!data || data.length === 0) {
        queryClient.invalidateQueries({ queryKey: QUERY_KEY })
        throw new Error("Pas pu marquer cette conversation : son état a changé entre-temps. La liste vient d'être rechargée, réessaie.")
      }
    },
    onSuccess: () => {
      toast.success('C\'est noté : la conversation sort de « À traiter ».')
      queryClient.invalidateQueries({ queryKey: QUERY_KEY })
      queryClient.invalidateQueries({ queryKey: ['compteurs-a-faire'] })
    },
    onError: (error) => toast.error(error instanceof Error && error.message.startsWith('Pas pu') ? error.message : mapErrorToFrench(error as { message?: string })),
  })
}

export function useTerminerConversation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (tel: string) => {
      const { error } = await supabase.from('whatsapp_conversations').update({ statut: 'terminee' }).eq('tel', tel)
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
    onError: (error) => toast.error(mapErrorToFrench(error as { message?: string })),
  })
}

interface UseAdminWhatsappStatsParams {
  dateDebut: string | null // ISO, filtre sur la date de début de conversation
  dateFin: string | null
}

function texteMessage(m: WhatsappMessage): string {
  if (typeof m.content === 'string') return m.content
  return m.content.filter(b => b.type === 'text' && b.text).map(b => b.text).join(' ')
}

// Combine les conversations encore en base (mots-clés calculés à la volée) et celles
// déjà archivées (mots-clés figés à l'archivage, contenu brut supprimé) — une
// conversation active a moins de 5 jours (rétention), donc pour toute période > 5 jours
// il faut obligatoirement piocher aussi dans l'archive anonymisée.
export function useAdminWhatsappStats({ dateDebut, dateFin }: UseAdminWhatsappStatsParams) {
  return useQuery({
    queryKey: ['admin', 'whatsapp-stats', { dateDebut, dateFin }] as const,
    staleTime: 30_000,
    retry: 0,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<AdminWhatsappStats> => {
      let liveQuery = supabase
        .from('whatsapp_conversations')
        .select('messages, demande_id, paiement_patiente_id, statut, created_at, updated_at')
        .limit(1000)
      if (dateDebut) liveQuery = liveQuery.gte('created_at', dateDebut)
      if (dateFin) liveQuery = liveQuery.lte('created_at', dateFin)

      let archiveQuery = supabase
        .from('whatsapp_conversations_archive')
        .select('nb_messages, demande_id, statut_final, conversation_debut, conversation_fin, mots_cles')
        .limit(2000)
      if (dateDebut) archiveQuery = archiveQuery.gte('conversation_debut', dateDebut)
      if (dateFin) archiveQuery = archiveQuery.lte('conversation_debut', dateFin)

      const [{ data: live, error: liveError }, { data: archive, error: archiveError }] = await Promise.all([
        liveQuery,
        archiveQuery,
      ])
      if (liveError) toast.error(mapErrorToFrench(liveError))
      if (archiveError) toast.error(mapErrorToFrench(archiveError))

      const liveRows = live ?? []
      const archiveRows = archive ?? []

      const total = liveRows.length + archiveRows.length
      const avecDemande =
        liveRows.filter(r => r.demande_id || r.paiement_patiente_id).length +
        archiveRows.filter(r => r.demande_id).length
      const aPrendreEnCharge = liveRows.filter(r => r.statut === 'a_prendre_en_charge').length

      const durees: number[] = []
      for (const r of liveRows) {
        const ms = new Date(r.updated_at as string).getTime() - new Date(r.created_at as string).getTime()
        if (ms > 0) durees.push(ms / 60000)
      }
      for (const r of archiveRows) {
        const ms = new Date(r.conversation_fin as string).getTime() - new Date(r.conversation_debut as string).getTime()
        if (ms > 0) durees.push(ms / 60000)
      }
      const dureeMoyenneMin = durees.length > 0 ? durees.reduce((a, b) => a + b, 0) / durees.length : null

      const motsFreq = new Map<string, number>()
      for (const r of liveRows) {
        const messages = (r.messages ?? []) as WhatsappMessage[]
        const mots = extraireMotsCles(messages.filter(m => m.role === 'user').map(texteMessage))
        for (const mot of mots) motsFreq.set(mot, (motsFreq.get(mot) ?? 0) + 1)
      }
      for (const r of archiveRows) {
        for (const mot of (r.mots_cles ?? []) as string[]) motsFreq.set(mot, (motsFreq.get(mot) ?? 0) + 1)
      }
      const motsCles = [...motsFreq.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 25)
        .map(([mot, freq]) => ({ mot, freq }))

      return {
        totalConversations: total,
        avecDemande,
        tauxConversion: total > 0 ? Math.round((avecDemande / total) * 100) : 0,
        dureeMoyenneMin,
        aPrendreEnCharge,
        motsCles,
      }
    },
  })
}

export function useEnvoyerReponseManuelle() {
  const queryClient = useQueryClient()
  const { session } = useAuth()

  return useMutation({
    mutationFn: async ({ tel, texte }: { tel: string; texte: string }) => {
      const res = await fetch('/api/whatsapp/manual-reply', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({ tel, texte }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || "L'envoi a échoué.")
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
    onError: (error) => toast.error(error instanceof Error ? error.message : "L'envoi a échoué."),
  })
}

// Vocal enregistré dans l'appli, envoyé à la patiente sur WhatsApp (Sophietall, 2026-11-05).
export function useEnvoyerVocal() {
  const queryClient = useQueryClient()
  const { session } = useAuth()

  return useMutation({
    mutationFn: async ({ tel, blob, contentType, dureeS }: { tel: string; blob: Blob; contentType: string; dureeS: number }) => {
      const octets = new Uint8Array(await blob.arrayBuffer())
      let binaire = ''
      for (let i = 0; i < octets.length; i += 0x8000) binaire += String.fromCharCode(...octets.subarray(i, i + 0x8000))
      const res = await fetch('/api/whatsapp/manual-reply', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({ tel, audio: btoa(binaire), contentType, dureeS }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || "Le vocal n'est pas parti.")
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
    onError: (error) => toast.error(error instanceof Error ? error.message : "Le vocal n'est pas parti."),
  })
}
