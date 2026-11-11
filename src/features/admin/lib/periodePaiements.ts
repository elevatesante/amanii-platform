import {
  format, parseISO,
  startOfMonth, endOfMonth, startOfQuarter, endOfQuarter,
  startOfWeek, endOfWeek, startOfDay, endOfDay,
} from 'date-fns'
import { fr } from 'date-fns/locale'
import type { PeriodeFiltre } from '@/features/admin/types'

// Filtres de temporalité partagés par les écrans « Paiements » et « Revenus ».
export const PERIODES: { value: PeriodeFiltre; label: string }[] = [
  { value: 'semaine',      label: 'Semaine' },
  { value: 'mois',         label: 'Mois' },
  { value: 'trimestre',    label: 'Trimestre' },
  { value: 'tout',         label: 'Tout' },
  { value: 'personnalise', label: 'Personnalisé' },
]

// `gains.mois` et `paiements.mois` sont à la granularité du mois (1er jour). On borne donc
// toujours à des mois entiers ; « semaine » / « jour » retombent sur le mois courant.
export function getMoisBounds(
  periode: PeriodeFiltre,
  customDebut: string,
  customFin: string,
): { start: string | null; end: string | null } {
  const now = new Date()
  if (periode === 'jour' || periode === 'mois' || periode === 'semaine') {
    return {
      start: format(startOfMonth(now), 'yyyy-MM-dd'),
      end:   format(endOfMonth(now),   'yyyy-MM-dd'),
    }
  }
  if (periode === 'trimestre') {
    return {
      start: format(startOfQuarter(now), 'yyyy-MM-dd'),
      end:   format(endOfQuarter(now),   'yyyy-MM-dd'),
    }
  }
  if (periode === 'personnalise') {
    // `gains.mois` / `paiements.mois` valent toujours le 1er du mois. Une borne au milieu du
    // mois (ex. 03/08) exclurait tout le mois de départ (2026-08-01 < 2026-08-03) : on cale
    // donc les deux bornes sur le 1er de leur mois — le filtre travaille par mois entiers.
    return {
      start: customDebut ? format(startOfMonth(parseISO(customDebut)), 'yyyy-MM-dd') : null,
      end:   customFin   ? format(startOfMonth(parseISO(customFin)),   'yyyy-MM-dd') : null,
    }
  }
  return { start: null, end: null }
}

// Bornes AU JOUR PRÈS pour l'écran Paiements : un cycle de paie est une fenêtre de dates
// exacte (ex. 3 août → 3 sept), pas un mois calendaire. Comparées à `heure_completion` pour
// les gains et à `periode_debut`/`periode_fin` pour les versements.
export function getCycleBounds(
  periode: PeriodeFiltre,
  customDebut: string,
  customFin: string,
): { start: string | null; end: string | null } {
  const now = new Date()
  const f = (d: Date) => format(d, 'yyyy-MM-dd')
  switch (periode) {
    case 'tout':         return { start: null, end: null }
    case 'jour':         return { start: f(startOfDay(now)), end: f(endOfDay(now)) }
    case 'semaine':      return { start: f(startOfWeek(now, { weekStartsOn: 1 })), end: f(endOfWeek(now, { weekStartsOn: 1 })) }
    case 'mois':         return { start: f(startOfMonth(now)), end: f(endOfMonth(now)) }
    case 'trimestre':    return { start: f(startOfQuarter(now)), end: f(endOfQuarter(now)) }
    case 'personnalise': return { start: customDebut || null, end: customFin || null }
    default:             return { start: null, end: null }
  }
}

export function periodeLabel(periode: PeriodeFiltre, customDebut: string, customFin: string): string {
  if (periode === 'personnalise') {
    // Le filtre personnalisé travaille par mois entiers (cf. getMoisBounds) — on l'affiche donc
    // en mois, pas en dates exactes, pour ne pas laisser croire à un filtrage au jour près.
    const d = customDebut ? formatMois(format(startOfMonth(parseISO(customDebut)), 'yyyy-MM-dd')) : ''
    const f = customFin ? formatMois(format(startOfMonth(parseISO(customFin)), 'yyyy-MM-dd')) : ''
    if (d && f) return d === f ? d : `${d} → ${f}`
    if (d) return `à partir de ${d}`
    if (f) return `jusqu'à ${f}`
    return 'Personnalisé'
  }
  return PERIODES.find(p => p.value === periode)?.label ?? ''
}

export function formatMois(iso: string): string {
  try { return format(parseISO(iso), 'MMM yyyy', { locale: fr }) } catch { return iso }
}

// Libellé d'un cycle de paie (dates exactes) pour l'écran Paiements.
export function cycleLabel(periode: PeriodeFiltre, start: string | null, end: string | null): string {
  if (periode !== 'personnalise' && periode !== 'tout') {
    return PERIODES.find(p => p.value === periode)?.label ?? ''
  }
  if (!start && !end) return 'Tout'
  if (start && end) return `${formatDate(start)} → ${formatDate(end)}`
  if (start) return `à partir du ${formatDate(start)}`
  return `jusqu'au ${formatDate(end)}`
}

export function formatMoisLong(iso: string): string {
  try { return format(parseISO(iso), 'MMMM yyyy', { locale: fr }) } catch { return iso }
}

export function formatDate(iso: string | null): string {
  if (!iso) return '—'
  try { return format(parseISO(iso), 'dd/MM/yyyy') } catch { return iso }
}

export function fcfa(n: number): string {
  return `${Math.round(n).toLocaleString('fr-FR')} FCFA`
}

export function fcfaCourt(n: number): string {
  return Math.round(n).toLocaleString('fr-FR')
}
