// Marques de direction de texte Unicode invisibles (artefact fréquent d'un numéro
// copié depuis les Contacts iPhone/Safari) — cassent silencieusement `startsWith('+')`.
// Bug trouvé le 2026-08-28 (Sophietall) : même cause que le bug d'envoi Twilio corrigé
// dans api/_lib/whatsapp.ts, ici côté affichage/liens plutôt qu'envoi.
const CARACTERES_INVISIBLES_RE = /[\u200B-\u200F\u2060-\u2069\u202A-\u202E\uFEFF]/g

function nettoyerCaracteresInvisibles(tel: string): string {
  return tel.replace(CARACTERES_INVISIBLES_RE, '')
}

export interface SageFemmeIdentite {
  prenom: string
  nom: string
}

function buildMessageContactPatiente(sf: SageFemmeIdentite): string {
  return [
    'Bonjour 👋,',
    '',
    `Je suis ta sage-femme Amanii, ${sf.prenom} ${sf.nom}.`,
    '',
    "Je vais t'appeler dans quelques instants, ne t'inquiète pas. 😊",
    '',
    'Amanii est là pour toi. 💜',
  ].join('\n')
}

// Numéro sans indicatif ("+33...") considéré comme ivoirien par défaut : les numéros
// enregistrés localement (0XXXXXXXXX) n'ont historiquement pas d'indicatif.
export function isNumeroIvoirien(tel: string): boolean {
  const t = nettoyerCaracteresInvisibles(tel).replace(/\s/g, '')
  if (t.startsWith('+')) return t.startsWith('+225')
  if (t.startsWith('00')) return t.startsWith('00225')
  return true
}

// Comptes WhatsApp créés avant la renumérotation ivoirienne de 2021 : Twilio transmet encore
// l'ancien numéro à 8 chiffres (stocké "07155605" ou "041016846"). On retrouve le numéro à
// appeler avec la règle officielle, selon le 2e chiffre de l'ancien numéro : 0-3 → 01
// (Moov), 4-6 → 05 (MTN), 7-9 → 07 (Orange). Vérifié en appelant une patiente (Sophietall,
// 2026-10-23). Les anciens fixes (2x, 3x) ne sont pas convertis. WhatsApp, lui, reste joint
// sur l'ancien numéro : ne pas s'en servir pour wa.me ni pour l'envoi Twilio.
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

// Formate un numéro pour l'affichage en préfixant toujours l'indicatif pays — les numéros
// ivoiriens sont historiquement stockés sans indicatif ("0700000001"), ce qui rendait
// l'affichage incohérent avec les numéros étrangers (déjà stockés en "+code") dans les mêmes
// listes (Sophietall, 2026-08-28 : "pourquoi y a même pas le +225 ?"). Formate en groupes de
// 2 chiffres uniquement pour un numéro ivoirien complet (10 chiffres) — un numéro tronqué
// (bug Twilio, voir numeroTelSuspect) garde son "+225" mais sans regroupement, pour rester
// visiblement différent d'un numéro correct.
export function formatTelAffichage(tel: string): string {
  const t = nettoyerCaracteresInvisibles(tel.trim())
  const complet = numeroIvoirienComplet(t)
  if (complet) return `+225 ${complet.replace(/(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/, '$1 $2 $3 $4 $5')}`
  if (t.startsWith('+')) return t
  if (!isNumeroIvoirien(t)) return t // ne devrait pas arriver (convention : étranger = toujours stocké avec "+")

  const digits = t.replace(/\D/g, '')
  const local = digits.startsWith('225') ? digits.slice(3) : digits
  if (local.length === 10) return `+225 ${local.replace(/(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/, '$1 $2 $3 $4 $5')}`
  return `+225${local}`
}

// Longueur attendue du numéro NATIONAL (sans l'indicatif) par pays — Amanii reçoit des
// patientes de toute l'Afrique francophone en plus de la Côte d'Ivoire (2026-08-24,
// Sophietall). Liste des pays les plus rencontrés confirmée par Sophietall + complétée
// pour le reste de l'Afrique (connaissance générale du plan de numérotation E.164) —
// en cas de doute sur un pays rare, on ne le liste pas plutôt que de risquer un chiffre
// faux (voir NUMERO_SUSPECT_CODES_NON_VERIFIES plus bas).
const LONGUEUR_NATIONALE_PAR_INDICATIF: Record<string, number> = {
  // Confirmés par Sophietall (capture d'écran, 2026-08-24)
  '225': 10, // Côte d'Ivoire
  '221': 9,  // Sénégal
  '229': 10, // Bénin — 10 depuis la réforme de numérotation de nov. 2021 (préfixe "01"
             // ajouté aux anciens numéros à 8 chiffres, même mécanisme que la CI). Le "8"
             // d'origine (marqué "confirmé" le 2026-08-24) faussement flaguait en "numéro
             // incomplet" un vrai numéro patiente sur WhatsApp — corrigé le 2026-09-01
             // (ex. réel : +229 0100000003, "01" + les 8 chiffres historiques).
  '228': 8,  // Togo
  '226': 8,  // Burkina Faso
  '223': 8,  // Mali
  '227': 8,  // Niger
  '224': 9,  // Guinée
  '237': 9,  // Cameroun
  '243': 9,  // RDC
  '242': 9,  // Congo
  '241': 9,  // Gabon
  '235': 8,  // Tchad
  '253': 8,  // Djibouti
  '261': 9,  // Madagascar
  '269': 7,  // Comores
  '222': 8,  // Mauritanie
  '250': 9,  // Rwanda
  '257': 8,  // Burundi
  '245': 9,  // Guinée-Bissau
  '248': 7,  // Seychelles
  '212': 9,  // Maroc
  '213': 9,  // Algérie
  '216': 8,  // Tunisie
  // Complétés (Afrique, hors liste Sophietall) — à corriger si un cas réel contredit
  '234': 10, // Nigeria
  '233': 9,  // Ghana
  '220': 7,  // Gambie
  '232': 8,  // Sierra Leone
  '218': 9,  // Libye
  '20': 10,  // Égypte
  '27': 9,   // Afrique du Sud
  '254': 9,  // Kenya
  '255': 9,  // Tanzanie
  '256': 9,  // Ouganda
  '251': 9,  // Éthiopie
  '260': 9,  // Zambie
  '263': 9,  // Zimbabwe
  '265': 9,  // Malawi
  '258': 9,  // Mozambique
  '266': 8,  // Lesotho
  '267': 8,  // Botswana
  '268': 8,  // Eswatini
  '264': 9,  // Namibie
  '236': 8,  // Centrafrique
  '238': 7,  // Cap-Vert
  '240': 9,  // Guinée équatoriale
  '244': 9,  // Angola
  '249': 9,  // Soudan
  // Hors Afrique, courants
  '33': 9,   // France
  '1': 10,   // USA/Canada
  '44': 10,  // Royaume-Uni
}

