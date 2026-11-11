import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'

export interface GainDetailLigne {
  gainId: string
  montant: number
  service: string
  motifs: string[]
  dureeAppel: number | null
  resultat: string
  heureCompletion: string | null
  ville: string
}

export function useGainsDetail(sfId: string | null, mois: string | null) {
  return useQuery({
    queryKey: ['admin', 'gains-detail', sfId, mois] as const,
    enabled: !!(sfId && mois),
    staleTime: 60_000,
    retry: 0,
    queryFn: async (): Promise<GainDetailLigne[]> => {
      const { data: gains, error: gainsErr } = await supabase
        .from('gains')
        .select('id, montant, teleconseil_id')
        .eq('sf_id', sfId!)
        .eq('mois', mois!)

      if (gainsErr) { toast.error(mapErrorToFrench(gainsErr)); throw gainsErr }
      if (!gains || gains.length === 0) return []

      const tcIds = gains.map(g => g.teleconseil_id as string)

      const { data: rapports, error: rapErr } = await supabase
        .from('rapports_conseil')
        .select('teleconseil_id, service, motifs, duree_appel, resultat, heure_completion, ville')
        .in('teleconseil_id', tcIds)

      if (rapErr) { toast.error(mapErrorToFrench(rapErr)); throw rapErr }

      const rapportByTcId = new Map((rapports ?? []).map(r => [r.teleconseil_id as string, r]))

      return gains.map(g => {
        const r = rapportByTcId.get(g.teleconseil_id as string)
        return {
          gainId: g.id as string,
          montant: g.montant as number,
          service: (r?.service as string) ?? '—',
          motifs: (r?.motifs as string[]) ?? [],
          dureeAppel: (r?.duree_appel as number | null) ?? null,
          resultat: (r?.resultat as string) ?? '—',
          heureCompletion: (r?.heure_completion as string | null) ?? null,
          ville: (r?.ville as string) ?? '—',
        }
      })
    },
  })
}
