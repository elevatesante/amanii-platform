import type { Demande } from '../types'
import { estDemandeChatbot } from '../types'

// Signale une demande créée automatiquement par le chatbot WhatsApp (et non saisie à la
// main), pour ne pas mélanger les deux circuits tant qu'ils coexistent.
export function BadgeChatbot({ demande }: { demande: Pick<Demande, 'created_by'> }) {
  if (!estDemandeChatbot(demande)) return null
  return (
    <span
      className="inline-flex px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-800 font-body text-scale-xs font-medium"
      title="Demande créée automatiquement par le chatbot WhatsApp (pas saisie à la main). Vérifier qu'elle ne fait pas doublon avec une demande déjà saisie pour cette patiente."
    >
      🤖 Chatbot
    </span>
  )
}
