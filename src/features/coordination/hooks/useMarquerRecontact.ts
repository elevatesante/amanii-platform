import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { toast } from '@/components/ui'

type Etape = 'message_envoye' | 'patiente_disponible'

interface MarquerRecontactInput {
  suiviId: string
  etape: Etape
  annuler?: boolean
}

// Recontact manuel des patientes (Sophietall, 2026-10-19) : la coordinatrice envoie le
// message depuis son WhatsApp puis le note ici. On réutilise les colonnes du message
// automatique du jour J (migration 070) — le cron ne renvoie donc pas un second message.
export function useMarquerRecontact() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ suiviId, etape, annuler }: MarquerRecontactInput) => {
      const maintenant = annuler ? null : new Date().toISOString()
      const champs = etape === 'message_envoye'
        ? { patiente_relancee_at: maintenant, ...(annuler ? { patiente_disponible_at: null } : {}) }
        : { patiente_disponible_at: maintenant }
      const { error } = await supabase
        .from('suivis')
        .update({ ...champs, updated_at: new Date().toISOString() })
        .eq('id', suiviId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['suivis', 'liste'] })
    },
    onError: (error: unknown) => {
      toast.error(mapErrorToFrench(error as { message?: string; code?: string }))
    },
  })
}
