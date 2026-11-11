import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Modal, StatusBadge, Skeleton, toast } from '@/components/ui'
import { formatDateFr } from '@/lib/utils'
import { cn } from '@/lib/utils'
import { useTeleconseilTel } from '@/features/sf/hooks/useTeleconseils'
import { useAnnulerTeleconseil } from '@/features/sf/hooks/useTeleconseilActions'
import { useSfProfil } from '@/features/sf/hooks/useSfProfil'
import { buildContactPatienteLink } from '@/lib/phone'
import type { Teleconseil } from '@/features/sf/hooks/useTeleconseils'
import { MediasPatiente } from '@/components/MediasPatiente'
import type { RaisonAnnulation } from '@/features/sf/hooks/useTeleconseilActions'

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
    setSecondsLeft(compute())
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

function PhoneSection({
  teleconseilId,
  statut,
}: {
  teleconseilId: string
  statut: Teleconseil['statut']
}) {
  const { data: tel, isLoading: isTelLoading } = useTeleconseilTel(teleconseilId, statut)
  const { data: sfProfil, isLoading: isProfilLoading } = useSfProfil()
  if (statut !== 'accepte') return null

  const isLoading = isTelLoading || isProfilLoading

  async function handleCopy() {
    if (!tel) return
    try {
      await navigator.clipboard.writeText(tel.replace(/\s/g, ''))
      toast.success('Numéro copié !')
    } catch {
      toast.error('Impossible de copier automatiquement.')
    }
  }

  return (
    <div className="mb-5">
      <p className="font-body text-scale-sm text-text-hint mb-2">Patiente</p>
      {isLoading ? (
        <Skeleton height={52} className="rounded-xl" />
      ) : tel ? (
        (() => {
          const { href, isWhatsApp } = buildContactPatienteLink(tel, sfProfil ?? { prenom: '', nom: '' })
          return (
            <div className="flex gap-2">
              <a
                href={href}
                className="flex-1 flex items-center justify-center gap-2 py-3.5 bg-brand-primary text-white rounded-xl font-body font-semibold text-scale-base"
              >
                {isWhatsApp ? <IconWhatsApp className="w-5 h-5" /> : <IconPhone className="w-5 h-5" />}
                {isWhatsApp ? 'WhatsApp' : 'Appeler'} — {tel}
              </a>
              <button
                type="button"
                onClick={handleCopy}
                className="flex items-center justify-center w-14 bg-surface-lavender text-brand-primary rounded-xl"
                aria-label="Copier le numéro"
              >
                <IconCopy className="w-5 h-5" />
              </button>
            </div>
          )
        })()
      ) : (
        <p className="font-body text-scale-base text-text-primary">—</p>
      )}
    </div>
  )
}

const RAISONS_ANNULATION: { value: RaisonAnnulation; label: string }[] = [
  { value: 'patiente_ne_repond_pas', label: 'Patiente ne répond pas' },
  { value: 'numero_incorrect', label: 'Numéro incorrect' },
  { value: 'deja_prise_en_charge', label: 'Déjà prise en charge' },
]

interface ConsultDetailProps {
  teleconseil: Teleconseil | null
  onClose: () => void
  onAccept?: () => void
  onRefuse?: () => void
}

