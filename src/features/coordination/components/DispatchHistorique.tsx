import type { TeleconseilHistorique } from '../types'

const BADGE_CONFIG: Record<string, { label: string; className: string; pulse?: boolean }> = {
  refuse: {
    label: 'Refusé',
    className: 'bg-status-failed/15 text-status-failed',
  },
  timeout: {
    label: 'Timeout',
    className: 'bg-status-no-answer/15 text-status-no-answer',
  },
  en_attente_sf: {
    label: 'En attente',
    className: 'bg-surface-lavender text-brand-primary',
    pulse: true,
  },
  accepte_statut: {
    label: 'Accepté',
    className: 'bg-status-done/15 text-status-done',
  },
  annule_cc: {
    label: 'Annulé',
    className: 'bg-status-cancelled/15 text-status-cancelled',
  },
  patiente_ne_repond_pas: {
    label: 'Annulé par la SF — patiente ne répond pas',
    className: 'bg-status-cancelled/15 text-status-cancelled',
  },
  numero_incorrect: {
    label: 'Annulé par la SF — numéro incorrect',
    className: 'bg-status-cancelled/15 text-status-cancelled',
  },
  deja_prise_en_charge: {
    label: 'Annulé par la SF — déjà prise en charge',
    className: 'bg-status-cancelled/15 text-status-cancelled',
  },
}

function getBadgeKey(tc: TeleconseilHistorique): string {
  if (tc.action_sf === 'refuse') return 'refuse'
  if (tc.action_sf === 'timeout') return 'timeout'
  if (tc.action_sf === 'annule_cc') return 'annule_cc'
  if (
    tc.action_sf === 'patiente_ne_repond_pas' ||
    tc.action_sf === 'numero_incorrect' ||
    tc.action_sf === 'deja_prise_en_charge'
  ) return tc.action_sf
  if (tc.statut === 'en_attente_sf') return 'en_attente_sf'
  return 'accepte_statut'
}

interface DispatchHistoriqueProps {
  teleconseils: TeleconseilHistorique[]
}

export function DispatchHistorique({ teleconseils }: DispatchHistoriqueProps) {
  if (teleconseils.length === 0) return null

  const sorted = [...teleconseils].sort((a, b) => a.ordre_dispatch - b.ordre_dispatch)

  return (
    <section aria-label="Historique des dispatches" data-testid="dispatch-historique">
      <h3 className="font-display font-bold text-scale-sm text-text-primary mb-3">
        Historique des dispatches
      </h3>
      <ul className="space-y-2" role="list">
        {sorted.map((tc) => {
          const badgeKey = getBadgeKey(tc)
          const badge = BADGE_CONFIG[badgeKey]

          return (
            <li key={tc.id} className="flex items-center gap-2 font-body text-scale-sm">
              <span className="text-text-hint">#{tc.ordre_dispatch}</span>
              <span className="font-medium text-text-primary flex-1">
                {tc.sf.prenom} {tc.sf.nom}
              </span>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full font-body font-medium text-scale-sm ${badge.className}${badge.pulse ? ' animate-pulse' : ''}`}
              >
                {badge.label}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
