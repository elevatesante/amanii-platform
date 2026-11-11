import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'

export interface UpdateRapportInput {
  rapportId: string
  age: number
  sexe: string
  profession: string | null
  ville: string
  service: string
  motifs: string[]
  diagnostic: string
  dureeAppel: number
  resultat: string
  sourceDecouverte: string | null
  commentaires: string | null
}

// Réservé à l'admin (RLS "rapports_admin_update", migration 031) — corrige une erreur de
// saisie dans un rapport déjà soumis par la SF. La coordinatrice n'a pas ce droit.
export function useUpdateRapport() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (input: UpdateRapportInput) => {
      const { error } = await supabase
        .from('rapports_conseil')
        .update({
          age: input.age,
          sexe: input.sexe,
          profession: input.profession,
          ville: input.ville,
          service: input.service,
          motifs: input.motifs,
          diagnostic: input.diagnostic,
          duree_appel: input.dureeAppel,
          resultat: input.resultat,
          source_decouverte: input.sourceDecouverte,
          commentaires: input.commentaires,
        })
        .eq('id', input.rapportId)

      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'consultations'] })
      toast.success('Rapport mis à jour.')
    },
    onError: (error) => {
      toast.error(mapErrorToFrench(error))
    },
  })
}
