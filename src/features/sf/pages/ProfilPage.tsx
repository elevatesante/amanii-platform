import { useEffect, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { useAvailability } from '@/features/sf/hooks/useAvailability'
import { AvailabilityGrid, AvailabilityGridSkeleton } from '@/features/sf/components/AvailabilityGrid'
import { InstallAppButton } from '@/components/InstallAppButton'
import { NotificationsToggle } from '@/components/NotificationsToggle'
import { ChangerCodeModal } from '@/components/ChangerCodeModal'
import { ConfirmationDispo } from '@/features/sf/components/ConfirmationDispo'

function IconKey(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <circle cx="7.5" cy="15.5" r="4.5" />
      <path d="M10.7 12.3L21 2M16 7l3 3M18 5l2 2" />
    </svg>
  )
}

function IconLogOut(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  )
}

export function ProfilPage() {
  const { signOut } = useAuth()
  const [params, setParams] = useSearchParams()
  const confirmer = params.get('confirmer')
  // Depuis la notification du dimanche soir, on ouvre directement la semaine qui arrive.
  const [weekOffset, setWeekOffset] = useState(() =>
    (params.get('semaine') === '1' || confirmer === 'semaine') && new Date().getDay() === 0 ? 1 : 0,
  )
  const [showSkeleton, setShowSkeleton] = useState(false)
  const [savedSignal, setSavedSignal] = useState(0)
  const [changerCodeOuvert, setChangerCodeOuvert] = useState(false)

  const {
    slots,
    indisponible,
    isLoading,
    isSlotPending,
    isTogglePending,
    isCopierPending,
    sfId,
    setSlot,
    toggleIndisponible,
    copierSurSemaines,
  } = useAvailability(() => setSavedSignal((n) => n + 1), weekOffset)

  useEffect(() => {
    if (!isLoading) { setShowSkeleton(false); return }
    const t = setTimeout(() => setShowSkeleton(true), 300)
    return () => clearTimeout(t)
  }, [isLoading])

  return (
    <div className="pt-6 pb-8 flex flex-col gap-6">
      <h1 className="font-display font-bold text-scale-lg text-text-primary">Disponibilités</h1>

      {sfId && (confirmer === 'jour' || confirmer === 'semaine') && (
        <ConfirmationDispo
          key={confirmer}
          sfId={sfId}
          confirmer={confirmer}
          dejaOui={params.get('reponse') === 'oui'}
          onFermer={() => setParams({}, { replace: true })}
        />
      )}

      {showSkeleton ? (
        <AvailabilityGridSkeleton />
      ) : !isLoading && sfId ? (
        <AvailabilityGrid
          slots={slots}
          indisponible={indisponible}
          isMutating={isSlotPending}
          isTogglePending={isTogglePending}
          isCopierPending={isCopierPending}
          savedSignal={savedSignal}
          weekOffset={weekOffset}
          onWeekChange={(delta) => setWeekOffset((o) => Math.max(0, Math.min(3, o + delta)))}
          onSetSlot={(date, creneau, selected) => setSlot({ date, creneau, selected })}
          onToggleIndisponible={() => toggleIndisponible(indisponible)}
          onCopierSemaines={() => copierSurSemaines({ slots, nbSemaines: 3 })}
        />
      ) : null}

      <div className="border-t border-border pt-4">
        <Link to="/sf/contrat" className="flex items-center gap-2 text-text-secondary font-body font-medium text-scale-sm hover:text-brand-primary transition-colors min-h-[44px]">
          📄 Mon contrat
        </Link>
        <Link to="/sf/impact" className="flex items-center gap-2 text-text-secondary font-body font-medium text-scale-sm hover:text-brand-primary transition-colors min-h-[44px]">
          💜 Mon impact
        </Link>
      </div>

      <div className="border-t border-border pt-4">
        <InstallAppButton />
      </div>

      <div className="border-t border-border pt-4">
        <NotificationsToggle />
      </div>

      <div className="border-t border-border pt-4">
        <button
          type="button"
          onClick={() => setChangerCodeOuvert(true)}
          className="flex items-center gap-2 text-text-secondary font-body font-medium text-scale-sm hover:text-brand-primary transition-colors min-h-[44px]"
        >
          <IconKey className="w-5 h-5" />
          Changer mon code
        </button>
        <ChangerCodeModal isOpen={changerCodeOuvert} onClose={() => setChangerCodeOuvert(false)} mode="pin" />
      </div>

      <div className="border-t border-border pt-4">
        <button
          type="button"
          onClick={signOut}
          className="flex items-center gap-2 text-text-secondary font-body font-medium text-scale-sm hover:text-brand-primary transition-colors min-h-[44px]"
        >
          <IconLogOut className="w-5 h-5" />
          Déconnexion
        </button>
      </div>
    </div>
  )
}
