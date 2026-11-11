import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { PERIODE_CONTRAT } from './texteContrat'

export interface ContratSf {
  id: string
  sf_id: string
  periode: string
  nom_complet: string | null
  numero_ordre: string | null
  experience: string | null
  etablissement: string | null
  ville: string | null
  telephone: string | null
  signe_le: string | null
  message_envoye_le: string | null
  pdf_partage_le: string | null
}

const COLONNES = 'id, sf_id, periode, nom_complet, numero_ordre, experience, etablissement, ville, telephone, signe_le, message_envoye_le, pdf_partage_le'

// ── Côté sage-femme ─────────────────────────────────────────────────────────
export function useMonContrat() {
  const { session } = useAuth()
  const sfId = session?.user.id ?? null
  return useQuery({
    queryKey: ['contrat', 'moi', sfId, PERIODE_CONTRAT] as const,
    enabled: !!sfId,
    queryFn: async (): Promise<ContratSf | null> => {
      const { data, error } = await supabase
        .from('contrats_sf')
        .select(COLONNES)
        .eq('sf_id', sfId!)
        .eq('periode', PERIODE_CONTRAT)
        .maybeSingle()
      if (error) throw error
      return data as ContratSf | null
    },
  })
}

export interface ChampsSignature {
  nom_complet: string
  numero_ordre: string
  experience: string
  etablissement: string
  ville: string
  telephone: string
}

export function useSignerContrat() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (c: ChampsSignature) => {
      const { error } = await supabase.rpc('signer_contrat_sf', {
        p_periode: PERIODE_CONTRAT,
        p_nom_complet: c.nom_complet,
        p_numero_ordre: c.numero_ordre,
        p_experience: c.experience,
        p_etablissement: c.etablissement,
        p_ville: c.ville,
        p_telephone: c.telephone,
      })
      if (error) throw error
    },
    onSuccess: () => {
      toast.success('Contrat signé, merci 💜')
      qc.invalidateQueries({ queryKey: ['contrat'] })
    },
    onError: (e) => toast.error(mapErrorToFrench(e)),
  })
}

// ── Côté coordinatrice / admin ──────────────────────────────────────────────
export function useContratsEquipe() {
  return useQuery({
    queryKey: ['contrat', 'equipe', PERIODE_CONTRAT] as const,
    queryFn: async (): Promise<ContratSf[]> => {
      const { data, error } = await supabase.from('contrats_sf').select(COLONNES).eq('periode', PERIODE_CONTRAT)
      if (error) throw error
      return (data ?? []) as ContratSf[]
    },
  })
}

export function useMarquerContrat() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ sfId, champ, fait }: { sfId: string; champ: 'message_envoye_le' | 'pdf_partage_le'; fait: boolean }) => {
      const valeur = fait ? new Date().toISOString() : null
      const { data, error } = await supabase
        .from('contrats_sf')
        .update({ [champ]: valeur, updated_at: new Date().toISOString() })
        .eq('sf_id', sfId)
        .eq('periode', PERIODE_CONTRAT)
        .select('id')
      if (error) throw error
      if (!data || data.length === 0) {
        const { error: e2 } = await supabase
          .from('contrats_sf')
          .insert({ sf_id: sfId, periode: PERIODE_CONTRAT, [champ]: valeur })
        if (e2) throw e2
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['contrat'] }),
    onError: (e) => toast.error(mapErrorToFrench(e)),
  })
}
