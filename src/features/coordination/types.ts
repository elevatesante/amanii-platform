export type CanalContact = 'whatsapp' | 'messenger' | 'appel_telephonique' | 'inconnu'
export type ActionSf =
  | 'accepte'
  | 'refuse'
  | 'timeout'
  | 'annule_cc'
  | 'patiente_ne_repond_pas'
  | 'numero_incorrect'
  | 'deja_prise_en_charge'
  | null

export type StatutTeleconseil =
  | 'a_faire'
  | 'en_attente_sf'
  | 'accepte'
  | 'realise'
  | 'non_realise'
  | 'annule'
  | 'timeout_sf'

export interface SfAssignee {
  nom: string
  prenom: string
}

export interface Demande {
  id: string
  identifiant_unique: string
  tel: string // @sensitive — ne jamais logger
  type: 'nouvelle_demande' | 'suivi'
  canal: CanalContact
  heure_arrivee_patiente: string // ISO timestamptz
  heure_saisie_systeme: string // ISO timestamptz
  message_patiente: string | null
  statut: StatutTeleconseil
  notes: string | null
  created_at: string
  sf_assignee: SfAssignee | null
  service_type: 'conseil' | 'ecoute' | 'echange' | null // service payé par la patiente, null si créée manuellement par la CC
  urgence: boolean
  created_by?: string | null // compte de la personne qui a saisi la demande (ou compte de service du chatbot)
  createur?: PersonneEquipe | null
  attributions?: AttributionDemande[] | null
  notifie_post_consultation_at?: string | null // messages post-consultation (satisfaction/suivi/orientation) envoyés avec succès
  echec_notification_post_consultation_at?: string | null // dernier échec d'envoi (numéro invalide, erreur Twilio...)
}

// Compte de service du chatbot WhatsApp (= WHATSAPP_BOT_USER_ID côté serveur) : sert de
// created_by aux demandes créées automatiquement par le bot, pour les distinguer de celles
// saisies à la main par la coordination tant que les deux circuits coexistent.
export const CHATBOT_USER_ID = '26aab5f9-1718-4b6f-84a9-45a1d8e6b622'

export function estDemandeChatbot(demande: Pick<Demande, 'created_by'>): boolean {
  return demande.created_by === CHATBOT_USER_ID
}

// ── Qui a pris la demande (migration 077) ────────────────────────────────────
// teleconseils.dispatche_par = compte connecté au moment de l'attribution (coordinatrice
// ou admin) ; NULL = attribution faite par le serveur (chatbot, diffusion, cron). Avant
// DEBUT_SUIVI_ATTRIBUTION l'information n'était pas enregistrée : NULL = inconnu.
export const DEBUT_SUIVI_ATTRIBUTION = '2026-10-13T22:00:00Z'

export interface PersonneEquipe { prenom: string; nom: string; role?: string | null }

export interface AttributionDemande {
  heure_dispatch: string
  action_sf?: string | null
  heure_action?: string | null
  dispatcheur: PersonneEquipe | null
}

// Heure à partir de laquelle on compte l'attente d'une demande en consultation (Sophietall,
// 2026-11-02 : alerte « en retard » sur une sage-femme alors qu'elle venait d'accepter — le
// chrono partait de l'arrivée de la demande). Acceptée → heure d'acceptation ; envoyée à une
// sage-femme → heure du dernier envoi ; sinon heure d'arrivée.
export function heureReferenceAttente(d: { statut: string; heure_saisie_systeme: string; attributions?: AttributionDemande[] | null }): string {
  const derniere = [...(d.attributions ?? [])]
    .sort((a, b) => new Date(b.heure_dispatch).getTime() - new Date(a.heure_dispatch).getTime())[0]
  if (!derniere) return d.heure_saisie_systeme
  if (d.statut === 'accepte' && derniere.action_sf === 'accepte' && derniere.heure_action) return derniere.heure_action
  if (d.statut === 'en_attente_sf' || d.statut === 'accepte' || d.statut === 'timeout_sf') return derniere.heure_dispatch
  return d.heure_saisie_systeme
}

// À ajouter au select d'une requête sur `demandes`.
export const SELECT_PRISE_EN_CHARGE = `
  createur:users!created_by(prenom, nom, role),
  attributions:teleconseils!demande_id(heure_dispatch, action_sf, heure_action, dispatcheur:users!dispatche_par(prenom, nom, role))
`

export interface PriseEnChargeSource {
  created_by?: string | null
  createur?: PersonneEquipe | null
  attributions?: AttributionDemande[] | null
}

export interface PriseEnCharge { label: 'Prise par' | 'Saisie par'; nom: string }

