import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { toast } from '@/components/ui'
import { mapErrorToFrench } from '@/lib/errorMessages'
import type { AdminPaiementPatienteLigne, StatutPaiementPatiente } from '@/features/admin/types'

interface UseAdminPaiementsPatientesParams {
  dateDebut: string | null // ISO date 'YYYY-MM-DD', filtre sur created_at
  dateFin: string | null
}

// Funnel de paiement patiente : contrairement à `demandes` (qui ne contient que les
// paiements confirmés ou les urgences gratuites), cette table trace aussi les liens
// générés jamais payés — utile pour mesurer le taux de conversion.
export function useAdminPaiementsPatientes({ dateDebut, dateFin }: UseAdminPaiementsPatientesParams) {
  return useQuery({
    queryKey: ['admin', 'paiements-patientes', { dateDebut, dateFin }] as const,
    staleTime: 60_000,
    retry: 0,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<AdminPaiementPatienteLigne[]> => {
      let query = supabase
        .from('paiements_patientes')
        .select('id, tel, service, montant, tarif, statut, created_at, confirmed_at, demande_id')
        .order('created_at', { ascending: false })
        .limit(1000)

      if (dateDebut) query = query.gte('created_at', dateDebut)
      if (dateFin) query = query.lte('created_at', dateFin)

      const { data, error } = await query
      if (error) {
        toast.error(mapErrorToFrench(error))
        throw error
      }

      return (data ?? []).map(row => ({
        id: row.id as string,
        tel: row.tel as string,
        service: row.service as 'conseil' | 'ecoute' | 'echange',
        montant: row.montant as number,
        carteJeune: row.tarif === 'carte_jeune',
        statut: row.statut as StatutPaiementPatiente,
        createdAt: row.created_at as string,
        confirmedAt: row.confirmed_at as string | null,
        demandeId: row.demande_id as string | null,
      }))
    },
  })
}
