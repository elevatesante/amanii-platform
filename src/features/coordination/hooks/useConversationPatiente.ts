import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

export interface MessageConversation {
  deBot: boolean
  texte: string
}

// Messages échangés entre la patiente et le bot WhatsApp (+1), pour voir sur la page Suivi
// ce qui lui a déjà été envoyé (Sophietall, 2026-10-19). Le WhatsApp du 05 85 est géré à la
// main dans l'application WhatsApp : ses messages ne sont pas en base.
function variantes(tel: string): string[] {
  const chiffres = tel.replace(/\D/g, '')
  const local = chiffres.startsWith('225') && chiffres.length === 13 ? chiffres.slice(3) : chiffres
  return [...new Set([tel, local, `+225${local}`, `225${local}`, `+${chiffres}`])]
}

export function useConversationPatiente(tel: string, actif: boolean) {
  return useQuery({
    queryKey: ['suivis', 'conversation', tel] as const,
    enabled: actif,
    retry: 0,
    staleTime: 60_000,
    queryFn: async (): Promise<MessageConversation[] | null> => {
      const { data, error } = await supabase
        .from('whatsapp_conversations')
        .select('messages')
        .in('tel', variantes(tel))
        .limit(1)
        .maybeSingle()
      if (error || !data) return null
      return ((data.messages ?? []) as Array<{ role: string; content: string | Array<{ type: string; text?: string }> }>)
        .map((m) => ({
          deBot: m.role === 'assistant',
          texte: typeof m.content === 'string'
            ? m.content
            : m.content.filter((b) => b.type === 'text' && b.text).map((b) => b.text).join('\n'),
        }))
        .filter((m) => m.texte.trim() !== '')
    },
  })
}
