import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { toast } from '@/components/ui'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { recupererTout } from '@/features/admin/hooks/useAdminPaiements'

// ── Forfait mensuel par défaut (MTN Pack Free Plus 2500 F, migration 075) ─────
export const FORFAIT_DEFAUT = {
  forfait: 'Pack Free Plus 2500',
  montant: 2500,
  minutes: 250,
  sms: 250,
  dataMo: 2560,
  validiteJours: 30,
}

// Seuils d'alerte validés le 2026-10-13 : orange ≤ 60 min, rouge ≤ 20 min.
export const SEUIL_ORANGE = 60
export const SEUIL_ROUGE = 20

export type EtatPuce = 'aucune' | 'expiree' | 'rouge' | 'orange' | 'ok'

export interface Dotation {
  id: string
  sfId: string
  dateDotation: string        // 'YYYY-MM-DD'
  forfait: string
  montant: number
  minutes: number
  sms: number
  dataMo: number
  validiteJours: number
  notes: string | null
}

export interface PuceSf {
  sfId: string
  sfNom: string
  sfPrenom: string
  numero: string | null
  derniere: Dotation | null
  dateExpiration: string | null   // 'YYYY-MM-DD' (dernier jour de validité)
  minutesDeclarees: number        // Σ duree_appel depuis la dernière recharge
  nbAppels: number
  minutesRestantes: number | null // estimation, jamais négative
  joursAvantEpuisement: number | null
  etat: EtatPuce
  historique: Dotation[]          // toutes les recharges, plus récente d'abord
}

const JOUR_MS = 86_400_000

function ajouterJours(iso: string, n: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * JOUR_MS).toISOString().slice(0, 10)
}

function aujourdhui(): string {
  // Abidjan = UTC toute l'année
  return new Date().toISOString().slice(0, 10)
}

export function usePucesDotations() {
  return useQuery({
    queryKey: ['coord', 'puces'] as const,
    staleTime: 60_000,
    retry: 2,
    retryDelay: 800,
    queryFn: async (): Promise<PuceSf[]> => {
      const [sfsRes, pucesRes, dotsRes] = await Promise.all([
        supabase.from('users').select('id, nom, prenom').eq('role', 'sage_femme').eq('actif', true),
        supabase.from('puces_sf').select('sf_id, numero'),
        recupererTout<{
          id: string; sf_id: string; date_dotation: string; forfait: string; montant: number
          minutes: number; sms: number; data_mo: number; validite_jours: number; notes: string | null
        }>((from, to) =>
          supabase
            .from('dotations_puces')
            .select('id, sf_id, date_dotation, forfait, montant, minutes, sms, data_mo, validite_jours, notes')
            .order('date_dotation', { ascending: false })
            .order('created_at', { ascending: false })
            .range(from, to),
        ),
      ])
      if (sfsRes.error) throw sfsRes.error
      if (pucesRes.error) throw pucesRes.error

      const numeros = new Map((pucesRes.data ?? []).map(p => [p.sf_id as string, p.numero as string]))
      const historiques = new Map<string, Dotation[]>()
      for (const d of dotsRes) {
        const liste = historiques.get(d.sf_id) ?? []
        liste.push({
          id: d.id, sfId: d.sf_id, dateDotation: d.date_dotation, forfait: d.forfait,
          montant: d.montant, minutes: d.minutes, sms: d.sms, dataMo: d.data_mo,
          validiteJours: d.validite_jours, notes: d.notes,
        })
        historiques.set(d.sf_id, liste)
      }

      // Minutes déclarées par les SF dans leurs rapports, depuis la plus ancienne « dernière recharge »
      const dernieresDates = [...historiques.values()].map(h => h[0].dateDotation)
      const minutesParSf = new Map<string, { date: string; duree: number }[]>()
      if (dernieresDates.length > 0) {
        const depuis = dernieresDates.reduce((a, b) => (a < b ? a : b))
        const rapports = await recupererTout<{ sf_id: string; duree_appel: number; heure_completion: string }>(
          (from, to) =>
            supabase
              .from('rapports_conseil')
              .select('sf_id, duree_appel, heure_completion')
              .gte('heure_completion', `${depuis}T00:00:00Z`)
              .range(from, to),
        )
        for (const r of rapports) {
          const liste = minutesParSf.get(r.sf_id) ?? []
          liste.push({ date: r.heure_completion, duree: r.duree_appel })
          minutesParSf.set(r.sf_id, liste)
        }
      }

      const ajd = aujourdhui()
      const lignes: PuceSf[] = (sfsRes.data ?? []).map(sf => {
        const historique = historiques.get(sf.id) ?? []
        const derniere = historique[0] ?? null
        const base = {
          sfId: sf.id as string, sfNom: sf.nom as string, sfPrenom: sf.prenom as string,
          numero: numeros.get(sf.id) ?? null, derniere, historique,
        }
        if (!derniere) {
          return { ...base, dateExpiration: null, minutesDeclarees: 0, nbAppels: 0,
            minutesRestantes: null, joursAvantEpuisement: null, etat: 'aucune' as EtatPuce }
        }
        const debut = `${derniere.dateDotation}T00:00:00Z`
        const appels = (minutesParSf.get(sf.id) ?? []).filter(a => a.date >= debut)
        const minutesDeclarees = appels.reduce((s, a) => s + a.duree, 0)
        const minutesRestantes = Math.max(0, derniere.minutes - minutesDeclarees)
        const dateExpiration = ajouterJours(derniere.dateDotation, derniere.validiteJours - 1)
        const joursEcoules = Math.max(1, Math.round((Date.parse(`${ajd}T00:00:00Z`) - Date.parse(debut)) / JOUR_MS) + 1)
        const parJour = minutesDeclarees / joursEcoules
        const joursAvantEpuisement = parJour > 0 ? Math.floor(minutesRestantes / parJour) : null

        let etat: EtatPuce = 'ok'
        if (ajd > dateExpiration) etat = 'expiree'
        else if (minutesRestantes <= SEUIL_ROUGE) etat = 'rouge'
        else if (minutesRestantes <= SEUIL_ORANGE) etat = 'orange'

        return { ...base, dateExpiration, minutesDeclarees, nbAppels: appels.length,
          minutesRestantes, joursAvantEpuisement, etat }
      })

      // Les plus urgentes d'abord
      const ordre: Record<EtatPuce, number> = { expiree: 0, rouge: 1, orange: 2, aucune: 3, ok: 4 }
      return lignes.sort((a, b) =>
        ordre[a.etat] - ordre[b.etat]
        || (a.minutesRestantes ?? Infinity) - (b.minutesRestantes ?? Infinity)
        || `${a.sfPrenom} ${a.sfNom}`.localeCompare(`${b.sfPrenom} ${b.sfNom}`),
      )
    },
  })
}