// Indicatifs triés du plus long au plus court pour matcher sans ambiguïté (ex. "225"
// avant "22", qui n'est d'ailleurs l'indicatif d'aucun pays isolément).
const INDICATIFS_TRIES = Object.keys(LONGUEUR_NATIONALE_PAR_INDICATIF).sort((a, b) => b.length - a.length)

// Un candidat "digits" est valide s'il commence par un indicatif reconnu ET que ce qui suit
// a exactement la longueur nationale attendue pour ce pays.
function matchIndicatifValide(digits: string): boolean {
  const indicatif = INDICATIFS_TRIES.find(code => digits.startsWith(code))
  if (!indicatif) return false
  return digits.length - indicatif.length === LONGUEUR_NATIONALE_PAR_INDICATIF[indicatif]
}

// Détecte un numéro incomplet/mal formaté (bug trouvé le 2026-08-21 : Twilio/Meta peut
// transmettre un numéro WhatsApp tronqué pour les comptes enregistrés avant une réforme
// de numérotation) — signale qu'il faut le reconfirmer auprès de la patiente avant
// d'appeler, plutôt que de lui faire confiance aveuglément.
//
// Bug trouvé le 2026-08-28 (Sophietall, capture d'écran : tous les numéros marqués suspects,
// y compris des numéros ivoiriens valides) : un numéro sans "+" n'est pas forcément un
// numéro local ivoirien brut (convention historique) — il peut aussi être un numéro déjà en
// format international mais stocké sans le "+" (ex. demandes créées par certains flux
// serveur). L'ancien code préfixait "225" par-dessus dans tous les cas, cassant tous les
// numéros déjà internationaux. On essaie donc les deux interprétations et on ne signale
// suspect que si AUCUNE des deux ne donne un numéro valide.
export function numeroTelSuspect(tel: string): boolean {
  if (numeroIvoirienComplet(tel)) return false
  const t = nettoyerCaracteresInvisibles(tel.trim())
  const digitsBruts = t.replace(/\D/g, '')

  const candidats = t.startsWith('+')
    ? [digitsBruts]
    : [digitsBruts, `225${digitsBruts}`] // essai 1 : déjà international sans "+" — essai 2 : local ivoirien historique

  if (candidats.some(matchIndicatifValide)) return false // au moins une interprétation est valide

  // Aucune interprétation valide : suspect seulement si un indicatif a été reconnu quelque
  // part (sinon pays non reconnu — ne pas risquer un faux positif).
  return candidats.some(digits => INDICATIFS_TRIES.some(code => digits.startsWith(code)))
}

export interface ContactPatienteLink {
  href: string
  isWhatsApp: boolean
}

// CI (+225) → appel tel: classique. Hors CI → conversation WhatsApp pré-remplie (sans
// enregistrer le contact), le numéro devant être en format international sans "+" ni espaces.
export function buildContactPatienteLink(tel: string, sf: SageFemmeIdentite): ContactPatienteLink {
  if (isNumeroIvoirien(tel)) {
    // Bug trouvé le 2026-08-21 (Sophietall) : les numéros locaux sont stockés sans
    // indicatif ("0700000002") — un lien tel: sans "+225" ne compose pas correctement
    // depuis tous les téléphones/contextes. On force toujours le format international.
    const digitsLocaux = numeroIvoirienComplet(tel) ?? tel.replace(/\D/g, '')
    const international = digitsLocaux.startsWith('225') ? `+${digitsLocaux}` : `+225${digitsLocaux}`
    return { href: `tel:${international}`, isWhatsApp: false }
  }
  const digits = tel.replace(/\D/g, '')
  return {
    href: `https://wa.me/${digits}?text=${encodeURIComponent(buildMessageContactPatiente(sf))}`,
    isWhatsApp: true,
  }
}
