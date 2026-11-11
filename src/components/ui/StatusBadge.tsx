import type { TeleconseilStatus } from '@/types/app'
import { cn } from '@/lib/utils'

interface StatusConfig {
  label: string
  color: string
  bgRgba: string
}

const STATUS_CONFIG: Record<TeleconseilStatus, StatusConfig> = {
  a_faire:       { label: 'À faire',        color: '#9988aa', bgRgba: 'rgba(153,136,170,0.15)' },
  en_attente_sf: { label: 'Assigné',        color: '#642a85', bgRgba: 'rgba(100,42,133,0.15)'  },
  accepte:       { label: 'Confirmé',       color: '#2d9b6b', bgRgba: 'rgba(45,155,107,0.15)'  },
  realise:       { label: 'Réalisé',        color: '#2d9b6b', bgRgba: 'rgba(45,155,107,0.15)'  },
  // "Non réalisé" et "Annulé" sont fusionnés côté affichage/filtres (même cas d'usage pour la
  // coordinatrice) — les deux valeurs restent distinctes en base (historique + RPC SF).
  non_realise:   { label: 'Annulé / Non réalisé', color: '#9988aa', bgRgba: 'rgba(153,136,170,0.15)' },
  annule:        { label: 'Annulé / Non réalisé', color: '#9988aa', bgRgba: 'rgba(153,136,170,0.15)' },
  timeout_sf:    { label: 'Pas de réponse', color: '#e8930a', bgRgba: 'rgba(232,147,10,0.15)'  },
}

interface StatusBadgeProps {
  status: TeleconseilStatus
  isExpired?: boolean
  className?: string
}

export function StatusBadge({ status, isExpired, className }: StatusBadgeProps) {
  const config = isExpired
    ? { label: 'Expiré', color: '#9988aa', bgRgba: 'rgba(153,136,170,0.15)' }
    : STATUS_CONFIG[status]
  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-1 rounded-full font-body font-medium whitespace-nowrap',
        className,
      )}
      style={{
        fontSize: '11px',
        color: config.color,
        backgroundColor: config.bgRgba,
      }}
    >
      {config.label}
    </span>
  )
}

export { STATUS_CONFIG }
export type { StatusConfig }
