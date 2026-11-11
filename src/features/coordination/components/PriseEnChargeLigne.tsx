import { priseEnCharge, type PriseEnChargeSource } from '../types'

export function PriseEnChargeLigne({ demande, className = '' }: { demande: PriseEnChargeSource; className?: string }) {
  const p = priseEnCharge(demande)
  if (!p) return null
  return (
    <div className={`font-body text-scale-xs text-text-hint ${className}`}>
      {p.label} <span className="font-medium text-text-secondary">{p.nom}</span>
    </div>
  )
}
