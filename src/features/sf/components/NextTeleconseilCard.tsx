import { Card, StatusBadge } from '@/components/ui'
import { formatDateFr } from '@/lib/utils'
import type { TeleconseilStatus } from '@/types/app'

interface NextTeleconseilCardProps {
  identifiantUnique: string
  statut: TeleconseilStatus
  heureDispatch: string
  onClick?: () => void
}

export function NextTeleconseilCard({
  identifiantUnique,
  statut,
  heureDispatch,
  onClick,
}: NextTeleconseilCardProps) {
  return (
    <Card onClick={onClick} className="flex items-center justify-between gap-3">
      <div className="flex flex-col gap-1 min-w-0">
        <span className="text-scale-xs font-body text-text-hint">Prochain RDV</span>
        <span className="text-scale-md font-display font-bold text-text-primary">
          {identifiantUnique}
        </span>
        <span className="text-scale-sm font-body text-text-hint">
          {formatDateFr(heureDispatch)}
        </span>
      </div>
      <div className="flex-shrink-0">
        <StatusBadge status={statut} />
      </div>
    </Card>
  )
}
