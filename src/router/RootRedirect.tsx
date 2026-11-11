import { Navigate } from 'react-router-dom'
import { useAuth } from '@/features/auth/hooks/useAuth'

export function RootRedirect() {
  const { session, role, loading } = useAuth()
  if (loading) return null
  if (role === 'sage_femme') return <Navigate to="/sf" replace />
  if (role === 'coordinatrice') return <Navigate to="/coordination" replace />
  if (role === 'admin') return <Navigate to="/admin" replace />
  // Session active mais rôle absent (compte mal configuré) → page d'accès refusé
  if (session && !role) return <Navigate to="/unauthorized" replace />
  return <Navigate to="/login" replace />
}
