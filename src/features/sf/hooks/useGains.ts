import { useQuery } from '@tanstack/react-query'
import { format, startOfMonth } from 'date-fns'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'

export interface TcGain {
  teleconseil_id: string
  heure_dispatch: string | null
  identifiant_unique: string | null
  montant: number
}

export interface MoisGains {
  mois: string
  montant_total_du: number
  nb_teleconseils: number
  verse: number
  en_attente: number
  derniere_date_paiement: string | null
  teleconseils: TcGain[]
}

export interface GainsData {
  mois_courant: MoisGains | null
  historique: MoisGains[]
}

export function useGains() {
  const { session } = useAuth()
  const sfId = session?.user.id

  return useQuery({
    queryKey: ['gains', { sfId }] as const,
    queryFn: async (): Promise<GainsData> => {
      if (!sfId) return { mois_courant: null, historique: [] }

      const currentMois = format(startOfMonth(new Date()), 'yyyy-MM-dd')

      const { data: gainsData, error: gainsError } = await supabase
        .from('gains')
        .select('montant, mois, teleconseil_id, teleconseils ( heure_dispatch )')
        .eq('sf_id', sfId)
        .order('mois', { ascending: false })
      if (gainsError) {
        toast.error(mapErrorToFrench(gainsError))
        return { mois_courant: null, historique: [] }
      }

      // La SF n'a aucun accès RLS direct à `demandes` (colonne tel @sensitive) :
      // l'identifiant_unique passe par la RPC dédiée plutôt que par un embed PostgREST.
      const teleconseilIds = (gainsData ?? []).map((g) => g.teleconseil_id as string)
      const { data: identifiantsData } = await supabase.rpc('get_identifiants_demandes', {
        p_teleconseil_ids: teleconseilIds,
      })
      const identifiantParTeleconseil = new Map(
        ((identifiantsData ?? []) as { teleconseil_id: string; identifiant_unique: string }[]).map(
          (i) => [i.teleconseil_id, i.identifiant_unique],
        ),
      )

      const { data: paiementsRaw, error: paiementsError } = await supabase
        .from('paiements')
        .select('montant, mois, statut, date_paiement')
        .eq('sf_id', sfId)
        .order('mois', { ascending: false })
      if (paiementsError) {
        toast.error(mapErrorToFrench(paiementsError))
      }
      const paiementsData = paiementsError ? [] : paiementsRaw

      const gainsByMois = new Map<string, { total: number; tcs: TcGain[] }>()
      for (const g of gainsData ?? []) {
        const moisKey = g.mois as string
        const current = gainsByMois.get(moisKey) ?? { total: 0, tcs: [] }
        const tcRaw = (g as Record<string, unknown>).teleconseils as {
          heure_dispatch: string | null
        } | null
        const teleconseilId = g.teleconseil_id as string
        gainsByMois.set(moisKey, {
          total: current.total + (g.montant as number),
          tcs: [
            ...current.tcs,
            {
              teleconseil_id: teleconseilId,
              heure_dispatch: tcRaw?.heure_dispatch ?? null,
              identifiant_unique: identifiantParTeleconseil.get(teleconseilId) ?? null,
              montant: g.montant as number,
            },
          ],
        })
      }

      const paiementsByMois = new Map<string, { verse: number; en_attente: number; derniere_date: string | null }>()
      for (const p of paiementsData ?? []) {
        const moisKey = p.mois as string
        const current = paiementsByMois.get(moisKey) ?? { verse: 0, en_attente: 0, derniere_date: null }
        const montant = p.montant as number
        const statut = p.statut as string
        const datePaiement = p.date_paiement as string | null
        paiementsByMois.set(moisKey, {
          verse: statut === 'paye' ? current.verse + montant : current.verse,
          en_attente: statut === 'en_attente' ? current.en_attente + montant : current.en_attente,
          derniere_date:
            statut === 'paye' && datePaiement !== null
              ? current.derniere_date == null || datePaiement > current.derniere_date
                ? datePaiement
                : current.derniere_date
              : current.derniere_date,
        })
      }

      const allMois = [
        ...new Set([
          ...(gainsData ?? []).map((g) => g.mois as string),
          ...(paiementsData ?? []).map((p) => p.mois as string),
        ]),
      ].sort((a, b) => b.localeCompare(a))

      const allMoisGains: MoisGains[] = allMois.map((mois) => {
        const g = gainsByMois.get(mois) ?? { total: 0, tcs: [] }
        const p = paiementsByMois.get(mois) ?? { verse: 0, en_attente: 0, derniere_date: null }
        const tcs = [...g.tcs].sort((a, b) => {
          if (!a.heure_dispatch && !b.heure_dispatch) return 0
          if (!a.heure_dispatch) return 1
          if (!b.heure_dispatch) return -1
          return b.heure_dispatch.localeCompare(a.heure_dispatch)
        })
        return {
          mois,
          montant_total_du: g.total,
          nb_teleconseils: g.tcs.length,
          teleconseils: tcs,
          verse: p.verse,
          en_attente: p.en_attente,
          derniere_date_paiement: p.derniere_date,
        }
      })

      const mois_courant = allMoisGains.find((m) => m.mois === currentMois) ?? null
      const historique = allMoisGains.filter((m) => m.mois < currentMois)

      return { mois_courant, historique }
    },
    enabled: !!sfId,
    retry: 0,
    staleTime: 1000 * 60 * 2,
  })
}
