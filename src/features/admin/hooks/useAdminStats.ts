import { useQuery } from '@tanstack/react-query'

import { supabase } from '@/lib/supabase'
import { toast } from '@/components/ui'
import { mapErrorToFrench } from '@/lib/errorMessages'
import type { AdminStats } from '@/features/admin/types'

interface UseAdminStatsParams {
  dateDebut: string | null
  dateFin: string | null
  enabled?: boolean
}

export function useAdminStats({ dateDebut, dateFin, enabled = true }: UseAdminStatsParams) {
  return useQuery({
    queryKey: ['admin', 'stats', { dateDebut, dateFin }] as const,
    staleTime: 60_000,
    retry: 0,
    refetchOnWindowFocus: false,
    enabled,
    queryFn: async (): Promise<AdminStats> => {
      let queryTotal = supabase.from('teleconseils').select('*', { count: 'exact', head: true })
      let queryRealises = supabase
        .from('teleconseils')
        .select('*', { count: 'exact', head: true })
        .eq('statut', 'realise')
      if (dateDebut) {
        queryTotal = queryTotal.gte('created_at', dateDebut)
        queryRealises = queryRealises.gte('created_at', dateDebut)
      }
      if (dateFin) {
        queryTotal = queryTotal.lte('created_at', dateFin)
        queryRealises = queryRealises.lte('created_at', dateFin)
      }

      let demandesQuery = supabase.from('demandes').select('*', { count: 'exact', head: true })
      if (dateDebut) demandesQuery = demandesQuery.gte('heure_arrivee_patiente', dateDebut)
      if (dateFin) demandesQuery = demandesQuery.lte('heure_arrivee_patiente', dateFin)

      let rapportQuery = supabase
        .from('rapports_conseil')
        .select('duree_totale_prise_en_charge_s')
      if (dateDebut) rapportQuery = rapportQuery.gte('heure_completion', dateDebut)
      if (dateFin)   rapportQuery = rapportQuery.lte('heure_completion', dateFin)

      const [resTotal, resRealises, resSF, resDemandes, resSuivis, resRapports] = await Promise.all([
        queryTotal,
        queryRealises,
        supabase
          .from('users')
          .select('*', { count: 'exact', head: true })
          .eq('role', 'sage_femme')
          .eq('actif', true),
        demandesQuery,
        supabase.from('suivis').select('*', { count: 'exact', head: true }).eq('statut', 'a_attribuer'),
        rapportQuery,
      ])

      const firstError =
        resTotal.error || resRealises.error || resSF.error || resDemandes.error || resSuivis.error || resRapports.error
      if (firstError) {
        toast.error(mapErrorToFrench(firstError))
        throw firstError
      }

      const total = resTotal.count ?? 0
      const realises = resRealises.count ?? 0

      const durees = (resRapports.data ?? [])
        .map(r => r.duree_totale_prise_en_charge_s as number | null)
        .filter((d): d is number => d !== null && d > 0)
      const tempsMoyenPriseEnChargeMin =
        durees.length > 0
          ? Math.round(durees.reduce((a, b) => a + b, 0) / durees.length / 60)
          : null

      return {
        teleconseilsRealises: realises,
        sfActives: resSF.count ?? 0,
        demandesPeriode: resDemandes.count ?? 0,
        suivisEnAttenteAttribution: resSuivis.count ?? 0,
        tauxRealisation: total > 0 ? Math.round((realises / total) * 100) : 0,
        tempsMoyenPriseEnChargeMin,
      }
    },
  })
}
