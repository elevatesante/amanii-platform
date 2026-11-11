import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'
import type { TeleconseilStatus } from '@/types/app'

export interface Teleconseil {
  id: string
  demande_id?: string | null
  statut: TeleconseilStatus
  heure_dispatch: string
  heure_expiration: string | null
  action_sf: string | null
  message_patiente: string | null
  demandes: {
    identifiant_unique: string
  } | null
  rapports_conseil: {
    service: string
    motifs: string[]
    resultat: string | null
    age: number | null
    sexe: string | null
    ville: string | null
    duree_appel: number | null
  } | null
  suivi?: InfosSuivi | null
}

// Rappel de suivi : la SF n'a aucun accès à `suivis` (colonne tel @sensitive) — RPC dédiée
// get_infos_suivis (migration 081), uniquement pour ses propres téléconseils.
export interface InfosSuivi {
  date_suivi_suggeree: string | null
  sf_initiale_nom: string | null
  date_consultation: string | null
  service_initial: string | null
  meme_sage: boolean | null
}

async function attacherInfosSuivis(rows: Teleconseil[]): Promise<Teleconseil[]> {
  const ids = rows.filter((r) => !r.rapports_conseil).map((r) => r.id)
  if (ids.length === 0) return rows
  const { data, error } = await supabase.rpc('get_infos_suivis', { p_teleconseil_ids: ids })
  if (error || !data) return rows // RPC absente ou en erreur : la carte s'affiche sans le bandeau suivi
  const map = new Map(
    (data as (InfosSuivi & { teleconseil_id: string })[]).map(({ teleconseil_id, ...infos }) => [teleconseil_id, infos]),
  )
  return rows.map((r) => (map.has(r.id) ? { ...r, suivi: map.get(r.id) } : r))
}

// La SF n'a plus d'accès direct à `rapports_conseil` (migration 092 : l'avis de la personne et
// les commentaires admin y sont stockés) : seules les colonnes affichées sur ses cartes passent
// par la RPC get_rapports_sf, pour ses propres consultations.
async function attacherRapports(rows: Teleconseil[]): Promise<Teleconseil[]> {
  const ids = rows.map((r) => r.id)
  if (ids.length === 0) return rows
  const { data, error } = await supabase.rpc('get_rapports_sf', { p_teleconseil_ids: ids })
  if (error || !data) return rows
  const map = new Map(
    (data as (NonNullable<Teleconseil['rapports_conseil']> & { teleconseil_id: string })[])
      .map(({ teleconseil_id, ...rapport }) => [teleconseil_id, rapport]),
  )
  return rows.map((r) => (map.has(r.id) ? { ...r, rapports_conseil: map.get(r.id)! } : r))
}

export interface TeleconseilProchain {
  id: string
  statut: TeleconseilStatus
  heure_dispatch: string
  demandes: {
    identifiant_unique: string
  } | null
}

// La SF n'a aucun accès RLS direct à `demandes` (colonne tel @sensitive) : l'embed
// PostgREST demandes(identifiant_unique) est toujours bloqué et retourne null. On
// récupère l'identifiant via la RPC dédiée get_identifiants_demandes puis on le
// fusionne dans les lignes, pour garder le même identifiant que côté coordinatrice.
async function attacherIdentifiants<T extends { id: string; demandes: { identifiant_unique: string } | null }>(
  rows: T[],
): Promise<T[]> {
  const ids = rows.map((r) => r.id)
  if (ids.length === 0) return rows

  const { data: identifiants } = await supabase.rpc('get_identifiants_demandes', {
    p_teleconseil_ids: ids,
  })
  const map = new Map(
    ((identifiants ?? []) as { teleconseil_id: string; identifiant_unique: string }[]).map(
      (i) => [i.teleconseil_id, i.identifiant_unique],
    ),
  )

  return rows.map((r) => ({
    ...r,
    demandes: map.has(r.id) ? { identifiant_unique: map.get(r.id)! } : r.demandes,
  }))
}

export function useTeleconseils() {
  const { session } = useAuth()
  const sfId = session?.user.id

  return useQuery({
    queryKey: ['teleconseils', 'liste', { sfId }] as const,
    queryFn: async (): Promise<Teleconseil[]> => {
      if (!sfId) return []

      const { data, error } = await supabase
        .from('teleconseils')
        .select(`
          id,
          demande_id,
          statut,
          heure_dispatch,
          heure_expiration,
          action_sf,
          message_patiente,
          demandes(identifiant_unique)
        `)
        .eq('sf_id', sfId)
        .order('heure_dispatch', { ascending: false })

      if (error) {
        toast.error(mapErrorToFrench(error))
        return []
      }

      const lignes = ((data ?? []) as unknown as Teleconseil[]).map((r) => ({ ...r, rapports_conseil: null }))
      return attacherInfosSuivis(await attacherRapports(await attacherIdentifiants(lignes)))
    },
    enabled: !!sfId,
    retry: 0,
    // Filet de sécurité (2026-10-13) : le temps réel seul ne suffit pas sur mobile (connexion
    // coupée en arrière-plan / mauvais réseau → carte périmée, acceptation impossible).
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  })
}

export function useTeleconseilTel(teleconseilId: string | undefined, statut: TeleconseilStatus | undefined) {
  return useQuery({
    queryKey: ['teleconseil-tel', { teleconseilId }] as const,
    queryFn: async (): Promise<string | null> => {
      if (!teleconseilId) return null

      // @sensitive — accès au numéro patiente via RPC SECURITY DEFINER (masquage géré côté DB)
      const { data, error } = await supabase.rpc('get_teleconseil_tel', { p_id: teleconseilId })
      if (error) return null
      return (data as string | null) ?? null
    },
    // Les cartes de démonstration (id préfixé "mock-") n'existent pas en base :
    // ne jamais les envoyer au RPC (échec 400 "invalid input syntax for type uuid").
    enabled: !!teleconseilId && statut === 'accepte' && !teleconseilId.startsWith('mock-'),
    retry: 0,
  })
}

// Hook minimal pour le dashboard Accueil (Story 2.1) — NE PAS MODIFIER
export function useProchainTeleconseil() {
  const { session } = useAuth()
  const sfId = session?.user.id

  return useQuery({
    queryKey: ['teleconseils', 'prochain', { sfId }] as const,
    queryFn: async (): Promise<TeleconseilProchain | null> => {
      if (!sfId) return null

      const todayStart = new Date()
      todayStart.setHours(0, 0, 0, 0)

      const { data, error } = await supabase
        .from('teleconseils')
        .select('id, statut, heure_dispatch, demandes(identifiant_unique)')
        .eq('sf_id', sfId)
        .in('statut', ['en_attente_sf', 'accepte'])
        .gte('heure_dispatch', todayStart.toISOString())
        .order('heure_dispatch', { ascending: true })
        .limit(1)
        .maybeSingle()

      if (error) {
        toast.error(mapErrorToFrench(error))
        return null
      }
      if (!data) return null

      const [withIdentifiant] = await attacherIdentifiants([data as unknown as TeleconseilProchain])
      return withIdentifiant
    },
    enabled: !!sfId,
    retry: 0,
  })
}
