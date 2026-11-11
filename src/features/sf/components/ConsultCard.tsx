import { useEffect, useState } from 'react'
import { differenceInCalendarDays, format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { Button, Card, StatusBadge, Skeleton, toast } from '@/components/ui'
import { formatDateFr } from '@/lib/utils'
import { useTeleconseilTel } from '@/features/sf/hooks/useTeleconseils'
import type { Teleconseil, InfosSuivi } from '@/features/sf/hooks/useTeleconseils'
import { useSfProfil } from '@/features/sf/hooks/useSfProfil'
import { buildContactPatienteLink } from '@/lib/phone'

function useCountdown(expiresAt: string | null): number {
  const [secondsLeft, setSecondsLeft] = useState<number>(() => {
    if (!expiresAt) return Infinity
    const date = new Date(expiresAt)
    if (isNaN(date.getTime())) return 0
    return Math.max(0, Math.floor((date.getTime() - Date.now()) / 1000))
  })

  useEffect(() => {
    if (!expiresAt) return
    const date = new Date(expiresAt)
    if (isNaN(date.getTime())) return
    const compute = () => Math.max(0, Math.floor((date.getTime() - Date.now()) / 1000))
    const interval = setInterval(() => {
      const remaining = compute()
      setSecondsLeft(remaining)
      if (remaining === 0) clearInterval(interval)
    }, 1000)
    return () => clearInterval(interval)
  }, [expiresAt])

  return secondsLeft
}

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0')
  const s = (seconds % 60).toString().padStart(2, '0')
  return `${m}:${s}`
}

function IconPhone(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07A19.5 19.5 0 013.07 9.81a19.79 19.79 0 01-3.07-8.68A2 2 0 012 .96h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L6.09 8.86a16 16 0 006.29 6.29l1.17-1.17a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" />
    </svg>
  )
}

function IconCopy(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
      <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
    </svg>
  )
}

function IconWhatsApp(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.48 1.32 5L2 22l5.25-1.38a9.9 9.9 0 004.79 1.22h.01c5.46 0 9.9-4.45 9.9-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0012.04 2zm5.8 14.19c-.24.68-1.4 1.32-1.93 1.4-.5.08-1.1.11-1.78-.11-.41-.13-.94-.3-1.62-.6-2.85-1.23-4.71-4.1-4.85-4.29-.14-.19-1.16-1.54-1.16-2.93s.72-2.08.98-2.36c.24-.27.53-.34.71-.34l.51.01c.16 0 .38-.06.6.46.24.55.8 1.9.87 2.04.07.14.11.31.02.5-.08.19-.13.31-.26.48-.13.16-.27.36-.39.48-.13.13-.26.27-.11.53.14.27.63 1.03 1.35 1.67.93.83 1.71 1.09 1.98 1.21.27.13.42.11.58-.06.16-.17.68-.79.86-1.06.19-.27.37-.22.62-.13.26.09 1.6.75 1.87.89.27.13.45.19.51.3.07.11.07.63-.17 1.31z" />
    </svg>
  )
}

// Numéro patiente + bouton appeler/copier — seulement pour statut 'accepte'
function CallSection({
  teleconseilId,
  statut,
  stopPropagation,
}: {
  teleconseilId: string
  statut: Teleconseil['statut']
  stopPropagation?: boolean
}) {
  const { data: tel, isLoading: isTelLoading } = useTeleconseilTel(teleconseilId, statut)
  const { data: sfProfil, isLoading: isProfilLoading } = useSfProfil()
  if (statut !== 'accepte') return null

  const isLoading = isTelLoading || isProfilLoading

  async function handleCopy(e: React.MouseEvent) {
    e.stopPropagation()
    e.preventDefault()
    if (!tel) return
    try {
      await navigator.clipboard.writeText(tel.replace(/\s/g, ''))
      toast.success('Numéro copié !')
    } catch {
      toast.error('Impossible de copier automatiquement.')
    }
  }

  return (
    <div className="mt-3" onClick={stopPropagation ? (e) => e.stopPropagation() : undefined}>
      {isLoading ? (
        <Skeleton height={44} className="rounded-xl" />
      ) : tel ? (
        (() => {
          const { href, isWhatsApp } = buildContactPatienteLink(tel, sfProfil ?? { prenom: '', nom: '' })
          return (
            <div className="flex gap-2">
              <a
                href={href}
                className="flex-1 flex items-center justify-center gap-2 py-3 bg-brand-primary text-white rounded-xl font-body font-medium text-scale-sm"
                onClick={(e) => { e.stopPropagation() }}
              >
                {isWhatsApp ? <IconWhatsApp className="w-4 h-4" /> : <IconPhone className="w-4 h-4" />}
                {isWhatsApp ? 'WhatsApp' : 'Appeler'} — {tel}
              </a>
              <button
                type="button"
                onClick={handleCopy}
                className="flex items-center justify-center w-12 bg-surface-lavender text-brand-primary rounded-xl"
                aria-label="Copier le numéro"
              >
                <IconCopy className="w-4 h-4" />
              </button>
            </div>
          )
        })()
      ) : (
        <p className="font-body text-scale-sm text-text-hint">Numéro non disponible</p>
      )}
    </div>
  )
}

