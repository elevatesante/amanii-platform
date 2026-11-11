import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'
import type { SfDisponible } from '../types'

// Prochains jours où la SF a renseigné une dispo (suivis : on réserve d'abord la sage-femme
// initiale sur sa prochaine dispo — Sophietall, 2026-10-19).
function prochainesDispos(dispos: Array<{ date: string; creneau: string }>, today: string) {
  const parJour = new Map<string, string[]>()
  for (const d of dispos) {
    if (d.date <= today) continue
    parJour.set(d.date, [...(parJour.get(d.date) ?? []), d.creneau])
  }
  return [...parJour.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([date, creneaux]) => ({ date, creneaux }))
}

export function useSfDisponibles() {
  const result = useQuery({
    queryKey: ['sf', 'disponibles'] as const,
    retry: 0,
    queryFn: async (): Promise<SfDisponible[]> => {
      const today = new Date().toISOString().slice(0, 10)
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 6000)
      try {
        const [{ data, error }, { data: activeConseils }] = await Promise.all([
          supabase
            .from('users')
            .select(`id, nom, prenom, contact, indisponible, disponibilites!sf_id(date, creneau)`)
            .eq('role', 'sage_femme')
            .eq('actif', true)
            .order('nom')
            .abortSignal(controller.signal),
          supabase
            .from('teleconseils')
            .select('sf_id')
            .in('statut', ['en_attente_sf', 'accepte']),
        ])

        if (error) {
          toast.error(mapErrorToFrench(error))
          return []
        }

        const nbEnCours = new Map<string, number>()
        for (const tc of activeConseils ?? []) {
          const sfId = tc.sf_id as string
          nbEnCours.set(sfId, (nbEnCours.get(sfId) ?? 0) + 1)
        }

        return (data ?? []).map((sf) => ({
          id: sf.id,
          nom: sf.nom,
          prenom: sf.prenom,
          contact: sf.contact,
          indisponible: sf.indisponible,
          nb_en_cours: nbEnCours.get(sf.id) ?? 0,
          creneaux_today: (
            (sf.disponibilites ?? []) as Array<{ date: string; creneau: string }>
          )
            .filter((d) => d.date === today)
            .map((d) => d.creneau),
          prochaines_dispos: prochainesDispos(
            (sf.disponibilites ?? []) as Array<{ date: string; creneau: string }>,
            today,
          ),
        }))
      } finally {
        clearTimeout(timeoutId)
      }
    },
  })

  const sfAll = result.data ?? []
  const sfDisponibles = sfAll.filter(
    (sf) => !sf.indisponible && sf.creneaux_today.length > 0,
  )

  return { ...result, sfAll, sfDisponibles }
}
