import { useQuery } from '@tanstack/react-query'
import { format, startOfWeek, endOfWeek } from 'date-fns'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'

export interface GainsPeriode {
  montant_total_du: number
  nb_teleconseils: number
  verse: number
  en_attente: number
  derniere_date_paiement: string | null
}

export function useGainsSemaine() {
  const { session } = useAuth()
  const sfId = session?.user.id
  const monday = format(startOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-MM-dd')
  const sunday = format(endOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-MM-dd')

  return useQuery({
    queryKey: ['gains', 'semaine', { sfId, monday, sunday }] as const,
    queryFn: async (): Promise<GainsPeriode | null> => {
      if (!sfId) return null

      const { data: gainsData, error: gainsError } = await supabase
        .from('gains')
        .select('montant, created_at, mois')
        .eq('sf_id', sfId)
        .gte('created_at', `${monday}T00:00:00Z`)
        .lte('created_at', `${sunday}T23:59:59Z`)
      if (gainsError) {
        toast.error(mapErrorToFrench(gainsError))
        return null
      }

      const total = (gainsData ?? []).reduce((s, g) => s + (g.montant as number), 0)
      const nb = (gainsData ?? []).length

      // Pour le versé/en attente de la semaine : agréger depuis paiements sur les mois concernés
      const moisSet = [...new Set((gainsData ?? []).map(g => g.mois as string))]
      let verse = 0
      let enAttente = 0
      let dernierePaiementDate: string | null = null

      if (moisSet.length > 0) {
        const { data: paiementsData } = await supabase
          .from('paiements')
          .select('montant, statut, date_paiement, mois')
          .eq('sf_id', sfId)
          .in('mois', moisSet)
        for (const p of paiementsData ?? []) {
          if (p.statut === 'paye') {
            verse += p.montant as number
            const dp = p.date_paiement as string | null
            if (dp && (!dernierePaiementDate || dp > dernierePaiementDate)) {
              dernierePaiementDate = dp
            }
          } else {
            enAttente += p.montant as number
          }
        }
      }

      return {
        montant_total_du: total,
        nb_teleconseils: nb,
        verse,
        en_attente: enAttente,
        derniere_date_paiement: dernierePaiementDate,
      }
    },
    enabled: !!sfId,
    retry: 0,
    staleTime: 1000 * 60 * 2,
  })
}

export function useGainsCustom(dateDebut: string | null, dateFin: string | null) {
  const { session } = useAuth()
  const sfId = session?.user.id

  return useQuery({
    queryKey: ['gains', 'custom', { sfId, dateDebut, dateFin }] as const,
    queryFn: async (): Promise<GainsPeriode | null> => {
      if (!sfId || !dateDebut || !dateFin) return null

      // Filtre sur created_at (et non sur mois, qui n'a qu'une granularité mensuelle)
      // pour permettre la sélection d'une plage précise, y compris une seule journée.
      const { data: gainsData, error } = await supabase
        .from('gains')
        .select('montant, mois')
        .eq('sf_id', sfId)
        .gte('created_at', `${dateDebut}T00:00:00Z`)
        .lte('created_at', `${dateFin}T23:59:59Z`)
      if (error) { toast.error(mapErrorToFrench(error)); return null }

      const total = (gainsData ?? []).reduce((s, g) => s + (g.montant as number), 0)
      const nb = (gainsData ?? []).length

      const moisSet = [...new Set((gainsData ?? []).map(g => g.mois as string))]
      let verse = 0
      let enAttente = 0
      let dernierePaiementDate: string | null = null

      if (moisSet.length > 0) {
        const { data: paiementsData } = await supabase
          .from('paiements')
          .select('montant, statut, date_paiement')
          .eq('sf_id', sfId)
          .in('mois', moisSet)
        for (const p of paiementsData ?? []) {
          if (p.statut === 'paye') {
            verse += p.montant as number
            const dp = p.date_paiement as string | null
            if (dp && (!dernierePaiementDate || dp > dernierePaiementDate)) {
              dernierePaiementDate = dp
            }
          } else {
            enAttente += p.montant as number
          }
        }
      }

      return {
        montant_total_du: total,
        nb_teleconseils: nb,
        verse,
        en_attente: enAttente,
        derniere_date_paiement: dernierePaiementDate,
      }
    },
    enabled: !!sfId && !!dateDebut && !!dateFin,
    retry: 0,
    staleTime: 1000 * 60 * 2,
  })
}
