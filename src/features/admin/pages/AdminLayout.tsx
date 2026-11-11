import { useState, useEffect } from 'react'
import { Outlet, NavLink, useLocation } from 'react-router-dom'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { ChangerCodeModal } from '@/components/ChangerCodeModal'
import { NavBadge } from '@/components/NavBadge'
import { useCompteursAFaire } from '@/features/admin/hooks/useCompteursAFaire'

// ── Icônes SVG inline ─────────────────────────────────────────────────────────

function IconHome(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
      <polyline points="9 22 9 12 15 12 15 22" />
    </svg>
  )
}

function IconChart(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <line x1="18" y1="20" x2="18" y2="10" />
      <line x1="12" y1="20" x2="12" y2="4" />
      <line x1="6" y1="20" x2="6" y2="14" />
    </svg>
  )
}

function IconUsers(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 00-3-3.87" />
      <path d="M16 3.13a4 4 0 010 7.75" />
    </svg>
  )
}

function IconPhone(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07A19.5 19.5 0 013.07 9.81a19.79 19.79 0 01-3.07-8.68A2 2 0 012 .96h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L6.09 8.86a16 16 0 006.29 6.29l1.17-1.17a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" />
    </svg>
  )
}

function IconCreditCard(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="1" y="4" width="22" height="16" rx="2" ry="2" />
      <line x1="1" y1="10" x2="23" y2="10" />
    </svg>
  )
}

function IconBook(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M4 19.5A2.5 2.5 0 016.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z" />
    </svg>
  )
}

function IconHeart(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" />
    </svg>
  )
}

function IconCalendar(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  )
}

function IconMapPin(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  )
}

function IconUserPlus(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
      <circle cx="12" cy="7" r="4" />
      <line x1="19" y1="8" x2="19" y2="14" />
      <line x1="22" y1="11" x2="16" y2="11" />
    </svg>
  )
}

function IconList(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <line x1="8" y1="6" x2="21" y2="6" />
      <line x1="8" y1="12" x2="21" y2="12" />
      <line x1="8" y1="18" x2="21" y2="18" />
      <line x1="3" y1="6" x2="3.01" y2="6" />
      <line x1="3" y1="12" x2="3.01" y2="12" />
      <line x1="3" y1="18" x2="3.01" y2="18" />
    </svg>
  )
}

function IconMessageCircle(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z" />
    </svg>
  )
}

function IconSettings(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z" />
    </svg>
  )
}

function IconLogout(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  )
}

function IconMenu(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <line x1="3" y1="6" x2="21" y2="6" />
      <line x1="3" y1="12" x2="21" y2="12" />
      <line x1="3" y1="18" x2="21" y2="18" />
    </svg>
  )
}

// ── Navigation ────────────────────────────────────────────────────────────────

type CleCompteur = 'paiements' | 'file' | 'conversations'

interface NavItem {
  to: string
  label: string
  icon: (props: React.SVGProps<SVGSVGElement>) => React.ReactElement
  compteur?: CleCompteur
}

// Menu regroupé par usage (Sophietall, 2026-10-25) : ce qui demande une action chaque jour
// en haut, avec un compteur rouge ; le reste rangé par thème.
const NAV_SECTIONS: Array<{ titre: string | null; items: NavItem[] }> = [
  {
    titre: 'Au quotidien',
    items: [
      { to: '/admin/dashboard', label: 'Dashboard', icon: IconHome },
      { to: '/admin/paiements-patientes', label: 'Paiements patientes', icon: IconCreditCard, compteur: 'paiements' },
      { to: '/admin/file-attente', label: "File d'attente", icon: IconList, compteur: 'file' },
      { to: '/admin/whatsapp', label: 'Conversations WhatsApp', icon: IconMessageCircle, compteur: 'conversations' },
      { to: '/admin/suivi', label: 'Suivi', icon: IconCalendar },
    ],
  },
  {
    titre: 'Patientes',
    items: [
      { to: '/admin/patientes', label: 'Patientes', icon: IconUsers },
      { to: '/admin/consultations', label: 'Téléconseil', icon: IconPhone },
      { to: '/admin/compagnon-cycle', label: 'Compagnon de cycle', icon: IconHeart },
      { to: '/admin/avis', label: 'Avis patientes', icon: IconHeart },
    ],
  },
  {
    titre: 'Équipe',
    items: [
      { to: '/admin/sages-femmes', label: 'Annuaire sages-femmes', icon: IconHeart },
      { to: '/admin/disponibilites', label: 'Disponibilités', icon: IconCalendar },
      { to: '/admin/formations', label: 'Formations', icon: IconBook },
      { to: '/admin/contrats', label: 'Contrats', icon: IconBook },
      { to: '/admin/utilisateurs', label: 'Utilisateurs', icon: IconUserPlus },
    ],
  },
  {
    titre: 'Argent',
    items: [
      { to: '/admin/paiements', label: 'Paiements SF', icon: IconCreditCard },
      { to: '/admin/revenus', label: 'Revenus & activité', icon: IconChart },
      { to: '/admin/puces', label: 'Puces & dotations', icon: IconPhone },
    ],
  },
  {
    titre: 'Pilotage',
    items: [
      { to: '/admin/statistiques', label: 'Statistiques', icon: IconChart },
      { to: '/admin/bilan-centres', label: 'Bilan centres partenaires', icon: IconChart },
      { to: '/admin/tunnel', label: 'Tunnel de conversion', icon: IconChart },
      { to: '/admin/sources', label: 'Liens & sources', icon: IconChart },
      { to: '/admin/veille-facebook', label: 'Veille Facebook', icon: IconMessageCircle },
      { to: '/admin/centres', label: 'Centres', icon: IconMapPin },
      { to: '/admin/site', label: 'Site & appli patientes', icon: IconMessageCircle },
    ],
  },
  {
    titre: null,
    items: [{ to: '/admin/parametres', label: 'Paramètres', icon: IconSettings }],
  },
]

