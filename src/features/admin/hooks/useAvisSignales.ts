import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'

// Avis mitigés / négatifs / graves signalés par le bot (migration 078, Sophietall 2026-10-17).
// Lisibles par l'admin et les coordinatrices uniquement (RLS) — jamais par la sage-femme.

export type NiveauAvisSignale = 'mitige' | 'negatif' | 'grave'
export type StatutAvisSignale = 'nouveau' | 'en_cours' | 'traite'

export interface AvisSignale {
  id: string
  niveau: NiveauAvisSignale
  resume: string
  texte: string
  statut: StatutAvisSignale
  noteTraitement: string | null
  traiteAt: string | null
  createdAt: string
  sfNom: string | null
}

export function useAvisSignales() {
  return useQuery({
    queryKey: ['avis_signales'] as const,
    queryFn: async (): Promise<AvisSignale[]> => {
      const { data, error } = await supabase
        .from('avis_signales')
        .select('id, niveau, resume, texte, statut, note_traitement, traite_at, created_at, sf:users!sf_id(nom, prenom)')
        .order('created_at', { ascending: false })
        .limit(200)
      if (error) throw error
      return (data ?? []).map(r => {
        const sf = r.sf as unknown as { nom: string; prenom: string } | null
        return {
          id: r.id as string,
          niveau: r.niveau as NiveauAvisSignale,
          resume: r.resume as string,
          texte: r.texte as string,
          statut: r.statut as StatutAvisSignale,
          noteTraitement: r.note_traitement as string | null,
          traiteAt: r.traite_at as string | null,
          createdAt: r.created_at as string,
          // « la sage N'guessan » : le nom, jamais le prénom seul.
          sfNom: sf ? `${sf.nom} ${sf.prenom}` : null,
        }
      })
    },
    refetchInterval: 60_000,
  })
}

export function useTraiterAvisSignale() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, statut, note }: { id: string; statut: StatutAvisSignale; note?: string }) => {
      const { error } = await supabase.rpc('traiter_avis_signale', { p_id: id, p_statut: statut, p_note: note ?? '' })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['avis_signales'] })
    },
    onError: error => {
      toast.error(mapErrorToFrench(error))
    },
  })
}
