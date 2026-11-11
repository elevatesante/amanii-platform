// Garde-fou des dates de règles (Sophietall, 2026-11-08, ••58 : « c'est super dangereux »).
//
// Une date de règles n'est enregistrée que si elle CORRESPOND à ce que la patiente a écrit
// elle-même : « le 23 octobre », « 23/10 », « hier », « il y a 3 jours », « lundi », « début
// du mois », « aujourd'hui »… ou « oui » à une question du bot qui portait la date. Le premier
// garde-fou (même jour) se contentait de voir un chiffre quelconque dans ses messages : son âge
// (« 19 ans ») suffisait à faire passer une date inventée, et pour une patiente déjà suivie le
// contexte caché collé à son message (« dernières règles enregistrées : le 23 octobre ») aussi.
//
// Tout ici est pur (pas de base, pas d'API) pour être testé.

import type Anthropic from '@anthropic-ai/sdk'

type Msg = Anthropic.MessageParam
type Ligne = { role: 'user' | 'assistant'; texte: string }

const JOUR_MS = 24 * 60 * 60 * 1000
const versDate = (iso: string) => new Date(`${iso}T00:00:00Z`)
const versIso = (d: Date) => d.toISOString().slice(0, 10)
const plusJours = (iso: string, n: number) => versIso(new Date(versDate(iso).getTime() + n * JOUR_MS))
const ecartJours = (a: string, b: string) => Math.round((versDate(a).getTime() - versDate(b).getTime()) / JOUR_MS)