function Sidebar({
  adminPrenom,
  adminNom,
  onNavigate,
  onSignOut,
}: {
  adminPrenom: string
  adminNom: string
  onNavigate?: () => void
  onSignOut: () => void
}) {
  const [changerCodeOuvert, setChangerCodeOuvert] = useState(false)
  const { data: compteurs } = useCompteursAFaire()
  return (
    <div className="flex flex-col h-full w-60 bg-brand-primary">
      {/* Logo */}
      <div className="flex items-center h-16 px-4 shrink-0">
        <img src="/logo.svg" alt="Amanii PRO" className="h-8 w-auto brightness-0 invert" />
        <span className="ml-2 font-display font-bold text-scale-md text-white">Amanii PRO</span>
      </div>
      {/* Profil admin */}
      <div className="px-4 pb-3 shrink-0">
        <p className="font-body font-medium text-scale-sm text-white truncate">
          {adminPrenom} {adminNom}
        </p>
        <p className="font-body text-scale-xs text-white/70">Admin</p>
      </div>
      {/* Navigation */}
      <nav className="flex-1 px-2 py-2 overflow-y-auto" aria-label="Navigation admin">
        {NAV_SECTIONS.map(({ titre, items }, i) => (
          <div key={titre ?? i} className="mb-3">
            {titre && (
              <p className="px-4 pt-2 pb-1 font-body font-semibold text-[11px] uppercase tracking-wider text-white/50">{titre}</p>
            )}
            <div className="space-y-0.5">
              {items.map(({ to, label, icon: Icon, compteur }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-4 h-10 rounded-md font-body font-medium text-scale-sm transition-colors ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'text-white/80 hover:bg-white/10 hover:text-white'
                    }`
                  }
                >
                  <Icon className="shrink-0 w-5 h-5" aria-hidden="true" />
                  <span className="truncate">{label}</span>
                  {compteur && <NavBadge nombre={compteurs?.[compteur]} />}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      {/* Déconnexion */}
      <div className="px-2 py-4 shrink-0">
        <button
          onClick={() => setChangerCodeOuvert(true)}
          className="flex items-center px-4 h-10 w-full rounded-md font-body text-scale-sm text-white/80 hover:bg-white/10 hover:text-white transition-colors"
        >
          Changer mon mot de passe
        </button>
        <ChangerCodeModal isOpen={changerCodeOuvert} onClose={() => setChangerCodeOuvert(false)} mode="mot_de_passe" />
        <button
          onClick={onSignOut}
          className="flex items-center gap-3 px-4 h-12 w-full rounded-md font-body text-scale-base text-white/80 hover:bg-white/10 hover:text-white transition-colors"
        >
          <IconLogout className="shrink-0 w-5 h-5" aria-hidden="true" />
          Déconnexion
        </button>
      </div>
    </div>
  )
}

// ── Layout principal ──────────────────────────────────────────────────────────

export function AdminLayout() {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const location = useLocation()
  const { session, signOut } = useAuth()

  const adminNom = (session?.user?.user_metadata?.nom as string) ?? ''
  const adminPrenom = (session?.user?.user_metadata?.prenom as string) ?? ''

  useEffect(() => {
    setDrawerOpen(false)
  }, [location.pathname])

  return (
    <div className="flex min-h-screen bg-surface-base">
      {/* Sidebar desktop — cachée sur mobile */}
      <div className="hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 z-30">
        <Sidebar adminPrenom={adminPrenom} adminNom={adminNom} onSignOut={signOut} />
      </div>

      {/* Overlay drawer mobile */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden"
          style={{ backgroundColor: 'rgba(26,10,46,0.5)' }}
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Drawer panel mobile */}
      <div
        id="admin-nav-drawer"
        className={`fixed inset-y-0 left-0 z-50 flex flex-col w-60 lg:hidden transform transition-transform duration-150 ease-out ${
          drawerOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Menu de navigation admin"
      >
        <Sidebar
          adminPrenom={adminPrenom}
          adminNom={adminNom}
          onNavigate={() => setDrawerOpen(false)}
          onSignOut={signOut}
        />
      </div>

      {/* Contenu principal */}
      <div className="flex flex-col flex-1 lg:pl-60">
        {/* Header mobile avec hamburger */}
        <header className="sticky top-0 z-30 flex items-center h-14 px-4 bg-brand-primary border-b border-white/10 lg:hidden">
          <button
            onClick={() => setDrawerOpen(true)}
            className="p-2 rounded-md text-white/80 hover:text-white"
            aria-label="Ouvrir le menu"
            aria-expanded={drawerOpen}
            aria-controls="admin-nav-drawer"
          >
            <IconMenu className="w-6 h-6" />
          </button>
          <span className="ml-3 font-display font-bold text-scale-md text-white">Amanii PRO</span>
        </header>
        <main className="flex-1 overflow-y-auto p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