function nomEquipe(p: PersonneEquipe): string {
  const nom = p.prenom?.trim() || p.nom?.trim() || 'Inconnu'
  return p.role === 'admin' ? `${nom} (admin)` : nom
}

export function priseEnCharge(d: PriseEnChargeSource): PriseEnCharge | null {
  const derniere = [...(d.attributions ?? [])]
    .sort((a, b) => new Date(b.heure_dispatch).getTime() - new Date(a.heure_dispatch).getTime())[0]
  if (derniere) {
    if (derniere.dispatcheur) return { label: 'Prise par', nom: nomEquipe(derniere.dispatcheur) }
    if (new Date(derniere.heure_dispatch) >= new Date(DEBUT_SUIVI_ATTRIBUTION)) {
      return { label: 'Prise par', nom: 'Automatique' }
    }
  }
  if (d.createur && d.created_by !== CHATBOT_USER_ID) return { label: 'Saisie par', nom: nomEquipe(d.createur) }
  return null
}

export const SERVICE_PATIENTE_LABELS: Record<'conseil' | 'ecoute' | 'echange', string> = {
  conseil: 'Conseil',
  ecoute: 'Écoute',
  echange: 'Échange 20 min',
}

export interface SfDisponible {
  id: string
  nom: string
  prenom: string
  contact: string | null
  indisponible: boolean
  creneaux_today: string[]
  prochaines_dispos?: { date: string; creneaux: string[] }[]  // après aujourd'hui, triées
  nb_en_cours: number  // téléconseils actifs (en_attente_sf | accepte)
}

export interface TeleconseilHistorique {
  id: string
  sf_id: string
  sf: { nom: string; prenom: string }
  statut: StatutTeleconseil
  ordre_dispatch: number
  heure_dispatch: string | null
  heure_expiration: string | null
  action_sf: ActionSf
  heure_action: string | null
}

export interface NouvelleDemandeFormData {
  tel: string // @sensitive
  heure_arrivee_patiente: string // "HH:mm"
  canal: CanalContact
  message_patiente: string
}

export type MotifAnnulation =
  | 'patiente_injoignable'
  | 'patiente_a_resolu'
  | 'hors_perimetre'
  | 'aucune_sf_disponible'
  | 'erreur_saisie'
  | 'doublon'
  | 'test'
  | 'autre'

export type MotifDepassement =
  | 'patiente_difficile_joindre'
  | 'consultation_complexe'
  | 'probleme_technique'
  | 'attente_disponibilite_sf'
  | 'autre'

export interface CentreOriente {
  nom: string
  ville: string
  localite?: string | null
  telephone?: string | null
  pays?: string | null
  carte?: string | null
}

export interface DemandeCC extends Demande {
  motif_annulation: MotifAnnulation | null
  motif_annulation_autre: string | null
  justificatif_depassement: MotifDepassement | null
  justificatif_depassement_autre: string | null
  suivi_prescrit: boolean
  orientation_prescrite: boolean
  est_historique: boolean
}

export const MOTIF_ANNULATION_LABELS: Record<MotifAnnulation, string> = {
  patiente_injoignable: 'Patiente non disponible',
  erreur_saisie: 'Numéro de la patiente erroné',
  doublon: 'Doublon',
  patiente_a_resolu: 'Patiente a résolu seule',
  hors_perimetre: 'Demande hors périmètre',
  aucune_sf_disponible: 'Aucune SF disponible',
  test: 'Test',
  autre: 'Autre',
}

export const MOTIF_DEPASSEMENT_LABELS: Record<MotifDepassement, string> = {
  patiente_difficile_joindre: 'Patiente difficile à joindre',
  consultation_complexe: 'Consultation médicalement complexe',
  probleme_technique: 'Problème technique',
  attente_disponibilite_sf: 'Attente de disponibilité SF',
  autre: 'Autre',
}

// "non_realise" n'est plus un choix distinct : la coordinatrice enregistre désormais toute
// annulation/non-réalisation sous "annule" (les anciennes lignes "non_realise" restent en base
// et sont traitées comme équivalentes partout ailleurs — cf STATUT_FILTRE_ANNULE_NON_REALISE).
export const STATUTS_CC_EDITABLES = ['realise', 'annule', 'timeout_sf'] as const

export const STATUTS_CC_LABELS: Record<(typeof STATUTS_CC_EDITABLES)[number], string> = {
  realise: 'Réalisé',
  annule: 'Annulé / Non réalisé',
  timeout_sf: 'Pas de réponse',
}

// Valeur de filtre "virtuelle" représentant les deux statuts fusionnés (annule + non_realise).
export const STATUT_FILTRE_ANNULE_NON_REALISE = 'annule_ou_non_realise' as const

