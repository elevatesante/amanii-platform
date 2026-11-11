import { Outlet, NavLink, useLocation } from 'react-router-dom'
import { BandeauContrat } from '@/features/sf/pages/MonContratPage'
import { OfflineBanner } from '@/components/ui'
import { useOfflineQueue } from '@/features/sf/hooks/useOfflineQueue'

function IconTeleconseils() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07A19.5 19.5 0 013.07 9.81a19.79 19.79 0 01-3.07-8.68A2 2 0 012 .96h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L6.09 8.86a16 16 0 006.29 6.29l1.17-1.17a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" />
    </svg>
  )
}

function IconGains() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="12" y1="1" x2="12" y2="23" />
      <path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" />
    </svg>
  )
}

function IconFormation() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 19.5A2.5 2.5 0 016.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z" />
    </svg>
  )
}

function IconCentres() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  )
}

function IconProfil() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  )
}

function BottomNav() {
  const { hasPending } = useOfflineQueue()
  const navClass = ({ isActive }: { isActive: boolean }) =>
    `flex flex-col items-center justify-center gap-0.5 flex-1 min-h-[44px] ${
      isActive ? 'text-brand-primary' : 'text-text-hint'
    }`

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 bg-surface-base border-t border-border z-40"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      aria-label="Navigation principale"
    >
      <div className="flex h-14">
        <NavLink to="/sf/teleconseils" className={navClass} aria-label="Téléconseils">
          <div className="relative">
            <IconTeleconseils />
            {hasPending && (
              <span
                className="absolute -top-1 -right-1 w-2 h-2 bg-warning rounded-full"
                aria-label="Données en attente de synchronisation"
              />
            )}
          </div>
          <span className="text-[11px] font-body font-medium leading-none">Téléconseils</span>
        </NavLink>

        <NavLink to="/sf/gains" className={navClass} aria-label="Gains">
          <IconGains />
          <span className="text-[11px] font-body font-medium leading-none">Gains</span>
        </NavLink>

        <NavLink to="/sf/formations" className={navClass} aria-label="Formations">
          <IconFormation />
          <span className="text-[11px] font-body font-medium leading-none">Formations</span>
        </NavLink>

        <NavLink to="/sf/centres" className={navClass} aria-label="Centres de santé">
          <IconCentres />
          <span className="text-[11px] font-body font-medium leading-none">Centres</span>
        </NavLink>

        <NavLink to="/sf/profil" className={navClass} aria-label="Profil">
          <IconProfil />
          <span className="text-[11px] font-body font-medium leading-none">Profil</span>
        </NavLink>
      </div>
    </nav>
  )
}

function SFHeader() {
  return (
    <header className="sticky top-0 z-30 flex items-center justify-end px-4 py-2.5"
      style={{ background: 'linear-gradient(135deg, var(--color-brand-dark), var(--color-brand-primary))' }}
    >
      <img
        src="/amanii-logo.png"
        alt="Amanii"
        className="h-16 w-auto opacity-90"
        style={{ filter: 'brightness(0) invert(1)' }}
      />
    </header>
  )
}

export function SFLayout() {
  const { pathname } = useLocation()
  return (
    <div className="flex flex-col min-h-screen bg-surface-base">
      <OfflineBanner />
      <SFHeader />
      <main className="flex-1 overflow-y-auto px-4 pb-20">
        {pathname !== '/sf/contrat' && <BandeauContrat />}
        <Outlet />
      </main>
      <BottomNav />
    </div>
  )
}
