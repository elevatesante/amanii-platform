import type { StatutTeleconseil, MotifAnnulation, MotifDepassement } from '@/features/coordination/types'

export type PeriodeFiltre = 'jour' | 'semaine' | 'mois' | 'trimestre' | 'tout' | 'personnalise'
export type PeriodeDashboard = PeriodeFiltre

export interface AdminStats {
  teleconseilsRealises: number
  sfActives: number
  demandesPeriode: number
  suivisEnAttenteAttribution: number
  tauxRealisation: number // 0–100, déjà arrondi
  tempsMoyenPriseEnChargeMin: number | null
}

export type PeriodePatientes = 'tout' | 'mois' | 'semaine' | 'personnalisee'

export interface AdminPatiente {
  demandeId: string
  tel: string // @sensitive
  heureArriveePatiente: string
  sfNom: string
  sfPrenom: string
}

export type PeriodeConsultations = 'tout' | 'mois' | 'semaine' | 'personnalisee'

export interface AdminConsultation {
  id: string
  rapportId: string | null
  identifiantUnique: string
  statut: StatutTeleconseil
  sfNom: string
  sfPrenom: string
  priseEnCharge: string // « Prise par Mariame », « Saisie par Roxane », « Prise par Automatique » ou ''
  canal: string
  tel: string // @sensitive
  messagePatiente: string | null
  heureArriveePatiente: string
  heureSaisieSysteme: string
  heureCompletion: string | null
  dureeTotalePriseEnChargeS: number | null
  service: string
  diagnostic: string | null
  motifs: string[]
  dureeAppel: number | null
  resultat: string
  age: number | null
  sexe: string | null
  profession: string | null
  villePatiente: string | null
  centresOrientes: { nom: string; ville: string; localite?: string; telephone?: string }[] | null
  sourceDecouverte: string | null
  commentaires: string | null
  estHistorique: boolean
  notes: string | null
  motifAnnulation: MotifAnnulation | null
  motifAnnulationAutre: string | null
  justificatifDepassement: MotifDepassement | null
  justificatifDepassementAutre: string | null
  servicePatiente: 'conseil' | 'ecoute' | 'echange' | null // service payé par la patiente, null si créée manuellement par la CC
  urgence: boolean
  paiementPatienteId: string | null
  notifiePostConsultationAt: string | null // message "tout s'est bien passé ?" + suite envoyés avec succès
  satisfactionReponse: string | null // réponse de la patiente à ce message, si elle a répondu
  echecNotificationPostConsultationAt: string | null // dernier échec d'envoi (numéro invalide, erreur Twilio...)
  echecNotificationPostConsultationDetail: string | null // message d'erreur brut, pour diagnostic
  avisTraiteAt: string | null // suivi qualité : avis patiente marqué comme traité, non-null = traité
}

export type StatutPaiement = 'paye' | 'en_attente'

export type StatutPaiementPatiente = 'en_attente' | 'a_verifier' | 'paye' | 'echoue' | 'annule' | 'expire'

export interface AdminPaiementPatienteLigne {
  id: string
  tel: string // @sensitive, masqué à l'affichage
  service: 'conseil' | 'ecoute' | 'echange'
  carteJeune: boolean
  montant: number
  statut: StatutPaiementPatiente
  createdAt: string
  confirmedAt: string | null
  demandeId: string | null
}

export interface AdminPaiementLigne {
  id: string
  sfId: string
  sfNom: string
  sfPrenom: string
  mois: string            // 'YYYY-MM-DD' (premier du mois)
  montantVerse: number    // paiements.montant
  statut: StatutPaiement
  totalDu: number         // SUM(gains.montant) pour ce sf+mois
  solde: number           // totalDu - (statut === 'paye' ? montantVerse : 0)
  datePaiement: string    // paiements.date_paiement 'YYYY-MM-DD'
  notes: string | null    // paiements.notes — référence / moyen de paiement, saisi à l'enregistrement
  nbConsultations: number // COUNT(gains) pour ce sf+mois (nb de consultations rémunérées)
}

export interface SfGroupe {
  sfId: string
  sfNom: string
  sfPrenom: string
  lignes: AdminPaiementLigne[]
  totalDu: number
  totalVerse: number
  soldeEnAttente: number
  totalConsultations: number
  lignesEnAttente: { id: string | null; montant: number; mois: string }[]
}

export interface MoisAgg {
  mois: string
  verse: number
  enAttente: number
  total: number
}

export interface WhatsappMessageContentBlock {
  type: string
  text?: string
  name?: string // appel d'outil du bot (type 'tool_use')
}

export interface WhatsappMessage {
  role: 'user' | 'assistant'
  content: string | WhatsappMessageContentBlock[]
  at?: string // heure d'enregistrement (migration 094), absente sur les messages plus anciens
}

export type StatutConversationWhatsapp = 'bot' | 'a_prendre_en_charge' | 'assignee' | 'en_cours' | 'terminee'

export interface AdminWhatsappConversation {
  tel: string // @sensitive
  messages: WhatsappMessage[]
  demandeId: string | null
  demandeIdentifiant: string | null // ex. "CONSEIL-28/08/26-11" — pour relier la conversation à sa carte dans la file d'attente sans exposer plus du numéro
  demandeStatut: string | null
  paiementAVerifier: boolean // la patiente a dit avoir payé, l'équipe doit vérifier dans Wave Business
  // Détail de ce paiement, pour le valider directement depuis la conversation (2026-10-25).
  paiement?: { id: string; montant: number; telPaiement: string | null; creeLe?: string | null } | null
  statut: StatutConversationWhatsapp
  assigneeId: string | null
  assignedAt: string | null
  updatedAt: string
  createdAt: string
  // Heures d'entrée dans « À traiter » (migration 093) — absentes tant qu'elle n'est pas appliquée.
  aPrendreEnChargeAt?: string | null
  attenteDepuis?: string | null
  demandeCreeeLe?: string | null
}

export interface AdminWhatsappStats {
  totalConversations: number
  avecDemande: number
  tauxConversion: number // 0–100
  dureeMoyenneMin: number | null
  aPrendreEnCharge: number
  motsCles: Array<{ mot: string; freq: number }>
}