export function matchStatutFiltre(statut: StatutTeleconseil, filtre: string): boolean {
  if (!filtre) return true
  if (filtre === STATUT_FILTRE_ANNULE_NON_REALISE) return statut === 'annule' || statut === 'non_realise'
  return statut === filtre
}

export type StatutSuivi = 'a_attribuer' | 'attribue' | 'realise' | 'annule'

export interface SfInfo {
  id: string
  nom: string
  prenom: string
}

export interface Suivi {
  id: string
  rapport_conseil_id: string
  tel: string // @sensitive
  date_suivi_suggeree: string | null // ISO date "YYYY-MM-DD"
  sf_initiale: SfInfo
  sf_assignee: SfInfo | null
  statut: StatutSuivi
  created_at: string
  identifiant_consultation?: string
  notes_sf: string | null      // commentaires laissés par la SF dans le rapport
  service: string | null       // service de la consultation initiale
  patiente_relancee_at?: string | null   // message du jour J envoyé (migration 070)
  patiente_disponible_at?: string | null // la patiente a répondu être disponible
  date_consultation?: string | null      // fin de la consultation où le suivi a été demandé
  teleconseil_id?: string | null         // rappel créé à l'attribution
  rappel_prevu_le?: string | null        // rappel réservé sur la prochaine dispo d'une SF (migration 081)
  sf_prevue?: SfInfo | null
  accord_demande_at?: string | null      // accord demandé juste après la consultation (migration 090)
  accord_patiente?: boolean | null       // true = d'accord, false = ne souhaite pas, null = pas de réponse claire
  accord_reponse?: string | null
  nouvelles_demandees_at?: string | null // suivi par écrit envoyé par le bot (migration 090)
  reponse_patiente?: string | null       // sa réponse écrite = suivi fait
  reponse_patiente_at?: string | null
}

// Retour après orientation (migration 090) : le bot demande 7 jours après si elle est allée au centre.
export interface RetourOrientation {
  id: string
  centre: string
  sage: string
  identifiant_consultation: string
  relance_at: string
  reponse: string | null
  rendue: boolean | null
  experience: string | null
  centre_visite: string | null
  bien_recu: boolean | null
  reponses_obtenues: boolean | null
}

export const STATUT_SUIVI_LABELS: Record<StatutSuivi, string> = {
  a_attribuer: 'À attribuer',
  attribue: 'Attribué',
  realise: 'Réalisé',
  annule: 'Annulé',
}

export const STATUTS_ACTIFS: StatutTeleconseil[] = [
  'a_faire',
  'en_attente_sf',
  'accepte',
  'timeout_sf',
]

export const CANAL_LABELS: Record<CanalContact, string> = {
  whatsapp: 'WhatsApp',
  messenger: 'Messenger',
  appel_telephonique: 'Appel téléphonique',
  inconnu: 'Non renseigné',
}

export const SOURCE_DECOUVERTE_LABELS: Record<string, string> = {
  reseaux_sociaux: 'Réseaux sociaux',
  bouche_a_oreille: 'Bouche-à-oreille',
  structure_sante: 'Structure de santé',
  carte_jeune: 'Carte Jeune',
  autre: 'Autre',
}

// La sage-femme peut sélectionner plusieurs sources : stockées en base jointes par " | ".
export function formatSourceDecouverte(raw: string | null | undefined): string {
  if (!raw) return ''
  return raw
    .split(' | ')
    .map(s => s.trim())
    .filter(Boolean)
    .map(s => SOURCE_DECOUVERTE_LABELS[s] ?? s)
    .join(', ')
}

export interface StatsDemande {
  id: string
  identifiant_unique: string
  canal: CanalContact
  heure_arrivee_patiente: string // ISO timestamptz
  heure_saisie_systeme: string // ISO timestamptz
  statut: StatutTeleconseil
  type: 'nouvelle_demande' | 'suivi'
  est_historique: boolean
  sf_assignee: { nom: string; prenom: string } | null
  motif_annulation: MotifAnnulation | null
  rapport: {
    service: string
    diagnostic: string | null
    ville: string
    source_decouverte: string | null
    duree_totale_prise_en_charge_s: number | null
    heure_completion: string
    resultat: string
    motifs: string[]
    age: number | null
    sexe: string | null
    duree_appel: number | null
  } | null
}

export type StatItem = { label: string; count: number; percent: number }