export function ConsultDetail({ teleconseil, onClose, onAccept, onRefuse }: ConsultDetailProps) {
  const navigate = useNavigate()
  const annulerMutation = useAnnulerTeleconseil()
  const [annulationOpen, setAnnulationOpen] = useState(false)
  const [raisonAnnulation, setRaisonAnnulation] = useState<RaisonAnnulation | ''>('')

  const open = teleconseil !== null

  const consulId = teleconseil
    ? (teleconseil.demandes?.identifiant_unique ?? `#${teleconseil.id.slice(0, 8).toUpperCase()}`)
    : ''

  const hasRapport = !!teleconseil?.rapports_conseil
  const showRapportButton = teleconseil?.statut === 'accepte' && !hasRapport
  const isPending = teleconseil?.statut === 'en_attente_sf'
  const isAccepte = teleconseil?.statut === 'accepte'
  const secondsLeft = useCountdown(teleconseil?.heure_expiration ?? null)
  const isExpired = isPending && secondsLeft === 0

  function handleRapportClick() {
    onClose()
    navigate(`/sf/rapport/${teleconseil!.id}`)
  }

  function handleAnnulerConfirm() {
    if (!raisonAnnulation || !teleconseil) return
    annulerMutation.mutate(
      { id: teleconseil.id, raison: raisonAnnulation },
      {
        onSuccess: () => {
          setAnnulationOpen(false)
          setRaisonAnnulation('')
          onClose()
        },
      },
    )
  }

  return (
    <>
      <div
        className={`fixed inset-0 z-50 ${open ? 'pointer-events-auto' : 'pointer-events-none'}`}
        aria-modal={open ? 'true' : undefined}
        aria-hidden={!open}
        role="dialog"
        aria-label="Détail de la consultation"
      >
        {/* Overlay */}
        <div
          className={`absolute inset-0 bg-black/50 transition-opacity duration-150 ease-out ${
            open ? 'opacity-100' : 'opacity-0'
          }`}
          onClick={onClose}
        />

        {/* Panneau slide-up */}
        <div
          className={`absolute bottom-0 left-0 right-0 bg-surface-base rounded-t-2xl p-6 max-h-[90vh] overflow-y-auto transition-transform duration-150 ease-out ${
            open ? 'translate-y-0' : 'translate-y-full'
          }`}
        >
          {teleconseil && (
            <>
              {/* En-tête */}
              <div className="flex items-center justify-between mb-5">
                <p className="font-display font-bold text-scale-md text-brand-primary">
                  {consulId}
                </p>
                <StatusBadge status={teleconseil.statut} />
              </div>

              {/* Date */}
              <div className="mb-4">
                <p className="font-body text-scale-sm text-text-hint mb-1">Date</p>
                <p className="font-body text-scale-base text-text-primary">
                  {formatDateFr(teleconseil.heure_dispatch)}
                </p>
              </div>

              {/* Motif de consultation entré par la coordinatrice */}
              {teleconseil.message_patiente && (
                <div className="mb-4 bg-surface-lavender rounded-xl px-4 py-3">
                  <p className="font-body text-scale-sm text-brand-primary font-medium mb-1">Motif de consultation</p>
                  <p className="font-body text-scale-base text-text-primary whitespace-pre-wrap">
                    {teleconseil.message_patiente}
                  </p>
                </div>
              )}

              {/* Photos / audios envoyés par la patiente sur WhatsApp (migration 079) */}
              <div className="mb-4">
                <MediasPatiente demandeId={teleconseil.demande_id} />
              </div>

              {/* Compte à rebours */}
              {isPending && teleconseil.heure_expiration && (
                <div className="mb-4">
                  <p className={`font-body text-scale-sm font-medium ${secondsLeft < 300 ? 'text-status-failed' : 'text-text-hint'}`}>
                    ⏱ {secondsLeft === 0 ? '00:00' : formatCountdown(secondsLeft)}
                  </p>
                </div>
              )}

              {/* Numéro patiente + bouton Appeler — @sensitive */}
              <PhoneSection
                teleconseilId={teleconseil.id}
                statut={teleconseil.statut}
              />

              {/* Accept/Refuse pour en_attente_sf */}
              {isPending && !isExpired && (
                <div className="flex flex-col gap-3 mb-4">
                  <Button variant="success" size="md" className="w-full" onClick={onAccept}>
                    Accepter
                  </Button>
                  <Button variant="danger" size="md" className="w-full" onClick={onRefuse}>
                    Refuser
                  </Button>
                </div>
              )}

              {/* Rapport obligatoire + bouton Rédiger */}
              {showRapportButton && (
                <div className="mb-4 flex flex-col gap-3">
                  <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5">
                    <p className="font-body text-scale-sm text-amber-700">
                      ⚠️ Rapport obligatoire avant le prochain téléconseil.
                    </p>
                  </div>
                  <Button variant="primary" size="md" className="w-full" onClick={handleRapportClick}>
                    Rédiger le rapport
                  </Button>
                </div>
              )}

              {/* Bouton Annuler — pour statut accepte */}
              {isAccepte && (
                <div className="mb-4">
                  <button
                    type="button"
                    onClick={() => setAnnulationOpen(true)}
                    className="w-full py-3 rounded-xl border border-red-300 text-red-600 font-body font-medium text-scale-sm hover:bg-red-50 transition-colors"
                  >
                    Annuler la consultation
                  </button>
                </div>
              )}

              {/* Motifs du rapport pour consultations terminées (accès simplifié) */}
              {hasRapport && teleconseil.rapports_conseil && teleconseil.rapports_conseil.motifs.length > 0 && (
                <div className="border-t border-border pt-4 mb-4">
                  <p className="font-body text-scale-sm text-text-hint mb-2">
                    Motifs de la consultation
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {teleconseil.rapports_conseil.motifs.map((motif) => (
                      <span
                        key={motif}
                        className="px-3 py-1 bg-surface-lavender rounded-full font-body text-scale-sm text-brand-primary"
                      >
                        {motif}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Fermer */}
              <Button variant="secondary" size="md" className="w-full" onClick={onClose}>
                Fermer
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Modal d'annulation */}
      <Modal
        isOpen={annulationOpen}
        title="Annuler la consultation"
        onClose={() => { setAnnulationOpen(false); setRaisonAnnulation('') }}
        onConfirm={handleAnnulerConfirm}
        confirmLabel={annulerMutation.isPending ? 'Annulation…' : 'Confirmer'}
        cancelLabel="Retour"
        variant="danger"
        loading={annulerMutation.isPending}
      >
        <div className="flex flex-col gap-3 mt-2">
          <p className="font-body text-scale-sm text-text-secondary mb-1">
            Quelle est la raison ?
          </p>
          {RAISONS_ANNULATION.map((r) => (
            <label
              key={r.value}
              className={cn(
                'flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors',
                raisonAnnulation === r.value
                  ? 'border-brand-primary bg-surface-lavender'
                  : 'border-border hover:bg-surface-soft',
              )}
            >
              <input
                type="radio"
                name="raison"
                value={r.value}
                checked={raisonAnnulation === r.value}
                onChange={() => setRaisonAnnulation(r.value as RaisonAnnulation)}
                className="accent-brand-primary"
              />
              <span className="font-body text-scale-sm text-text-primary">{r.label}</span>
            </label>
          ))}
        </div>
      </Modal>
    </>
  )
}
