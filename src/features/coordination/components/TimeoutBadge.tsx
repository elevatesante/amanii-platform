export function TimeoutBadge() {
  return (
    <span
      className="absolute -top-1 -left-1 w-2 h-2 bg-error rounded-full animate-pulse [animation-duration:1.5s]"
      aria-label="Demande en attente depuis plus de 15 minutes"
    />
  )
}
