import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { addDays, addWeeks, format, parseISO, startOfDay, startOfWeek } from 'date-fns'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'

export type Creneau = 'matin' | 'apres_midi' | 'soir'

export interface DisponibiliteRow {
  date: string
  creneau: Creneau
  verrouille: boolean
}

async function fetchDisponibilites(sfId: string, weekOffset: number): Promise<DisponibiliteRow[]> {
  const monday = startOfWeek(addWeeks(startOfDay(new Date()), weekOffset), { weekStartsOn: 1 })
  const start = monday
  const end = addDays(monday, 6)
  const { data, error } = await supabase
    .from('disponibilites')
    .select('date, creneau, verrouille')
    .eq('sf_id', sfId)
    .gte('date', format(start, 'yyyy-MM-dd'))
    .lte('date', format(end, 'yyyy-MM-dd'))

  if (error) {
    toast.error(mapErrorToFrench(error))
    return []
  }
  return (data ?? []) as DisponibiliteRow[]
}

async function fetchIndisponible(sfId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('users')
    .select('indisponible')
    .eq('id', sfId)
    .maybeSingle()

  if (error) {
    toast.error(mapErrorToFrench(error))
    return false
  }
  return data?.indisponible ?? false
}

export function useAvailability(onSlotSaved?: () => void, weekOffset = 0) {
  const { session } = useAuth()
  const sfId = session?.user.id ?? ''
  const queryClient = useQueryClient()

  const slotsQuery = useQuery<DisponibiliteRow[]>({
    queryKey: ['disponibilites', { sfId, weekOffset }] as const,
    queryFn: () => fetchDisponibilites(sfId, weekOffset),
    enabled: !!sfId,
    staleTime: 1000 * 60 * 2,
    retry: 0,
  })

  const indisponibleQuery = useQuery<boolean>({
    queryKey: ['user-indisponible', { sfId }] as const,
    queryFn: () => fetchIndisponible(sfId),
    enabled: !!sfId,
    staleTime: 1000 * 60 * 2,
    retry: 0,
  })

  const setSlotMutation = useMutation({
    mutationFn: async ({
      date,
      creneau,
      selected,
    }: {
      date: string
      creneau: Creneau
      selected: boolean
    }) => {
      if (selected) {
        const { error } = await supabase
          .from('disponibilites')
          .upsert(
            { sf_id: sfId, date, creneau },
            { onConflict: 'sf_id,date,creneau', ignoreDuplicates: true },
          )
        if (error) throw error
      } else {
        const { error } = await supabase
          .from('disponibilites')
          .delete()
          .eq('sf_id', sfId)
          .eq('date', date)
          .eq('creneau', creneau)
          .eq('verrouille', false)
        if (error) throw error
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['disponibilites', { sfId, weekOffset }] })
      onSlotSaved?.()
    },
    onError: (error: { message?: string; code?: string }) => {
      toast.error(mapErrorToFrench(error))
    },
  })

  const toggleIndisponibleMutation = useMutation({
    mutationFn: async (currentValue: boolean) => {
      const { error } = await supabase.rpc('set_indisponible', { p_value: !currentValue })
      if (error) throw error
      return !currentValue
    },
    onSuccess: (newValue: boolean) => {
      queryClient.invalidateQueries({ queryKey: ['user-indisponible', { sfId }] })
      if (!newValue) {
        toast.success('Vous êtes de nouveau disponible.')
      }
    },
    onError: (error: { message?: string; code?: string }) => {
      toast.error(mapErrorToFrench(error))
    },
  })

  const copierSurSemainesMutation = useMutation({
    mutationFn: async ({ slots, nbSemaines }: { slots: DisponibiliteRow[]; nbSemaines: number }) => {
      const slotsLibres = slots.filter((s) => !s.verrouille)
      if (slotsLibres.length === 0) return
      for (let w = 1; w <= nbSemaines; w++) {
        const upserts = slotsLibres.map((s) => ({
          sf_id: sfId,
          date: format(addDays(parseISO(s.date), w * 7), 'yyyy-MM-dd'),
          creneau: s.creneau,
        }))
        const { error } = await supabase
          .from('disponibilites')
          .upsert(upserts, { onConflict: 'sf_id,date,creneau', ignoreDuplicates: true })
        if (error) throw error
      }
    },
    onSuccess: (_, { nbSemaines }) => {
      queryClient.invalidateQueries({ queryKey: ['disponibilites', { sfId }] })
      toast.success(`Planning copié sur ${nbSemaines} semaines.`)
    },
    onError: (error: { message?: string; code?: string }) => {
      toast.error(mapErrorToFrench(error))
    },
  })

  return {
    slots: slotsQuery.data ?? [],
    indisponible: indisponibleQuery.data ?? false,
    isLoading: slotsQuery.isLoading || indisponibleQuery.isLoading,
    isSlotPending: setSlotMutation.isPending,
    isTogglePending: toggleIndisponibleMutation.isPending,
    isCopierPending: copierSurSemainesMutation.isPending,
    sfId,
    setSlot: setSlotMutation.mutate,
    toggleIndisponible: toggleIndisponibleMutation.mutate,
    copierSurSemaines: copierSurSemainesMutation.mutate,
  }
}
