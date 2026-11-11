import { Button } from '@/components/ui'
import { usePushSubscription } from '@/hooks/usePushSubscription'

function IconBell(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 01-3.46 0" />
    </svg>
  )
}

export function NotificationsToggle() {
  const { permission, isSubscribing, subscribe } = usePushSubscription()

  // Plutôt qu'un bloc vide : sur iPhone, le cas le plus fréquent est une app ouverte depuis
  // Safari au lieu de l'icône de l'écran d'accueil (Apple n'autorise le push qu'aux apps
  // installées) — la coordinatrice est restée sans notifications sans le savoir
  // (Sophietall, 2026-09-24).
  if (permission === 'unsupported') {
    return (
      <p className="font-body text-scale-sm text-text-hint">
        Notifications indisponibles ici. Sur iPhone : ouvre Amanii dans Safari, touche le bouton Partager puis « Sur l'écran d'accueil », et ouvre l'app depuis cette nouvelle icône. Sur Android : ouvre Amanii dans Chrome.
      </p>
    )
  }

  if (permission === 'granted') {
    // Le rattrapage silencieux (usePushSubscription) ne fonctionne pas partout : sur iOS,
    // (re)créer l'abonnement exige un vrai clic (contrainte Apple, une simple ouverture de
    // page ne suffit pas). Sans bouton ici, une personne dont l'abonnement a expiré ou n'a
    // jamais été créé pour de bon restait bloquée indéfiniment sur "Notifications activées"
    // sans aucun moyen de relancer (Sophietall, 2026-08-28).
    return (
      <div className="flex flex-col gap-2">
        <p className="flex items-center gap-2 font-body text-scale-sm text-text-secondary">
          <IconBell className="w-5 h-5" />
          Notifications activées
        </p>
        <Button variant="secondary" size="sm" loading={isSubscribing} onClick={subscribe}>
          Vérifier / réactiver l'abonnement
        </Button>
      </div>
    )
  }

  if (permission === 'denied') {
    return (
      <p className="font-body text-scale-sm text-text-hint">
        Notifications bloquées — active-les dans les réglages de ton navigateur pour être alertée des nouvelles demandes.
      </p>
    )
  }

  return (
    <Button variant="secondary" fullWidth loading={isSubscribing} onClick={subscribe}>
      <IconBell className="w-5 h-5" />
      Activer les notifications
    </Button>
  )
}
