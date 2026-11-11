import { registerSW } from 'virtual:pwa-register'

// Sans ce listener, le nouveau service worker prend la main (registerType: 'autoUpdate')
// mais l'onglet déjà ouvert continue d'exécuter l'ancien JS jusqu'à une fermeture manuelle —
// on force donc un rechargement dès que le contrôleur change.
if ('serviceWorker' in navigator) {
  let refreshing = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return
    refreshing = true
    window.location.reload()
  })
}

// Le navigateur ne vérifie une mise à jour du service worker qu'à la navigation — or
// l'app est une SPA (routage client, jamais de vraie navigation), donc un onglet resté
// ouvert longtemps ne détecte jamais un nouveau déploiement tout seul. On force la
// vérification périodiquement et à chaque retour sur l'onglet.
registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (!registration) return
    setInterval(() => { registration.update() }, 60_000)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') registration.update()
    })
  },
})
