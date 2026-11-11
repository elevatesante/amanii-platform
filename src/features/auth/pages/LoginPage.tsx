import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { LoginForm } from '@/features/auth/components/LoginForm'
import { InstallAppButton } from '@/components/InstallAppButton'

export function LoginPage() {
  const { role, loading } = useAuth()
  const location = useLocation()
  const expirationMessage = (location.state as { message?: string } | null)?.message

  // Utilisatrice déjà authentifiée → redirection vers son espace
  if (!loading && role) return <Navigate to="/" replace />

  return (
    <div className="min-h-screen bg-surface-soft flex flex-col">
      <div
        className="relative overflow-hidden flex flex-col items-center px-4 pt-16 pb-24"
        style={{ background: 'linear-gradient(135deg, var(--color-brand-dark), var(--color-brand-primary) 60%, var(--color-brand-secondary))' }}
      >
        <div className="pointer-events-none absolute -top-20 -right-16 w-64 h-64 rounded-full bg-white/10 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-28 -left-14 w-72 h-72 rounded-full bg-white/10 blur-3xl" aria-hidden="true" />

        <img src="/amanii-logo.png" alt="Amanii" className="relative h-20 w-auto" />
        <p className="relative mt-1 text-scale-sm text-white/85 font-body">
          Téléconseil sage-femme
        </p>
      </div>

      <div className="flex-1 flex flex-col items-center px-4 -mt-12 pb-10">
        <div className="relative z-10 w-full max-w-sm bg-surface-base rounded-2xl shadow-level-2 px-6 py-8">
          <h1 className="font-display font-bold text-scale-lg text-text-primary mb-6 text-center">
            Connexion
          </h1>
          <LoginForm expirationMessage={expirationMessage} />
        </div>

        <div className="mt-4 w-full max-w-sm">
          <InstallAppButton />
        </div>

        <p className="mt-4 text-scale-xs text-text-hint font-body text-center">
          Plateforme de téléconseil pour sages-femmes
        </p>
      </div>
    </div>
  )
}
