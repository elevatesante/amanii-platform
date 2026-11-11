import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'
import type { RetourOrientation, Suivi } from '../types'

export function useSuivis() {
  const queryClient = useQueryClient()

  const result = useQuery({
    queryKey: ['suivis', 'liste'] as const,
    queryFn: async (): Promise<Suivi[]> => {
      const { data, error } = await supabase
        .from('suivis')
        .select(`
          id,
          rapport_conseil_id,
          tel,
          date_suivi_suggeree,
          statut,
          created_at,
          patiente_relancee_at,
          patiente_disponible_at,
          accord_demande_at,
          accord_patiente,
          accord_reponse,
          nouvelles_demandees_at,
          reponse_patiente,
          reponse_patiente_at,
          teleconseil_id,
          rappel_prevu_le,
          sf_prevue:users!sf_prevue_id(id, nom, prenom),
          sf_initiale:users!sf_initiale_id(id, nom, prenom),
          sf_assignee:users!sf_assignee_id(id, nom, prenom),
          rapports_conseil!rapport_conseil_id(
            commentaires,
            heure_completion,
            service,
            teleconseils!teleconseil_id(
              demandes!demande_id(identifiant_unique)
            )
          )
        `)
        .order('date_suivi_suggeree', { ascending: true, nullsFirst: false })

      if (error) {
        toast.error(mapErrorToFrench(error))
        return []
      }

      return (data ?? []).map((row) => {
        const jointure = row as {
          rapports_conseil?: {
            commentaires?: string | null
            heure_completion?: string | null
            service?: string | null
            teleconseils?: { demandes?: { identifiant_unique?: string } }
          }
        }
        const idConsultation =
          jointure.rapports_conseil?.teleconseils?.demandes?.identifiant_unique
          ?? row.rapport_conseil_id.slice(0, 8).toUpperCase()

        return {
          id: row.id,
          rapport_conseil_id: row.rapport_conseil_id,
          tel: row.tel, // @sensitive
          date_suivi_suggeree: row.date_suivi_suggeree,
          statut: row.statut as Suivi['statut'],
          created_at: row.created_at,
          patiente_relancee_at: row.patiente_relancee_at,
          patiente_disponible_at: row.patiente_disponible_at,
          accord_demande_at: row.accord_demande_at,
          accord_patiente: row.accord_patiente,
          accord_reponse: row.accord_reponse,
          nouvelles_demandees_at: row.nouvelles_demandees_at,
          reponse_patiente: row.reponse_patiente,
          reponse_patiente_at: row.reponse_patiente_at,
          sf_initiale: (row.sf_initiale as Suivi['sf_initiale'] | null) ?? { id: '', nom: '—', prenom: '—' },
          sf_assignee: (row.sf_assignee as Suivi['sf_assignee']) ?? null,
          identifiant_consultation: idConsultation,
          notes_sf: jointure.rapports_conseil?.commentaires ?? null,
          service: jointure.rapports_conseil?.service ?? null,
          teleconseil_id: row.teleconseil_id,
          rappel_prevu_le: row.rappel_prevu_le,
          sf_prevue: (row.sf_prevue as unknown as Suivi['sf_prevue']) ?? null,
          date_consultation: jointure.rapports_conseil?.heure_completion ?? null,
        }
      })
    },
    retry: 0,
  })

  useEffect(() => {
    const channel = supabase
      .channel('suivis:coordination')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'suivis' }, () => {
        queryClient.invalidateQueries({ queryKey: ['suivis', 'liste'] })
      })
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [queryClient])

  return result
}

// Retours après orientation des 60 derniers jours (Sophietall, 2026-11-02) : est-ce que la
// patiente est allée au centre conseillé par la sage-femme ?
export function useRetoursOrientation() {
  return useQuery({
    queryKey: ['suivis', 'retours-orientation'] as const,
    queryFn: async (): Promise<RetourOrientation[]> => {
      const depuis = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000).toISOString()
      const { data, error } = await supabase
        .from('rapports_conseil')
        .select(`
          id, centres_orientes, orientation_relance_at, orientation_reponse, orientation_rendue,
          orientation_experience, orientation_centre_visite, orientation_bien_recu, orientation_reponses_obtenues,
          sf:users!sf_id(nom),
          teleconseils!teleconseil_id(demandes!demande_id(identifiant_unique))
        `)
        .not('orientation_relance_at', 'is', null)
        .gte('orientation_relance_at', depuis)
        .order('orientation_relance_at', { ascending: false })
      if (error) {
        toast.error(mapErrorToFrench(error))
        return []
      }
      return (data ?? []).map((row) => {
        const r = row as unknown as {
          id: string
          centres_orientes: { nom: string }[] | null
          orientation_relance_at: string
          orientation_reponse: string | null
          orientation_rendue: boolean | null
          orientation_experience: string | null
          orientation_centre_visite: string | null
          orientation_bien_recu: boolean | null
          orientation_reponses_obtenues: boolean | null
          sf: { nom: string } | null
          teleconseils?: { demandes?: { identifiant_unique?: string } }
        }
        return {
          id: r.id,
          centre: r.centres_orientes?.[0]?.nom ?? '—',
          sage: r.sf?.nom ?? '—',
          identifiant_consultation: r.teleconseils?.demandes?.identifiant_unique ?? r.id.slice(0, 8).toUpperCase(),
          relance_at: r.orientation_relance_at,
          reponse: r.orientation_reponse,
          rendue: r.orientation_rendue,
          experience: r.orientation_experience,
          centre_visite: r.orientation_centre_visite,
          bien_recu: r.orientation_bien_recu,
          reponses_obtenues: r.orientation_reponses_obtenues,
        }
      })
    },
    retry: 0,
  })
}
