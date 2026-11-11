import { format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { StatusBadge } from '@/components/ui'
import type { Demande } from '../types'
import { CANAL_LABELS, SERVICE_PATIENTE_LABELS } from '../types'
import { TimeoutBadge } from './TimeoutBadge'
import { numeroTelSuspect } from '@/lib/phone'

const TIMEOUT_MS = 15 * 60 * 1000

export function isDemandeEnTimeout(demande: Demande): boolean {
  if (demande.statut !== 'a_faire') return false
  return Date.now() - parseISO(demande.heure_saisie_systeme).getTime() > TIMEOUT_MS
}

// @sensitive — masquage partiel du numéro patiente dans la liste
function masquerTel(tel: string): string {
  if (!tel || tel.length < 6) return '••••••'
  return tel.slice(0, -4).replace(/\d/g, '•') + tel.slice(-2)
}

function formatHeure(iso: string): string {
  return format(parseISO(iso), 'HH:mm', { locale: fr })
}

interface DemandeCardProps {
  demande: Demande
  onClick?: () => void
}

export function DemandeCard({ demande, onClick }: DemandeCardProps) {
  const enTimeout = isDemandeEnTimeout(demande)
  const canalLabel = CANAL_LABELS[demande.canal] ?? demande.canal

  return (
    <div
      className="relative bg-surface-base border border-border rounded-lg p-4 shadow-[0_1px_4px_rgba(100,42,133,0.08)] w-full cursor-pointer hover:shadow-[0_2px_8px_rgba(100,42,133,0.12)] transition-shadow"
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onClick?.()
        }
      }}
      role="button"
      tabIndex={0}
      aria-label={`Demande ${demande.identifiant_unique}`}
    >
      {enTimeout && <TimeoutBadge />}

      {/* Ligne 1 : identifiant + statut */}
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="font-display font-bold text-scale-md text-text-primary">
          {demande.identifiant_unique}
        </span>
        <StatusBadge status={demande.statut} />
      </div>

      {/* Ligne 2 : canal + badges Suivi / Urgence / Service si applicable */}
      <div className="flex items-center gap-2 mb-1 flex-wrap">
        <span className="font-body text-scale-sm text-text-secondary">{canalLabel}</span>
        {demande.type === 'suivi' && (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-surface-lavender text-brand-primary font-body font-medium text-scale-sm">
            Suivi
          </span>
        )}
        {demande.urgence && (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-error/10 text-error font-body font-medium text-scale-sm">
            🚨 Urgence
          </span>
        )}
        {demande.service_type && (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-surface-lavender text-brand-primary font-body font-medium text-scale-sm">
            {SERVICE_PATIENTE_LABELS[demande.service_type]}
          </span>
        )}
      </div>

      {/* Ligne 3 : heures */}
      <div className="flex items-center gap-4 mb-1 font-body text-scale-sm text-text-hint">
        <span>Arrivée : {formatHeure(demande.heure_arrivee_patiente)}</span>
        <span>Saisie : {formatHeure(demande.heure_saisie_systeme)}</span>
      </div>

      {/* Ligne 4 : SF assignée + numéro masqué */}
      <div className="flex items-center justify-between font-body text-scale-sm">
        <span className={demande.sf_assignee ? 'text-text-secondary' : 'text-text-hint'}>
          {demande.sf_assignee
            ? `${demande.sf_assignee.prenom} ${demande.sf_assignee.nom}`
            : 'Non assignée'}
        </span>
        <span className="flex items-center gap-1.5">
          {/* @sensitive */}
          <span className="text-text-hint">{masquerTel(demande.tel)}</span>
          {numeroTelSuspect(demande.tel) && (
            <span
              className="inline-flex px-1.5 py-0.5 rounded-full bg-error/10 text-error font-body text-scale-xs"
              title="Ce numéro ne correspond pas au format attendu pour son pays — à reconfirmer avant d'appeler."
            >
              ⚠️
            </span>
          )}
        </span>
      </div>
    </div>
  )
}
