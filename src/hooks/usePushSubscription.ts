import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/components/ui'
import { useAuth } from '@/features/auth/hooks/useAuth'

function isPushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

// Les erreurs Supabase (PostgrestError) sont de simples objets `{ message, details, hint,
// code }`, pas des instances d'Error — `String(err)` donne alors "[object Object]", sans
// aucune info utile (bug trouvé le 2026-08-28, Sophietall : message d'erreur illisible reçu
// par la coordinatrice). On extrait ici le meilleur message disponible quelle que soit la
// forme exacte de l'erreur (Error, DOMException, PostgrestError, ou autre).
function extraireMessageErreur(err: unknown): string {
  if (err instanceof Error) return err.message
  if (typeof err === 'object' && err !== null) {
    const obj = err as Record<string, unknown>
    const parts = [obj.message, obj.code, obj.details, obj.hint].filter((v) => typeof v === 'string' && v)
    if (parts.length > 0) return parts.join(' — ')
    try {
      return JSON.stringify(obj)
    } catch {
      return String(err)
    }
  }
  return String(err)
}

// L'API Push attend la clé VAPID en Uint8Array, pas en base64url brut.
function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; i++) outputArray[i] = rawData.charCodeAt(i)
  return outputArray
}

// Coeur de l'abonnement, sans gestion de permission ni toasts — utilisé à la fois par le
// clic explicite (subscribe ci-dessous) et par le rattrapage silencieux au chargement.
//
// Passe par un endpoint serveur (api/push/register-subscription.ts) plutôt qu'un upsert
// direct du client (Sophietall, 2026-08-28) : un même endpoint push (= un même appareil/
// navigateur) peut avoir appartenu à un autre compte auparavant (test, changement
// d'utilisatrice sur le même téléphone...), et la policy RLS "own_update" bloque alors
// l'upsert avec l'erreur Postgres 42501 ("new row violates row-level security policy"),
// sans aucun moyen de la contourner avec la clé anon côté client. Le serveur (service_role)
// peut réassigner proprement l'abonnement au bon compte.
async function ensureSubscriptionSaved(accessToken: string): Promise<void> {
  const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined
  if (!vapidPublicKey) throw new Error('VITE_VAPID_PUBLIC_KEY manquant')

  const registration = await navigator.serviceWorker.ready
  const existing = await registration.pushManager.getSubscription()
  const subscription =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      // Cast nécessaire : le typage TS de Uint8Array (buffer: ArrayBufferLike, incluant
      // SharedArrayBuffer) est plus large que BufferSource attendu par l'API Push —
      // incompatibilité de typage uniquement, la valeur est un vrai ArrayBuffer ici.
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
    }))

  const json = subscription.toJSON()
  const res = await fetch('/api/push/register-subscription', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({
      endpoint: subscription.endpoint,
      p256dh: json.keys?.p256dh ?? '',
      authKey: json.keys?.auth ?? '',
    }),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.error || `échec enregistrement abonnement (${res.status})`)
  }
}

export function usePushSubscription() {
  const { session } = useAuth()
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(
    isPushSupported() ? Notification.permission : 'unsupported',
  )
  const [isSubscribing, setIsSubscribing] = useState(false)

  // Bug trouvé le 2026-08-28 (Sophietall) : le bandeau "Notifications activées" ne reflète
  // que la permission navigateur (accordée une fois pour toutes), pas la réussite réelle de
  // l'enregistrement en base — un abonnement peut échouer silencieusement (réseau, Safari...)
  // sans que rien ne le signale, et comme la permission reste "granted", le bouton pour
  // réessayer ne réapparaît jamais. Constaté en prod : l'admin avait "granted" côté navigateur
  // mais zéro ligne dans push_subscriptions. On retente donc silencieusement (sans re-demander
  // la permission, déjà accordée = pas de pop-up) à chaque chargement tant que la permission
  // est déjà accordée — idempotent (getSubscription réutilise l'existant, upsert sur endpoint).
  useEffect(() => {
    if (!isPushSupported() || Notification.permission !== 'granted' || !session?.access_token) return
    ensureSubscriptionSaved(session.access_token).catch((err) => {
      console.error('[usePushSubscription] rattrapage silencieux échoué', err)
    })
  }, [session?.access_token])

  // Ne jamais appeler Notification.requestPermission() automatiquement au chargement —
  // uniquement sur clic explicite (meilleur taux d'acceptation, et évite un pop-up
  // navigateur intrusif dès la connexion).
  const subscribe = useCallback(async () => {
    // Bug trouvé le 2026-08-28 (Sophietall) : un clic qui ne fait "rien du tout" (pas même
    // un message d'erreur) est le pire cas possible côté utilisatrice — impossible à
    // diagnostiquer à distance. Ces deux sorties anticipées sont désormais TOUJOURS
    // signalées, même si elles ne devraient normalement jamais arriver derrière un bouton
    // déjà affiché.
    if (!isPushSupported()) {
      toast.error('Notifications non prises en charge par ce navigateur.')
      return
    }
    if (!session?.access_token) {
      toast.error('Session non chargée — réessaie dans quelques secondes ou recharge la page.')
      return
    }
    setIsSubscribing(true)
    try {
      const permissionResult = await Notification.requestPermission()
      setPermission(permissionResult)
      if (permissionResult !== 'granted') return

      await ensureSubscriptionSaved(session.access_token)
      toast.success('Notifications activées 🎉')
    } catch (err) {
      console.error('[usePushSubscription] échec subscribe', err)
      const detail = extraireMessageErreur(err)
      toast.error(`Impossible d'activer les notifications (${detail}).`)
    } finally {
      setIsSubscribing(false)
    }
  }, [session?.access_token])

  return { permission, isSubscribing, subscribe }
}
