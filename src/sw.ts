/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching'
import { registerRoute } from 'workbox-routing'
import { NetworkFirst } from 'workbox-strategies'
import { ExpirationPlugin } from 'workbox-expiration'

declare let self: ServiceWorkerGlobalScope

// Sans ça, un nouveau service worker reste "en attente" tant que tous les onglets
// ouverts avec l'ancienne version ne sont pas fermés — un simple F5 ne suffit donc
// jamais à charger le nouveau code après un déploiement.
self.skipWaiting()
clientsClaim()

// Après la panne du 01-04/10/2026, des téléphones restaient sur une ancienne version (ancienne
// clé de connexion refusée → « session expirée ») : la page déjà ouverte n'avait pas l'écouteur
// controllerchange de src/pwa.ts et ne se rechargeait jamais. À l'activation d'un nouveau service
// worker, on recharge donc nous-mêmes toutes les fenêtres ouvertes.
self.addEventListener('activate', (event: ExtendableEvent) => {
  event.waitUntil(
    self.clients
      .claim()
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then((fenetres) => Promise.all(fenetres.map((fenetre) => fenetre.navigate(fenetre.url).catch(() => null)))),
  )
})

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

registerRoute(
  ({ url }) => url.origin === 'https://supabase.amanii.chat' && !url.pathname.startsWith('/auth/v1/'),
  new NetworkFirst({
    cacheName: 'supabase-api-cache',
    networkTimeoutSeconds: 10,
    plugins: [new ExpirationPlugin({ maxEntries: 50, maxAgeSeconds: 60 * 60 })],
  }),
)

interface PushPayload {
  title?: string
  body?: string
  url?: string
  // Boutons sous la notification (Android seulement ; ignorés par l'iPhone, qui ouvre `url`).
  actions?: { action: string; title: string; url: string }[]
}

self.addEventListener('push', (event: PushEvent) => {
  let data: PushPayload = {}
  try {
    data = event.data?.json() ?? {}
  } catch {
    // payload non-JSON — ignoré, on retombe sur les valeurs par défaut ci-dessous
  }

  const title = data.title ?? 'Amanii'
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: data.url ?? '/', actions: data.actions ?? [] },
      ...(data.actions?.length ? { actions: data.actions.map(({ action, title }) => ({ action, title })) } : {}),
    } as NotificationOptions),
  )
})

// Au clic sur la notification : focus un onglet déjà ouvert sur cette page si possible,
// sinon en ouvre un nouveau — c'est ce qui fait le "lien direct vers la demande".
self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close()
  const donnees = event.notification.data as { url?: string; actions?: { action: string; url: string }[] } | undefined
  const bouton = event.action ? donnees?.actions?.find((a) => a.action === event.action) : undefined
  const url = bouton?.url ?? donnees?.url ?? '/'

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        const clientUrl = new URL(client.url)
        if (clientUrl.pathname + clientUrl.search === url && 'focus' in client) {
          return client.focus()
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url)
      return undefined
    }),
  )
})
