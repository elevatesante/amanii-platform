// @sensitive - ce hook accède au champ tel (numéro patiente)
import { useQuery } from '@tanstack/react-query'

import { supabase } from '@/lib/supabase'
import { toast } from '@/components/ui'
import { mapErrorToFrench } from '@/lib/errorMessages'
import type { AdminPatiente } from '@/features/admin/types'

interface UseAdminPatientesParams {
  dateDebut: string | null
  dateFin: string | null
}

export function useAdminPatientes({ dateDebut, dateFin }: UseAdminPatientesParams) {
  return useQuery({
    queryKey: ['admin', 'patientes', { dateDebut, dateFin }] as const,
    staleTime: 60_000,
    retry: 0,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<AdminPatiente[]> => {
      // Pas de !inner ici : une demande doit apparaître dès que son numéro est capturé à
      // l'arrivée (saisie CC ou bot), même si elle n'a jamais abouti à une consultation
      // terminée (annulée, sans réponse SF, encore en cours...) — cf. PRD, la base
      // Patientes ne doit pas dépendre du sort de la demande.
      let query = supabase
        .from('demandes')
        .select(`
          id,
          tel,
          heure_arrivee_patiente,
          teleconseils(
            statut,
            sf:users!sf_id(nom, prenom)
          )
        `)
        .order('heure_arrivee_patiente', { ascending: false })
        .limit(500)

      if (dateDebut) query = query.gte('heure_arrivee_patiente', dateDebut)
      if (dateFin) query = query.lte('heure_arrivee_patiente', dateFin)

      const { data, error } = await query

      if (error) {
        toast.error(mapErrorToFrench(error))
        throw error
      }

      return (data ?? []).map(row => {
        const tcs = (row.teleconseils as unknown as { statut: string; sf: { nom: string; prenom: string } | null }[]) ?? []
        // Une demande peut avoir plusieurs téléconseils (réattributions) — on ne montre la
        // SF que si l'un d'eux a effectivement abouti.
        const realise = tcs.find(tc => tc.statut === 'realise')
        return {
          demandeId: row.id,
          tel: row.tel, // @sensitive — ne pas logger ni exporter
          heureArriveePatiente: row.heure_arrivee_patiente,
          sfNom: realise?.sf?.nom ?? '',
          sfPrenom: realise?.sf?.prenom ?? '',
        }
      })
    },
  })
}