export interface StatsKPIs {
  totalDemandes: number
  totalRealisees: number
  totalNonAbouties: number
  tauxResolution: number | null // % de rapports avec resultat "resolu", parmi les rapports complétés
  tempsMoyenPriseEnChargeMin: number | null
  tempsMoyenAttributionMin: number | null
  tempsMoyenConsultationMin: number | null
  ageMoyen: number | null
  repartitionParService: StatItem[]
  repartitionParLocalisation: StatItem[]
  repartitionParSource: StatItem[]
  repartitionParCanal: StatItem[]
  repartitionParSymptome: StatItem[]
  repartitionParTranche: StatItem[]
  repartitionParResultat: StatItem[]
  repartitionParMotifAnnulation: StatItem[]
  repartitionParSexe: StatItem[]
  repartitionParZone: StatItem[]
  repartitionParTypeReclasse: StatItem[] // Conseil (≤21 min) vs Écoute (> 21 min), reclassé sur la durée réelle
}

export interface SfStat {
  nom: string
  prenom: string
  total: number
  realisees: number
  tauxResolution: number
  dureeAppelMoyenne: number | null
  tempsPriseEnChargeMoyen: number | null
}

export interface TendancesTemporelles {
  hebdo: { semaine: string; count: number }[]
  parJour: StatItem[] // ordre chronologique Lun → Dim, pas trié par count
  parHeure: { heure: number; count: number }[] // 0 → 23, ordre chronologique
}

// Tableau croisé : % de colLabels[j] parmi rowLabels[i] (pourcentage calculé par ligne)
export interface Croisement {
  rowHeader: string
  rowLabels: string[]
  colLabels: string[]
  counts: number[][]
  pct: number[][]
  nParRow: number[]
}

export interface Croisements {
  ageResultat: Croisement | null
  zoneResultat: Croisement | null
  ageMotif: Croisement | null
  zoneMotif: Croisement | null
}

// ─── Story 5.2 — Gestion des profils sages-femmes ───────────────────────────

export interface SageFemme {
  id: string
  nom: string
  prenom: string
  diplome: string | null
  contact: string | null      // téléphone professionnel SF — NON @sensitive
  langues: string | null      // ex : "Dioula, Anglais"
  actif: boolean
  indisponible: boolean
  created_at: string
}

export interface SfFormation {
  id: string
  intitule: string
  date_formation: string | null
  completedAt: string | null  // null si cette SF n'a pas complété
}

// ─── Story 5.3 — Gestion des formations (CC) ────────────────────────────────

export interface Formation {
  id: string
  intitule: string
  description: string | null
  date_formation: string | null   // 'YYYY-MM-DD'
  created_at: string
  created_by: string | null
  lien_drive: string | null
  ordre: number
}

export interface FormationAvecStats extends Formation {
  nbCompletes: number       // nombre de SF ayant completedAt non null
  tauxCompletion: number    // 0–100, arrondi entier — 0 si totalSfActives = 0
}

export interface SfCompletionStatus {
  id: string
  nom: string
  prenom: string
  completedAt: string | null  // null si pas encore complétée
}

export interface SfGainMois {
  mois: string            // 'YYYY-MM-DD' (premier jour du mois)
  totalDu: number         // FCFA : somme des gains du mois
  totalVerse: number      // FCFA : somme des paiements admin du mois (0 si pas encore)
}

export type StatutSF = 'actif' | 'inactif' | 'indisponible'

export function getStatutSF(sf: SageFemme): StatutSF {
  if (!sf.actif) return 'inactif'
  if (sf.indisponible) return 'indisponible'
  return 'actif'
}

export const STATUT_SF_LABELS: Record<StatutSF, string> = {
  actif: 'Actif',
  inactif: 'Inactif',
  indisponible: 'Indisponible',
}

// ─── Idées de formation soumises par les sages-femmes (bottom-up) ───────────

export type StatutIdeeFormation = 'nouvelle' | 'traitee' | 'rejetee'

export interface IdeeFormation {
  id: string
  theme: string
  pourquoi: string
  raisons: string[]
  raisonAutre: string | null
  statut: StatutIdeeFormation
  formationId: string | null
  createdAt: string
  sf: { id: string; nom: string; prenom: string }
}

export const STATUT_IDEE_FORMATION_LABELS: Record<StatutIdeeFormation, string> = {
  nouvelle: 'Nouvelle',
  traitee: 'Traitée',
  rejetee: 'Rejetée',
}

// ─── Story 5.4 — CRUD annuaire des centres de santé (CC) ────────────────────

export interface CentreSante {
  id: string
  nom: string
  ville: string
  localite: string | null  // commune (ex: Abobo, Yopougon — surtout pertinent pour Abidjan)
  telephone: string | null
  region: string | null    // informatif uniquement, non affiché à la SF
  district: string | null  // informatif uniquement, non affiché à la SF
  pays: string
  actif: boolean
  created_at: string
  updated_at: string
}
