import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'
import type { Demande } from '../types'
import { STATUTS_ACTIFS, SELECT_PRISE_EN_CHARGE } from '../types'

const SELECT_DEMANDE = `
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
  created_at,
  service_type,
  urgence,
  created_by,
  sf_assignee:users!sf_assignee_id(nom, prenom),
  ${SELECT_PRISE_EN_CHARGE},
  teleconseils!demande_id(
    rapports_conseil!teleconseil_id(
      notifie_post_consultation_at,
      echec_notification_post_consultation_at
    )
  )
`

interface RapportNotifRow {
  notifie_post_consultation_at: string | null
  echec_notification_post_consultation_at: string | null
}

// Le join teleconseils→rapports_conseil renvoie des tableaux (une demande peut avoir eu
// plusieurs téléconseils, en cas de réattribution) — on prend le rapport le plus pertinent
// (celui qui a un statut de notification, succès ou échec), même logique que
// useAdminConsultations.ts côté admin.
function extraireStatutNotification(row: {
  teleconseils?: { rapports_conseil: RapportNotifRow | RapportNotifRow[] | null }[] | null
}): Pick<Demande, 'notifie_post_consultation_at' | 'echec_notification_post_consultation_at'> {
  const rapports = (row.teleconseils ?? [])
    .flatMap(t => (Array.isArray(t.rapports_conseil) ? t.rapports_conseil : t.rapports_conseil ? [t.rapports_conseil] : []))
  const rapport = rapports.find(r => r.notifie_post_consultation_at || r.echec_notification_post_consultation_at) ?? null
  return {
    notifie_post_consultation_at: rapport?.notifie_post_consultation_at ?? null,
    echec_notification_post_consultation_at: rapport?.echec_notification_post_consultation_at ?? null,
  }
}

export function useFileAttente() {
  const queryClient = useQueryClient()

  useEffect(() => {
    const channel = supabase
      .channel('demandes:coordination')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'demandes' }, () => {
        queryClient.invalidateQueries({ queryKey: ['demandes', 'file-attente'] })
      })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [queryClient])

  return useQuery({
    queryKey: ['demandes', 'file-attente'] as const,
    queryFn: async (): Promise<Demande[]> => {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 6000)

      const todayStart = new Date()
      todayStart.setHours(0, 0, 0, 0)

      try {
        const [activeRes, realiseRes] = await Promise.all([
          supabase.from('demandes').select(SELECT_DEMANDE)
            .in('statut', STATUTS_ACTIFS)
            .order('heure_saisie_systeme', { ascending: true })
            .abortSignal(controller.signal),
          supabase.from('demandes').select(SELECT_DEMANDE)
            .eq('statut', 'realise')
            .gte('heure_saisie_systeme', todayStart.toISOString())
            .order('heure_saisie_systeme', { ascending: false })
            .abortSignal(controller.signal),
        ])

        if (activeRes.error) {
          toast.error(mapErrorToFrench(activeRes.error))
          return []
        }

        const mapRow = (row: Record<string, unknown>): Demande =>
          ({ ...row, ...extraireStatutNotification(row as Parameters<typeof extraireStatutNotification>[0]) }) as unknown as Demande

        const active = (activeRes.data ?? []).map(mapRow)
        const realise = realiseRes.error ? [] : (realiseRes.data ?? []).map(mapRow)
        return [...active, ...realise]
      } finally {
        clearTimeout(timeoutId)
      }
    },
    retry: 0,
  })
}
