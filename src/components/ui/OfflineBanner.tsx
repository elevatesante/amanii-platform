import { useEffect, useState } from 'react'

function CloudOffIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0 text-warning"
    >
      <path d="M12 2a7 7 0 0 1 6.91 5.89A5 5 0 0 1 18 18H6a6 6 0 0 1-.8-11.95" />
      <line x1="2" y1="2" x2="22" y2="22" />
    </svg>
  )
}

function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  )

  useEffect(() => {
    function handleOnline() { setIsOnline(true) }
    function handleOffline() { setIsOnline(false) }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  return isOnline
}

export function OfflineBanner() {
  const isOnline = useOnlineStatus()

  if (isOnline) return null

  return (
    <div
      role="alert"
      className="flex items-center gap-2 px-4 py-2 bg-warning-light border-b border-warning font-body text-scale-sm text-text-primary"
    >
      <CloudOffIcon />
      <span>Hors connexion — vos actions seront synchronisées à la reconnexion.</span>
    </div>
  )
}
