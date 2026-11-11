import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/features/auth/hooks/useAuth'

export function UnauthorizedPage() {
  const navigate = useNavigate()
  const { signOut } = useAuth()

  const handleBack = async () => {
    await signOut()
    navigate('/login', { replace: true })
  }

  return (
    <div className="min-h-screen bg-surface-soft flex flex-col items-center justify-center px-4 text-center">
      <div className="bg-surface-base rounded-xl shadow-level-1 px-6 py-10 max-w-sm w-full">
        <h1 className="font-display font-bold text-scale-lg text-text-primary mb-3">
          Accès refusé
        </h1>
        <p className="text-scale-base text-text-secondary font-body mb-6">
          Vous n'avez pas les droits nécessaires pour accéder à cette page.
        </p>
        <button
          onClick={handleBack}
          className="h-11 rounded-full border border-brand-primary text-brand-primary font-display font-bold text-scale-base px-6"
        >
          Retour à la connexion
        </button>
      </div>
    </div>
  )
}
