import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'
import type { DemandeCC } from '../types'
import { SELECT_PRISE_EN_CHARGE } from '../types'

export function useTeleconseils() {
  const queryClient = useQueryClient()

  useEffect(() => {
    const channel = supabase
      .channel('demandes:tous')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'demandes' },
        () => {
          queryClient.invalidateQueries({ queryKey: ['demandes', 'tous'] })
        },
      )
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [queryClient])

  return useQuery({
    queryKey: ['demandes', 'tous'] as const,
    retry: 0,
    queryFn: async (): Promise<DemandeCC[]> => {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 6000)
      try {
        const [demandesRes, rapportsRes] = await Promise.all([
          supabase
            .from('demandes')
            .select(`
              id,
              identifiant_unique,
              tel,
              type,
              canal,
              heure_arrivee_patiente,
              heure_saisie_systeme,
              message_patiente,
              statut,
              notes,
              motif_annulation,
              motif_annulation_autre,
              justificatif_depassement,
              justificatif_depassement_autre,
              created_at,
              est_historique,
              service_type,
              urgence,
              created_by,
              sf_assignee:users!sf_assignee_id(nom, prenom),
              ${SELECT_PRISE_EN_CHARGE}
            `)
            .order('heure_saisie_systeme', { ascending: false })
            .abortSignal(controller.signal),
          // Récupère en une fois quels rapports ont prescrit un suivi ou une orientation,
          // pour les signaler dans la liste sans ouvrir chaque téléconseil individuellement.
          supabase
            .from('rapports_conseil')
            .select('suivi_recommande, centres_orientes, teleconseils!teleconseil_id(demande_id)')
            .abortSignal(controller.signal),
        ])

        if (demandesRes.error) {
          toast.error(mapErrorToFrench(demandesRes.error))
          return []
        }

        const flagsParDemande = new Map<string, { suivi: boolean; orientation: boolean }>()
        if (!rapportsRes.error) {
          for (const r of (rapportsRes.data ?? []) as {
            suivi_recommande: boolean
            centres_orientes: unknown
            teleconseils: { demande_id: string } | null
          }[]) {
            const demandeId = r.teleconseils?.demande_id
            if (!demandeId) continue
            const centres = (r.centres_orientes as unknown[] | null) ?? []
            const prev = flagsParDemande.get(demandeId) ?? { suivi: false, orientation: false }
            flagsParDemande.set(demandeId, {
              suivi: prev.suivi || !!r.suivi_recommande,
              orientation: prev.orientation || centres.length > 0,
            })
          }
        }

        return ((demandesRes.data ?? []) as unknown as DemandeCC[]).map((d) => {
          const flags = flagsParDemande.get(d.id)
          return {
            ...d,
            suivi_prescrit: flags?.suivi ?? false,
            orientation_prescrite: flags?.orientation ?? false,
          }
        })
      } finally {
        clearTimeout(timeoutId)
      }
    },
  })
}
