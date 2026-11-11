import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '@/features/auth/hooks/useAuth'
import type { UserRole } from '@/types/app'

interface Props {
  role: UserRole | UserRole[]
}

export function AuthGuard({ role }: Props) {
  const { session, role: userRole, loading } = useAuth()

  // Attendre la résolution de la session pour éviter un flash de redirection
  if (loading) return null

  if (!session) {
    return (
      <Navigate
        to="/login"
        state={{ message: 'Votre session a expiré, veuillez vous reconnecter.' }}
        replace
      />
    )
  }

  const allowed = Array.isArray(role)
    ? role.includes(userRole as UserRole)
    : userRole === role

  if (!allowed) {
    return <Navigate to="/unauthorized" replace />
  }

  return <Outlet />
}