function BandeauSuivi({ suivi }: { suivi: InfosSuivi }) {
  const retard = suivi.date_suivi_suggeree
    ? differenceInCalendarDays(new Date(), parseISO(suivi.date_suivi_suggeree))
    : null
  const jour = (iso: string) => format(parseISO(iso), 'd MMM', { locale: fr })
  return (
    <div className="mt-2 rounded-lg bg-surface-lavender px-3 py-2">
      <p className="font-body font-bold text-scale-sm text-brand-primary">
        {/* Sa propre patiente : pas besoin de nommer la sage. Le nom n'apparaît que quand une
            autre sage reprend le suivi, la sage initiale n'étant pas dispo (Sophietall, 2026-10-19). */}
        🔁 {suivi.meme_sage
          ? 'Suivi de ta patiente'
          : `Suivi${suivi.sf_initiale_nom ? ` demandé par la sage ${suivi.sf_initiale_nom}` : ''}`}
        {suivi.date_suivi_suggeree ? ` pour le ${jour(suivi.date_suivi_suggeree)}` : ''}
      </p>
      {retard !== null && retard > 0 && (
        <p className="font-body font-bold text-scale-sm text-status-failed">
          En retard de {retard} jour{retard > 1 ? 's' : ''}
        </p>
      )}
      {(suivi.date_consultation || suivi.service_initial) && (
        <p className="font-body text-scale-xs text-text-secondary">
          {suivi.date_consultation ? `Consultation du ${jour(suivi.date_consultation)}` : ''}
          {suivi.date_consultation && suivi.service_initial ? ' · ' : ''}
          {suivi.service_initial ?? ''}
        </p>
      )}
    </div>
  )
}

interface ConsultCardProps {
  teleconseil: Teleconseil
  onTap: () => void
  onAccept?: () => void
  onRefuse?: () => void
}

export function ConsultCard({ teleconseil, onTap, onAccept, onRefuse }: ConsultCardProps) {
  const consulId =
    teleconseil.demandes?.identifiant_unique ??
    `#${teleconseil.id.slice(0, 8).toUpperCase()}`
  const date = formatDateFr(teleconseil.heure_dispatch)
  const secondsLeft = useCountdown(teleconseil.heure_expiration ?? null)

  const isPending = teleconseil.statut === 'en_attente_sf'
  const isAccepte = teleconseil.statut === 'accepte'
  const isExpired = isPending && secondsLeft === 0

  const rapport = teleconseil.rapports_conseil

  return (
    <Card
      onClick={!isExpired ? onTap : undefined}
      className={`min-h-[44px] ${isExpired ? 'opacity-50' : ''}`}
    >
      {/* En-tête : numéro + statut */}
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="font-display font-bold text-scale-md text-brand-primary">
          {consulId}
        </span>
        <StatusBadge status={teleconseil.statut} isExpired={isExpired} />
      </div>

      <p className="font-body text-scale-sm text-text-hint">{date}</p>

      {/* Rappel de suivi demandé par une sage-femme (Sophietall, 2026-10-19) */}
      {!rapport && teleconseil.suivi && <BandeauSuivi suivi={teleconseil.suivi} />}

      {/* Motif patiente (consultations en cours) */}
      {!rapport && teleconseil.message_patiente && (
        <div className="mt-2 pt-2 border-t border-border">
          <p className="font-body text-scale-xs text-text-hint mb-0.5">Motif</p>
          <p className="font-body text-scale-sm text-text-secondary line-clamp-2">
            {teleconseil.message_patiente}
          </p>
        </div>
      )}

      {/* Symptômes du rapport (consultations terminées) */}
      {rapport && rapport.motifs.length > 0 && (
        <div className="mt-2 pt-2 border-t border-border">
          <p className="font-body text-scale-sm text-text-secondary truncate">
            {rapport.motifs.join(' · ')}
          </p>
        </div>
      )}

      {/* Bouton appeler pour les consultations acceptées */}
      {isAccepte && (
        <CallSection
          teleconseilId={teleconseil.id}
          statut={teleconseil.statut}
          stopPropagation
        />
      )}

      {/* Compte à rebours + Accepter/Refuser */}
      {isPending && (
        <div className="mt-3">
          {teleconseil.heure_expiration && (
            <p className={`font-body text-scale-sm font-medium mb-2 ${secondsLeft < 300 ? 'text-status-failed' : 'text-text-hint'}`}>
              ⏱ {secondsLeft === 0 ? '00:00' : formatCountdown(secondsLeft)}
            </p>
          )}
          {isExpired && (
            <p className="font-body text-scale-sm text-status-failed">
              Délai expiré.
            </p>
          )}
          {!isExpired && (
            <div className="flex gap-2">
              <Button
                variant="success"
                size="md"
                className="flex-1"
                onClick={(e) => { e.stopPropagation(); onAccept?.() }}
              >
                Accepter
              </Button>
              <Button
                variant="danger"
                size="md"
                className="flex-1"
                onClick={(e) => { e.stopPropagation(); onRefuse?.() }}
              >
                Refuser
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}
