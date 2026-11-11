import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'
import type { CentreOriente } from '../types'

interface RapportDemande {
  rapportId: string | null
  centresOrientes: CentreOriente[] | null
  heureCompletion: string | null
  dureeTotaleS: number | null
  suiviRecommande: boolean
  dateSuiviSuggeree: string | null
}

export function useRapportDemande(demandeId: string | null) {
  return useQuery({
    queryKey: ['rapport', 'demande', demandeId] as const,
    enabled: !!demandeId,
    retry: 0,
    queryFn: async (): Promise<RapportDemande | null> => {
      const { data, error } = await supabase
        .from('teleconseils')
        .select(`
          id,
          statut,
          rapports_conseil!teleconseil_id(
            id,
            centres_orientes,
            heure_completion,
            duree_totale_prise_en_charge_s,
            suivi_recommande,
            date_suivi_suggeree
          )
        `)
        .eq('demande_id', demandeId!)

      if (error) {
        toast.error(mapErrorToFrench(error))
        return null
      }

      const teleconseilAvecRapport = (data ?? []).find(
        (t: { rapports_conseil: unknown }) => t.rapports_conseil !== null,
      ) as
        | {
            rapports_conseil: {
              id: string
              centres_orientes: unknown
              heure_completion: string | null
              duree_totale_prise_en_charge_s: number | null
              suivi_recommande: boolean
              date_suivi_suggeree: string | null
            }
          }
        | undefined

      if (!teleconseilAvecRapport) {
        return {
          rapportId: null,
          centresOrientes: null,
          heureCompletion: null,
          dureeTotaleS: null,
          suiviRecommande: false,
          dateSuiviSuggeree: null,
        }
      }

      const rapport = teleconseilAvecRapport.rapports_conseil
      return {
        rapportId: rapport.id,
        centresOrientes: (rapport.centres_orientes as CentreOriente[] | null) ?? null,
        heureCompletion: rapport.heure_completion,
        dureeTotaleS: rapport.duree_totale_prise_en_charge_s,
        suiviRecommande: rapport.suivi_recommande,
        dateSuiviSuggeree: rapport.date_suivi_suggeree,
      }
    },
  })
}
