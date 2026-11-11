// Serveur injoignable (panne du VPS Supabase du 2026-10-01) : supabase-js renvoie une
// AuthRetryableFetchError dont le message dépend du navigateur — « Failed to fetch »
// (Chrome), « Load failed » (Safari/iPhone), « NetworkError… » (Firefox) — ou un statut
// 0 / 5xx. Safari tombait jusqu'ici dans le message générique « Une erreur est survenue ».
const MESSAGE_SERVEUR_INDISPONIBLE =
  "Impossible de joindre le serveur Amanii. Vérifiez votre connexion internet ; si elle fonctionne, le service est momentanément indisponible : réessayez dans quelques minutes."

export function mapErrorToFrench(error: { message?: string; code?: string; name?: string; status?: number }): string {
  const code = error.code ?? ''
  const message = error.message ?? ''
  const status = error.status

  if (
    error.name === 'AuthRetryableFetchError' ||
    status === 0 || (status !== undefined && status >= 500) ||
    /load failed|failed to fetch|networkerror/i.test(message)
  )
    return MESSAGE_SERVEUR_INDISPONIBLE

  if (code === 'invalid_credentials' || message.includes('Invalid login credentials'))
    return 'Identifiant ou mot de passe incorrect.'
  if (code === 'email_not_confirmed')
    return 'Compte non confirmé. Contactez votre coordinatrice.'
  if (code === 'too_many_requests' || message.includes('rate limit'))
    return 'Trop de tentatives. Attendez quelques minutes.'
  if (message.includes('JWT expired') || message.includes('session_expired'))
    return 'Votre session a expiré, veuillez vous reconnecter.'
  if (message.includes('network') || message.includes('fetch'))
    return 'Connexion indisponible. Vérifiez votre réseau.'

  return 'Une erreur est survenue. Veuillez réessayer.'
}
