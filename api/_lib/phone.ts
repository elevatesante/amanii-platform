// Détection/normalisation de numéro côté serveur, pour le parcours "numéro suspect" du
// bot WhatsApp (Sophietall, 2026-09-17, avant le lancement) — copie volontaire de
// `numeroTelSuspect` (src/lib/phone.ts, déjà utilisé côté coordination pour le badge ⚠️)
// plutôt qu'un import cross-boundary api//src : même choix que CRENEAU_PLAGES, déjà
// dupliqué 3x côté client pour la même raison (voir DispatchPanel.tsx).

const CARACTERES_INVISIBLES_RE = /[​-‏⁠-⁩‪-‮﻿]/g

function nettoyerCaracteresInvisibles(tel: string): string {
  return tel.replace(CARACTERES_INVISIBLES_RE, '')
}

// Longueur attendue du numéro NATIONAL (sans l'indicatif) par pays — voir src/lib/phone.ts
// pour l'historique des corrections (réformes de numérotation CI/Bénin 2021).
const LONGUEUR_NATIONALE_PAR_INDICATIF: Record<string, number> = {
  '225': 10, '221': 9, '229': 10, '228': 8, '226': 8, '223': 8, '227': 8, '224': 9,
  '237': 9, '243': 9, '242': 9, '241': 9, '235': 8, '253': 8, '261': 9, '269': 7,
  '222': 8, '250': 9, '257': 8, '245': 9, '248': 7, '212': 9, '213': 9, '216': 8,
  '234': 10, '233': 9, '220': 7, '232': 8, '218': 9, '20': 10, '27': 9, '254': 9,
  '255': 9, '256': 9, '251': 9, '260': 9, '263': 9, '265': 9, '258': 9, '266': 8,
  '267': 8, '268': 8, '264': 9, '236': 8, '238': 7, '240': 9, '244': 9, '249': 9,
  '33': 9, '1': 10, '44': 10,
}

const INDICATIFS_TRIES = Object.keys(LONGUEUR_NATIONALE_PAR_INDICATIF).sort((a, b) => b.length - a.length)

function matchIndicatifValide(digits: string): boolean {
  const indicatif = INDICATIFS_TRIES.find(code => digits.startsWith(code))
  if (!indicatif) return false
  return digits.length - indicatif.length === LONGUEUR_NATIONALE_PAR_INDICATIF[indicatif]
}

// Ancien numéro ivoirien à 8 chiffres (compte WhatsApp d'avant 2021) : on sait retrouver le
// numéro à appeler (copie de src/lib/phone.ts::numeroIvoirienComplet, affiché aux sages-femmes),
// donc inutile de le redemander à la patiente (Sophietall, 2026-10-24 : « pourquoi il confirme
// le numéro ? »). La demande garde le numéro WhatsApp, pour que nos messages lui arrivent.
export function numeroIvoirienComplet(tel: string): string | null {
  const t = nettoyerCaracteresInvisibles(tel.trim()).replace(/\s/g, '')
  if (t.startsWith('+') && !t.startsWith('+225')) return null
  const digits = t.replace(/\D/g, '')
  const local = t.startsWith('+') || (digits.startsWith('225') && digits.length > 10) ? digits.slice(3) : digits
  const ancien = local.length === 8 ? local : local.length === 9 && local.startsWith('0') ? local.slice(1) : null
  if (!ancien || /^[23]/.test(ancien)) return null
  const deuxieme = Number(ancien[1])
  const prefixe = deuxieme <= 3 ? '01' : deuxieme <= 6 ? '05' : '07'
  return `${prefixe}${ancien}`
}

export function numeroTelSuspect(tel: string): boolean {
  if (numeroIvoirienComplet(tel)) return false
  const t = nettoyerCaracteresInvisibles(tel.trim())
  const digitsBruts = t.replace(/\D/g, '')

  const candidats = t.startsWith('+') ? [digitsBruts] : [digitsBruts, `225${digitsBruts}`]

  if (candidats.some(matchIndicatifValide)) return false
  return candidats.some(digits => INDICATIFS_TRIES.some(code => digits.startsWith(code)))
}

// Normalise un numéro TAPÉ LIBREMENT par la patiente (ex. "07 00 00 00 04", "+229 01 00
// 68 23 93") vers le format de stockage Amanii (CI en local sans indicatif, tout autre
// pays en "+<indicatif><national>") — distinct de normalizeWhatsappTel (api/_lib/whatsapp.ts),
// qui suppose toujours un indicatif présent (vrai pour le "From" Twilio, faux pour un
// numéro local tapé sans "+225").
export function normaliserTelSaisiParPatiente(input: string): string {
  const sansInvisibles = nettoyerCaracteresInvisibles(input).trim()
  const digits = sansInvisibles.replace(/\D/g, '')

  if (sansInvisibles.startsWith('+') || sansInvisibles.startsWith('00')) {
    const d = sansInvisibles.startsWith('00') ? digits.slice(2) : digits
    if (d.startsWith('225')) {
      const local = d.slice(3)
      return local.startsWith('0') ? local : `0${local}`
    }
    return `+${d}`
  }

  if (digits.startsWith('225')) {
    const local = digits.slice(3)
    return local.startsWith('0') ? local : `0${local}`
  }

  // Pas de "+" ni d'indicatif détecté : convention Amanii — absence d'indicatif = local CI.
  return digits.startsWith('0') ? digits : `0${digits}`
}


// Paiement MoMo pour les patientes du Cameroun (Sophietall, 2026-11-01) : Wave n'existe pas
// là-bas, elles envoient le montant par MoMo au numéro Amanii, vérifié à la main.
export const MOMO_NUMERO_AFFICHE = '+225 05 85 23 32 33'
// Valeur stockée dans paiements_patientes.wave_launch_url pour un paiement MoMo (pas de lien).
export const MOMO_MARQUEUR = 'momo:+2250585233233'

export function estNumeroCameroun(tel: string): boolean {
  return nettoyerCaracteresInvisibles(tel.trim()).replace(/\s/g, '').startsWith('+237')
}
