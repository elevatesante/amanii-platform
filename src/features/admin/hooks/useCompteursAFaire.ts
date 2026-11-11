import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

// Compteurs rouges du menu (Sophietall, 2026-10-25 : « pas facile de suivre les paiements et
// les conversations ») : ce qui attend une action, visible depuis n'importe quelle page.
export interface CompteursAFaire {
  paiements: number
  file: number
  conversations: number
}

async function compter(table: string, colonne: string, valeur: string): Promise<number> {
  const { count } = await supabase.from(table).select('*', { count: 'exact', head: true }).eq(colonne, valeur)
  return count ?? 0
}

export function useCompteursAFaire() {
  return useQuery({
    queryKey: ['compteurs-a-faire'] as const,
    refetchInterval: 30_000,
    retry: 0,
    queryFn: async (): Promise<CompteursAFaire> => {
      const [paiements, file, conversations] = await Promise.all([
        compter('paiements_patientes', 'statut', 'a_verifier'),
        compter('demandes', 'statut', 'a_faire'),
        compter('whatsapp_conversations', 'statut', 'a_prendre_en_charge'),
      ])
      return { paiements, file, conversations }
    },
  })
}