const sansAccents = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’`]/g, "'")

const MOIS: Array<[RegExp, number]> = [
  [/^janv/, 1], [/^fev/, 2], [/^mars/, 3], [/^avr/, 4], [/^mai/, 5], [/^juin/, 6],
  [/^juil/, 7], [/^aou?t/, 8], [/^sept/, 9], [/^oct/, 10], [/^nov/, 11], [/^dec/, 12],
]
const MOIS_RE = '(janv\\w*|fev\\w*|mars|avr\\w*|mai|juin|juil\\w*|aou?t|sept\\w*|oct\\w*|nov\\w*|dec\\w*)'
const numMois = (m: string) => MOIS.find(([re]) => re.test(m))?.[1] ?? null
const NOMBRES: Record<string, number> = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, quinze: 15 }
const JOURS_SEMAINE = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']

/** Fenêtre de dates acceptées [debut, fin] (ISO, inclusives). */
type Fenetre = { debut: string; fin: string; dit: string }

// Date (jour, mois) la plus récente qui n'est pas dans le futur.
function dateRecente(jour: number, mois: number, an: number | null, aujourdHui: string): string | null {
  if (jour < 1 || jour > 31 || mois < 1 || mois > 12) return null
  let a = an ?? Number(aujourdHui.slice(0, 4))
  if (a < 100) a += 2000
  let iso = `${a}-${String(mois).padStart(2, '0')}-${String(jour).padStart(2, '0')}`
  if (Number.isNaN(versDate(iso).getTime()) || versIso(versDate(iso)) !== iso) return null
  if (an == null && iso > plusJours(aujourdHui, 1)) iso = `${a - 1}${iso.slice(4)}`
  return iso
}

function moisRecent(mois: number, aujourdHui: string): { an: number; mois: number } {
  const an = Number(aujourdHui.slice(0, 4))
  return mois > Number(aujourdHui.slice(5, 7)) ? { an: an - 1, mois } : { an, mois }
}

function moisPrecedent(aujourdHui: string): { an: number; mois: number } {
  const an = Number(aujourdHui.slice(0, 4))
  const m = Number(aujourdHui.slice(5, 7))
  return m === 1 ? { an: an - 1, mois: 12 } : { an, mois: m - 1 }
}

function partieDuMois(partie: string, an: number, mois: number, aujourdHui: string): Fenetre {
  const mm = String(mois).padStart(2, '0')
  const dernier = new Date(Date.UTC(an, mois, 0)).getUTCDate()
  const [d, f] = partie === 'debut' ? [1, 10] : partie === 'milieu' ? [10, 20] : partie === 'fin' ? [20, dernier] : [1, dernier]
  const fin = `${an}-${mm}-${String(f).padStart(2, '0')}`
  return { debut: `${an}-${mm}-${String(d).padStart(2, '0')}`, fin: fin > aujourdHui ? aujourdHui : fin, dit: partie }
}

const AUJOURDHUI_RE = /aujourd|ce matin|ce soir|cette nuit|maintenant|en ce moment|actuellement|je suis (dans mes|en) (regles|menstrues)|j'ai (mes|les) (regles|menstrues)|(elles?|c'?) ?(sont|est) (venue?s?|arrivee?s?)|ca a commence|(elles|ca) (ont|a) commence|c'est venu|oui elles sont la/

/** Toutes les dates (ou fenêtres de dates) qu'un texte exprime, relativement à aujourd'hui. */
export function datesDansTexte(texteBrut: string, aujourdHui: string, reponseAQuestionDate = false): Fenetre[] {
  const t = sansAccents(texteBrut)
  const res: Fenetre[] = []
  const exacte = (iso: string | null, dit: string, marge = 1) => {
    if (iso && iso <= plusJours(aujourdHui, 1)) res.push({ debut: plusJours(iso, -marge), fin: plusJours(iso, marge), dit })
  }
  let m: RegExpExecArray | null
  // « 23 octobre », « 1er nov », « du 9 au 12 octobre » (premier jour), « 23 oct 2026 »
  const reJourMois = new RegExp(`(\\d{1,2})\\s*(?:er)?\\s*(?:(?:au|a|-|et)\\s*(?:le\\s*)?\\d{1,2}\\s*(?:er)?\\s*)?(?:de\\s+|d')?${MOIS_RE}\\b(?:\\s*(20\\d\\d))?`, 'g')
  while ((m = reJourMois.exec(t))) exacte(dateRecente(Number(m[1]), numMois(m[2]) ?? 0, m[3] ? Number(m[3]) : null, aujourdHui), m[0])
  // « 23/10 », « 23-10-2026 », « 23.10 »
  const reNumerique = /(?<![\d/])(\d{1,2})\s*[/.-]\s*(\d{1,2})(?:\s*[/.-]\s*(\d{2,4}))?(?![\d/])/g
  while ((m = reNumerique.exec(t))) exacte(dateRecente(Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : null, aujourdHui), m[0])
  // « le 23 », « depuis le 3 », « c'était le 1er » (sans mois) — jamais « 19 ans »
  const reLeJour = new RegExp(`\\ble\\s+(\\d{1,2})\\s*(?:er)?\\b(?!\\s*(?:ans|an\\b|h\\b|heures?|jours|semaines|mois|/|\\.|-|${MOIS_RE}))`, 'g')
  while ((m = reLeJour.exec(t))) {
    const jour = Number(m[1])
    const an = Number(aujourdHui.slice(0, 4))
    const moisCourant = Number(aujourdHui.slice(5, 7))
    let iso = dateRecente(jour, moisCourant, an, aujourdHui)
    if (!iso || iso > plusJours(aujourdHui, 1)) { const p = moisPrecedent(aujourdHui); iso = dateRecente(jour, p.mois, p.an, aujourdHui) }
    exacte(iso, m[0])
  }
  // Réponse qui n'est qu'un numéro de jour (« 23 », « le 3 ») juste après la question de la date
  if (reponseAQuestionDate && (m = /^\s*(?:le\s*)?(\d{1,2})\s*(?:er)?\s*[.!]?\s*$/.exec(t))) {
    const jour = Number(m[1])
    let iso = dateRecente(jour, Number(aujourdHui.slice(5, 7)), Number(aujourdHui.slice(0, 4)), aujourdHui)
    if (!iso || iso > plusJours(aujourdHui, 1)) { const p = moisPrecedent(aujourdHui); iso = dateRecente(jour, p.mois, p.an, aujourdHui) }
    exacte(iso, m[0])
  }
  if (/avant[- ]hier/.test(t)) exacte(plusJours(aujourdHui, -2), 'avant-hier')
  else if (/\bhier\b/.test(t)) exacte(plusJours(aujourdHui, -1), 'hier', 0)
  // « il y a 3 jours », « ça fait deux semaines », « depuis 5 jours »
  const reIlYA = /(?:il y a|ca fait|y'?a|depuis)\s+(\d{1,2}|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|quinze)\s*(jours?|j\b|semaines?|sem\b|mois)/g
  while ((m = reIlYA.exec(t))) {
    const n = /\d/.test(m[1]) ? Number(m[1]) : NOMBRES[m[1]]
    const unite = m[2].startsWith('j') ? 1 : m[2].startsWith('s') ? 7 : 30
    exacte(plusJours(aujourdHui, -n * unite), m[0], unite === 1 ? 1 : unite === 7 ? 3 : 7)
  }
  // « lundi », « lundi passé » : le dernier lundi passé (ou celui d'avant)
  JOURS_SEMAINE.forEach((nom, idx) => {
    if (!new RegExp(`\\b${nom}\\b`).test(t)) return
    const recul = (versDate(aujourdHui).getUTCDay() - idx + 7) % 7
    exacte(plusJours(aujourdHui, -recul), nom, 0)
    exacte(plusJours(aujourdHui, -recul - 7), nom, 0)
  })
  if (/semaine (passee|derniere)|la semaine d'avant/.test(t)) res.push({ debut: plusJours(aujourdHui, -14), fin: plusJours(aujourdHui, -4), dit: 'la semaine passée' })
  if (/cette semaine|en debut de semaine/.test(t)) res.push({ debut: plusJours(aujourdHui, -7), fin: aujourdHui, dit: 'cette semaine' })
  // « début du mois », « fin octobre », « milieu du mois passé », « en octobre »
  const rePartie = new RegExp(`\\b(debut|milieu|mi|fin|en)\\s*-?\\s*(?:du |de |d')?(mois (?:passe|dernier)|ce mois|mois|${MOIS_RE})`, 'g')
  while ((m = rePartie.exec(t))) {
    const partie = m[1] === 'mi' ? 'milieu' : m[1] === 'en' ? 'tout' : m[1]
    const quel = m[2]
    const { an, mois } = /passe|dernier/.test(quel) ? moisPrecedent(aujourdHui)
      : /^(ce )?mois$/.test(quel) ? { an: Number(aujourdHui.slice(0, 4)), mois: Number(aujourdHui.slice(5, 7)) }
        : moisRecent(numMois(quel) ?? 0, aujourdHui)
    if (mois >= 1) res.push(partieDuMois(partie, an, mois, aujourdHui))
  }
  if (/\b(le )?mois (passe|dernier)\b/.test(t) && !res.some(f => f.dit !== 'tout')) {
    const { an, mois } = moisPrecedent(aujourdHui)
    res.push(partieDuMois('tout', an, mois, aujourdHui))
  }
  // « aujourd'hui », « ce matin », « je suis dans mes règles », « c'est venu » : seulement si le
  // message ne donne pas déjà une autre date (« elles sont venues le 3 » ≠ aujourd'hui).
  if (res.length === 0 && AUJOURDHUI_RE.test(t)) res.push({ debut: plusJours(aujourdHui, -1), fin: aujourdHui, dit: "aujourd'hui" })
  return res
}

const OUI_RE = /^\s*(oui|wi|ouais|ouii+|yes|ok|okay|d'?accord|c'est (ca|bien ca|exact)|voila|exact|exactement|oui oui|tout a fait|c'est vrai|vrai)\b/

// Sépare le contexte invisible (« [Contexte, invisible pour la patiente : …]\n\n<message> »)
// du vrai message ; les messages automatiques cités dans ce contexte (« Amanii lui a envoyé
// automatiquement : « … » ») comptent comme des messages du bot juste avant le sien.
function lignesDe(messages: Msg[]): Ligne[] {
  const lignes: Ligne[] = []
  for (const m of messages) {
    let texte = typeof m.content === 'string' ? m.content : m.content.map(b => ('text' in b && b.type === 'text' ? b.text : '')).join(' ')
    if (texte.trim() === '') continue
    if (m.role === 'user' && texte.startsWith('[')) {
      const coupe = texte.lastIndexOf(']\n\n')
      if (coupe >= 0) {
        const contexte = texte.slice(0, coupe)
        texte = texte.slice(coupe + 3)
        const auto = /envoyé automatiquement : (.*?)\. Elle y répond/s.exec(contexte)
        if (auto) for (const q of auto[1].matchAll(/«\s*([^»]*?)\s*»/g)) lignes.push({ role: 'assistant', texte: q[1] })
      } else if (/^\[(Début de la conversation|Contexte)/.test(texte)) continue
    }
    lignes.push({ role: m.role === 'assistant' ? 'assistant' : 'user', texte })
  }
  return lignes
}

// Le message d'ouverture (« Je note tes dates de règles… On commence ? ») n'est PAS une question de date.
const QUESTION_DATE_RE = /📅|quand.*(regles|menstrues)|(regles|menstrues).*quand|(debut|date) de tes (dernieres )?(regles|menstrues)|(regles|menstrues) (ont|a) commence/

/**
 * Fenêtres de dates que la patiente a données (ses 20 derniers messages), y compris un « oui »
 * à une question du bot qui portait une date.
 */
export function datesDonneesParPatiente(messages: Msg[], aujourdHui: string): Fenetre[] {
  const lignes = lignesDe(messages)
  const fenetres: Fenetre[] = []
  let vus = 0
  for (let i = lignes.length - 1; i >= 0 && vus < 20; i--) {
    if (lignes[i].role !== 'user') continue
    vus++
    let j = i - 1
    while (j >= 0 && lignes[j].role !== 'assistant') j--
    const questionBot = j >= 0 ? sansAccents(lignes[j].texte) : ''
    fenetres.push(...datesDansTexte(lignes[i].texte, aujourdHui, QUESTION_DATE_RE.test(questionBot)))
    // « Oui » à « Tes règles sont arrivées aujourd'hui ? » / « Donc le 23 octobre, c'est ça ? »
    if (vus <= 4 && OUI_RE.test(sansAccents(lignes[i].texte)) && /regles|menstrues|venue|arrive|commence|date/.test(questionBot)) {
      fenetres.push(...datesDansTexte(lignes[j].texte, aujourdHui))
    }
  }
  return fenetres
}

export function dateDonneeParPatiente(messages: Msg[], date: string, aujourdHui: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > aujourdHui) return false
  return datesDonneesParPatiente(messages, aujourdHui).some(f => date >= f.debut && date <= f.fin)
}

/** Message renvoyé au bot quand la date ne correspond à rien de ce qu'elle a dit. */
export function refusDate(messages: Msg[], date: string, aujourdHui: string): string {
  const dites = [...new Set(datesDonneesParPatiente(messages, aujourdHui).map(f => (f.debut === f.fin ? f.debut : `entre ${f.debut} et ${f.fin}`)))]
  if (dites.length === 0) {
    return "Pas enregistré : elle ne t'a pas donné la date de début de ses dernières règles. N'invente JAMAIS cette date et ne prends jamais la date du jour par défaut. Si tu ne lui as pas encore envoyé le message d'ouverture du suivi (« Je peux devenir ta confidente de cycle… ») et qu'elle ne suit pas encore son cycle, envoie-le d'abord, mot pour mot, et attends sa réponse. Sinon, demande-lui simplement : « 📅 C'est quand le début de tes dernières règles ? Pas grave si t'es pas sûre à 100 %, une date à peu près suffit. » Si elle ne sait pas, aide-la à retrouver un repère (un jour de la semaine, un événement), sans proposer de date toi-même."
  }
  return `Pas enregistré : la date ${date} ne correspond pas à ce qu'elle t'a dit (ses mots donnent : ${dites.join(' ; ')}). Reprends exactement SA date, ne la change pas. Si c'est ambigu, redemande-lui la date de début de ses dernières règles plutôt que de deviner.`
}

// Questions du questionnaire d'accueil qui doivent avoir été posées avant l'inscription
// (Sophietall, 2026-11-08 : « il invente des dates sans poser les questions »).
const QUESTIONS_OBLIGATOIRES: Array<[string, RegExp]> = [
  ['1. 📅 la date de début de ses dernières règles', QUESTION_DATE_RE],
  ['2. son âge (« Et tu as quel âge ? »)', /quel age|ton age/],
  ['3. 🩸 la durée de ses règles', /durent|(regles|menstrues).*combien de (temps|jours)|combien de (temps|jours).*(regles|menstrues)/],
  ['4. 🕐 la durée de son cycle', /🕐|tous les combien|duree (de ton|du) cycle/],
  ['5. 🔄 la régularité', /🔄|regularite|reguliers|regulieres/],
  ['6. 🩸 le flux (léger / normal / abondant)', /coule|\bflux\b|leger.*abondant/],
  ['7. 😣 la douleur habituelle pendant les règles', /😣|douleur pendant tes (regles|menstrues)|mal pendant tes (regles|menstrues)/],
  ['8. la douleur en ce moment', /mal au ventre plus que|(en ce moment|maintenant).*(mal|douleur)|(mal|douleur).*(en ce moment|maintenant)/],
  ['9. 🩸 les saignements en dehors des règles', /saignements? en dehors|en dehors (de la periode )?de tes (regles|menstrues)|saignements? entre/],
  ['10. 🤰 la grossesse possible', /🤰|enceinte|grossesse/],
  ['11. 💊 la contraception', /💊|contracept|sterilet/],
  ['12. 📝 les autres symptômes', /📝|ballonnement|autres? (trucs|symptomes)/],
  ['13. 🔒 son accord pour garder ses infos', /🔒|reste entre nous|je le garde pour ton suivi/],
  ['14. 🔔 son accord pour les rappels', /🔔|petit message avant|veux que je t'envoie|des rappels/],
]

/** Questions du questionnaire que le bot n'a pas encore posées dans cette conversation. */
export function questionsCycleManquantes(messages: Msg[]): string[] {
  const bot = lignesDe(messages).filter(l => l.role === 'assistant').map(l => sansAccents(l.texte))
  return QUESTIONS_OBLIGATOIRES.filter(([, re]) => !bot.some(t => re.test(t))).map(([nom]) => nom)
}

export function refusQuestionnaire(manquantes: string[]): string {
  return `Pas enregistré : le questionnaire d'accueil n'est pas fini. Il manque encore : ${manquantes.join(', ')}. Pose ces questions une à la fois, dans l'ordre du questionnaire (une seule question par message), attends chaque réponse, et appelle demarrer_suivi_cycle seulement à la fin, avec ses vraies réponses. N'annonce aucune date de règles ni de période fertile avant.`
}

export { ecartJours }
