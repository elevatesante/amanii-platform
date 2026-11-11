import { useQuery } from '@tanstack/react-query'
import { addDays, format } from 'date-fns'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'

export const NB_JOURS_CALENDRIER = 21

export interface DispoJour {
  date: string
  matin: Set<string>
  apres_midi: Set<string>
  soir: Set<string>
}

export function useDisponibilitesCalendrier(sfActifsIds: string[]) {
  const idsKey = [...sfActifsIds].sort().join(',')

  return useQuery({
    queryKey: ['disponibilites', 'calendrier', idsKey] as const,
    enabled: sfActifsIds.length > 0,
    retry: 0,
    queryFn: async (): Promise<Map<string, DispoJour>> => {
      const today = format(new Date(), 'yyyy-MM-dd')
      const fin = format(addDays(new Date(), NB_JOURS_CALENDRIER - 1), 'yyyy-MM-dd')

      const { data, error } = await supabase
        .from('disponibilites')
        .select('sf_id, date, creneau')
        .gte('date', today)
        .lte('date', fin)

      const parJour = new Map<string, DispoJour>()
      for (let i = 0; i < NB_JOURS_CALENDRIER; i++) {
        const d = format(addDays(new Date(), i), 'yyyy-MM-dd')
        parJour.set(d, { date: d, matin: new Set(), apres_midi: new Set(), soir: new Set() })
      }

      if (error) {
        toast.error(mapErrorToFrench(error))
        return parJour
      }

      const sfIdsSet = new Set(sfActifsIds)
      for (const row of data ?? []) {
        if (!sfIdsSet.has(row.sf_id)) continue
        const jour = parJour.get(row.date)
        if (!jour) continue
        if (row.creneau === 'matin') jour.matin.add(row.sf_id)
        else if (row.creneau === 'apres_midi') jour.apres_midi.add(row.sf_id)
        else if (row.creneau === 'soir') jour.soir.add(row.sf_id)
      }

      return parJour
    },
  })
}
