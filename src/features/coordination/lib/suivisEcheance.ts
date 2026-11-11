import { differenceInCalendarDays, format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import type { Suivi } from '../types'

// Suivis à recontacter (Sophietall, 2026-10-19) : la page Suivi s'ouvrait sur « Aujourd'hui »,
// ce qui cachait tout suivi dont la date était passée — 82 patientes jamais recontactées.
// Les suivis encore ouverts d'avant cette date sont abandonnés (« avant août laisse tomber »).
export const DEBUT_RECONTACT = '2026-08-01'

export type GroupeEcheance = 'retard' | 'aujourdhui' | 'avenir' | 'sans_date'

export interface Echeance {
  groupe: GroupeEcheance
  jours: number // retard : jours de retard ; avenir : jours restants ; sans_date : jours depuis la consultation
}

export function estOuvert(s: Suivi): boolean {
  return s.statut === 'a_attribuer' || s.statut === 'attribue'
}

export function estAbandonne(s: Suivi): boolean {
  return estOuvert(s) && (s.date_consultation ?? s.created_at).slice(0, 10) < DEBUT_RECONTACT
}

// Date à laquelle le suivi doit être fait : le rappel réservé sur la prochaine dispo de la
// sage-femme s'il y en a un, sinon la date demandée dans le rapport.
export function dateEffective(s: Suivi): string | null {
  return s.rappel_prevu_le ?? s.date_suivi_suggeree
}

export function echeance(s: Suivi, maintenant = new Date()): Echeance {
  const date = dateEffective(s)
  if (!date) {
    return { groupe: 'sans_date', jours: differenceInCalendarDays(maintenant, parseISO(s.date_consultation ?? s.created_at)) }
  }
  const ecart = differenceInCalendarDays(parseISO(date), maintenant)
  if (ecart < 0) return { groupe: 'retard', jours: -ecart }
  if (ecart === 0) return { groupe: 'aujourdhui', jours: 0 }
  return { groupe: 'avenir', jours: ecart }
}

export function libelleEcheance(e: Echeance): string {
  if (e.groupe === 'retard') return `En retard de ${e.jours} jour${e.jours > 1 ? 's' : ''}`
  if (e.groupe === 'aujourdhui') return "Aujourd'hui"
  if (e.groupe === 'avenir') return e.jours === 1 ? 'Demain' : `Dans ${e.jours} jours`
  return `Date non indiquée · consultation il y a ${e.jours} jour${e.jours > 1 ? 's' : ''}`
}

export function dateCourte(iso: string): string {
  return format(parseISO(iso), 'd MMMM', { locale: fr })
}

// Côté patiente on dit « la sage N'guessan », jamais le prénom. Aucun détail médical : le
// téléphone de la patiente peut être lu par quelqu'un d'autre.
export function messageRecontact(s: Suivi, maintenant = new Date()): string {
  const e = echeance(s, maintenant)
  const sage = s.sf_initiale.nom && s.sf_initiale.nom !== '—' ? `la sage ${s.sf_initiale.nom}` : 'une de nos sages-femmes'
  const consultation = s.date_consultation ? `Le ${dateCourte(s.date_consultation)}, tu as échangé avec ${sage}.` : `Tu as échangé avec ${sage}.`

  let suite: string
  if (e.groupe === 'aujourdhui') {
    suite = "Comme convenu, c'est aujourd'hui qu'on refait le point ensemble.\n\nComment tu vas ? Tu es dispo pour qu'une sage-femme te rappelle ? Dis-nous à quelle heure ça t'arrange."
  } else if (e.groupe === 'avenir') {
    suite = `Comme convenu, on refait le point le ${dateCourte(dateEffective(s)!)}.\n\nTu seras dispo ce jour-là pour qu'une sage-femme te rappelle ? Dis-nous à quelle heure ça t'arrange.`
  } else {
    const quand = s.date_suivi_suggeree ? ` le ${dateCourte(s.date_suivi_suggeree)}` : ''
    suite = `On devait reprendre de tes nouvelles${quand}, pardon pour le retard 🙏\n\nComment tu vas ? Tu veux qu'une sage-femme te rappelle ? Dis-nous quand tu es dispo et on s'organise.`
  }
  return `Coucou 💜 C'est Amanii.\n\n${consultation} ${suite}`
}

export function lienWhatsapp(tel: string, message: string): string {
  // Numéro WhatsApp tel que reçu (ancien format à 8 chiffres compris), pas le numéro à appeler.
  const brut = tel.replace(/\D/g, '')
  const chiffres = tel.trim().startsWith('+') || brut.startsWith('225') ? brut : `225${brut.replace(/^0(?=\d{8}$)/, '')}`
  return `https://wa.me/${chiffres}?text=${encodeURIComponent(message)}`
}

// Message WhatsApp de la coordinatrice à la sage-femme (Sophietall, 2026-10-19) : les sages ne
// suivent pas toujours l'appli. Jamais le numéro de la patiente (@sensitive) : la sage la
// retrouve dans l'appli grâce au numéro de consultation.
export function messageSage(s: Suivi, sage: { id: string; nom: string }, maintenant = new Date()): string {
  const e = echeance(s, maintenant)
  const memeSage = sage.id === s.sf_initiale.id
  const consultation = `${s.identifiant_consultation ?? ''}${s.date_consultation ? `, consultation du ${dateCourte(s.date_consultation)}` : ''}${s.service ? `, ${s.service.toLowerCase()}` : ''}`
  const qui = memeSage
    ? `ta patiente (${consultation}) attend son suivi`
    : `la sage ${s.sf_initiale.nom} avait demandé un suivi pour sa patiente (${consultation}), mais elle n'est pas dispo`
  const quand = e.groupe === 'retard'
    ? `Il était prévu le ${dateCourte(dateEffective(s)!)}, on a ${e.jours} jour${e.jours > 1 ? 's' : ''} de retard 🙏`
    : e.groupe === 'avenir'
      ? `Il est prévu le ${dateCourte(dateEffective(s)!)}, sur ta dispo.`
      : e.groupe === 'aujourdhui'
        ? "C'est prévu pour aujourd'hui."
        : ''
  const demande = e.groupe === 'avenir'
    ? "Le rappel arrivera dans ton appli Amanii ce jour-là."
    : memeSage
      ? "Le rappel est dans ton appli Amanii, tu peux l'appeler aujourd'hui ?"
      : "Tu peux la reprendre ? Le rappel est dans ton appli Amanii."
  return `Coucou ma sage 💜\n\nPetit rappel : ${qui}. ${quand}\n\n${demande}`.replace(/ \n/g, '\n')
}
