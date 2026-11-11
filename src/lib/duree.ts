// Durée d'attente lisible (Sophietall, 2026-10-25) : « 7221 min » ne parle à personne,
// on affiche « 5 j 0 h » ou « 3 h 20 » à la place.
export function formatDuree(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  const jours = Math.floor(minutes / 1440)
  const heures = Math.floor((minutes % 1440) / 60)
  const min = minutes % 60
  if (jours > 0) return `${jours} j ${heures} h`
  return `${heures} h ${String(min).padStart(2, '0')}`
}