export interface NouvelleDotation {
  sfId: string
  dateDotation: string
  forfait: string
  montant: number
  minutes: number
  sms: number
  dataMo: number
  validiteJours: number
  notes: string | null
}

export function useEnregistrerDotations() {
  const queryClient = useQueryClient()
  return useMutation<void, Error, NouvelleDotation[]>({
    mutationFn: async (dotations) => {
      const { error } = await supabase.from('dotations_puces').insert(
        dotations.map(d => ({
          sf_id: d.sfId,
          date_dotation: d.dateDotation,
          forfait: d.forfait,
          montant: d.montant,
          minutes: d.minutes,
          sms: d.sms,
          data_mo: d.dataMo,
          validite_jours: d.validiteJours,
          notes: d.notes && d.notes.trim() !== '' ? d.notes.trim() : null,
        })),
      )
      if (error) throw error
    },
    onSuccess: (_, dotations) => {
      queryClient.invalidateQueries({ queryKey: ['coord', 'puces'] })
      toast.success(dotations.length > 1 ? `${dotations.length} recharges enregistrées.` : 'Recharge enregistrée.')
    },
    onError: (err) => toast.error(mapErrorToFrench(err)),
  })
}

export function useSupprimerDotation() {
  const queryClient = useQueryClient()
  return useMutation<void, Error, string>({
    mutationFn: async (id) => {
      const { error } = await supabase.from('dotations_puces').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coord', 'puces'] })
      toast.success('Recharge supprimée.')
    },
    onError: (err) => toast.error(mapErrorToFrench(err)),
  })
}

export function useEnregistrerNumeroPuce() {
  const queryClient = useQueryClient()
  return useMutation<void, Error, { sfId: string; numero: string }>({
    mutationFn: async ({ sfId, numero }) => {
      const propre = numero.replace(/\s+/g, '')
      if (propre === '') {
        const { error } = await supabase.from('puces_sf').delete().eq('sf_id', sfId)
        if (error) throw error
        return
      }
      const { error } = await supabase
        .from('puces_sf')
        .upsert({ sf_id: sfId, numero: propre, updated_at: new Date().toISOString() })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coord', 'puces'] })
      toast.success('Numéro enregistré.')
    },
    onError: (err) => toast.error(mapErrorToFrench(err)),
  })
}
