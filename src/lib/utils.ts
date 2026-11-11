import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { format, isValid } from 'date-fns'

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
import { fr } from 'date-fns/locale'

export function formatDateFr(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date
  if (!isValid(d)) return '—'
  return format(d, "EEE. d MMMM 'à' HH'h'mm", { locale: fr })
}

export function formatMontantFCFA(montant: number): string {
  return `${montant.toLocaleString('fr-FR')} FCFA`
}

// Détecte les structures SSU SAJ (prioritaires dans la liste proposée à la SF),
// que la donnée source ait ou non une colonne dédiée — repli sur le nom.
export function isSsuSaj(nom: string): boolean {
  return /\bsaj\b/i.test(nom)
}

// Caractères Unicode invisibles / de contrôle de direction + trait d'union
// conditionnel (U+00AD) — reprend la plage de src/lib/phone.ts. Fréquents dans des
// libellés copiés-collés ou importés depuis un formulaire externe ; invisibles à
// l'œil mais suffisent à faire compter deux fois la même catégorie dans un graphe.
const CARACTERES_INVISIBLES_RE = /[\u00AD\u200B-\u200F\u2060-\u2069\u202A-\u202E\uFEFF]/g

// Variantes de libellés connues -> forme canonique (celle de MOTIFS_ECHANGE dans
// StepTeleconseil.tsx). A completer si d'autres apparaissent a l'usage.
const ALIAS_LIBELLES: Record<string, string> = {
  'Grossesse indésirable': 'Grossesse indésirée',
}

// Nettoie un libellé pour le regrouper de façon fiable : normalise en NFC, retire
// les caractères invisibles, ramène tous les espaces Unicode (insécable, fine…) à
// une espace simple via \s, réduit les suites d'espaces, puis mappe les variantes
// connues à leur forme canonique.
export function normaliserLibelle(brut: string): string {
  const nettoye = brut
    .normalize('NFC')
    .replace(CARACTERES_INVISIBLES_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
  return ALIAS_LIBELLES[nettoye] ?? nettoye
}

interface CentreLigneInput {
  nom: string
  ville: string
  localite?: string | null // commune
  pays?: string | null
}

// "Établissement, Ville" ou "Établissement, Commune, Ville" si une commune est
// renseignée ; le pays n'apparaît que si la structure est hors Côte d'Ivoire.
export function formatCentreLigne(c: CentreLigneInput): string {
  const parts = [c.nom, c.localite?.trim() || null, c.ville].filter(Boolean)
  let ligne = parts.join(', ')
  if (c.pays && c.pays.trim() && c.pays.trim().toLowerCase() !== "côte d'ivoire") {
    ligne += `, ${c.pays.trim()}`
  }
  return ligne
}
