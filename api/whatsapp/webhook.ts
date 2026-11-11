import type { VercelRequest, VercelResponse } from '@vercel/node'
import Anthropic from '@anthropic-ai/sdk'
import { supabaseAdmin } from '../_lib/supabaseAdmin'
import { sendWhatsappMessage, retirerEtoiles, verifyTwilioSignature, normalizeWhatsappTel, sendTypingIndicator, getAmaniiReferralLink, listerMessagesEnvoyesA } from '../_lib/whatsapp'
import { enregistrerAvisSiAttendu, signalerAvis, notifierNouvelAvis, type NiveauAvis } from '../_lib/avisPatientes'
import { envoyerSuiteAvis } from '../_lib/postConsultation'
import { enregistrerRetourPatiente } from '../_lib/retoursPatientes'
import { enregistrerMediasEntrants, nombreDeMedias, seulementAutocollants, libelleMedias, accuseReceptionMedia, noteMediaPourClaude, type TypeMedia } from '../_lib/mediasPatientes'
import { numeroTelSuspect, normaliserTelSaisiParPatiente, estNumeroCameroun, MOMO_NUMERO_AFFICHE, MOMO_MARQUEUR } from '../_lib/phone'
import { dispatcherAutomatiquement } from '../_lib/dispatch'
import { createCheckoutSession } from '../_lib/wave'
import { getSystemPromptBlocs } from '../_lib/systemPrompt'
import { assurerAbonnement, contexteAbonnementPourClaude, anonymiserDonneesCycle, statutAbonnement } from '../_lib/abonnementCycle'
import { notifyNouvelleDemande, notifyUrgenceSignalee, sendPushToRoles, sendPushToUser } from '../_lib/pushNotifications'
import { paiementLance } from '../_lib/modePaiement'
import { enregistrerEtape, annonceUnePrestation, classerEtEnregistrerParcours, PROPOSITION_SF_RE } from '../_lib/parcours'
import { dateDonneeParPatiente, refusDate, questionsCycleManquantes, refusQuestionnaire } from '../_lib/gardeFouCycle'
import {
  enregistrerCycle,
  enregistrerProfilAccueil,
  obtenirEstimationCycle,
  estimerDepuisJournal,
  formaterEstimationPourClaude,
  mettreAJourConsentementRappels,
} from '../_lib/cycles'

// Corps brut requis pour vérifier la signature Twilio (X-Twilio-Signature) — le parsing
// automatique de Vercel reformaterait les données et ferait échouer la vérification.
export const config = {
  api: { bodyParser: false },
}

const anthropic = new Anthropic()

// Bascule freemium (Sophietall, 2026-08-16) : la mise en relation avec une sage-femme
// reste GRATUITE pour l'instant — le paiement Wave (Conseil/Écoute) est prévu pour
// octobre 2026. Le code Wave (api/_lib/wave.ts, api/wave/webhook.ts) reste en place tel
// quel, simplement pas utilisé tant que ce flag est absent/false. Pour activer le
// paiement en octobre : ajouter FREEMIUM_PAIEMENT_ACTIF=true sur Vercel et redéployer —
// aucun autre changement de code nécessaire.

// Passage au payant : UNIQUEMENT sur signal de Sophietall (2026-10-19 : « Amanii n'est pas
// encore payant, c'est moi qui te donnerai le signal »). L'ancienne bascule automatique par
// date (1er puis 15 octobre) a fait passer le bot en parcours payant le 15/10 sans accord —
// supprimée. Interrupteur : config.paiement_actif (api/_lib/modePaiement.ts, migration 080).
// Uniquement pour les numéros ivoiriens : aucun moyen d'encaisser depuis le Cameroun, la
// RDC, etc. normalizeWhatsappTel renvoie un numéro local (0XXXXXXXXX) pour la Côte d'Ivoire
// et un numéro international (+XXX…) pour tous les autres pays.

// Numéros de l'équipe qui voient déjà le parcours payant, pour le tester de bout en bout
// sans toucher aux vraies patientes (ex. "0700000005,0700000000").
const NUMEROS_TEST_PAIEMENT = (process.env.PAIEMENT_NUMEROS_TEST ?? '').split(',').map((n) => n.trim()).filter(Boolean)

// Payant pour tous les numéros, étrangers compris (Sophietall, 2026-10-25 : une patiente du
// Mali arrivée par la pub s'est vu offrir la séance). Si elle ne peut pas payer par Wave depuis
// son pays, un proche peut payer pour elle (consigne déjà dans le prompt payant).
async function paiementActif(tel: string): Promise<boolean> {
  if (NUMEROS_TEST_PAIEMENT.includes(tel)) return true
  return paiementLance()
}

const SIGNALER_URGENCE_TOOL: Anthropic.Tool = {
  name: 'signaler_urgence',
  description:
    "Prévient immédiatement l'équipe Amanii (alerte affichée sur la conversation, AUCUNE mise en relation avec une sage-femme), quand la situation décrite par la patiente évoque un danger immédiat (saignement abondant, douleur intense soudaine, détresse sévère, violence, signes de danger de grossesse...) OU quand elle exprime le souhait de mettre fin à une grossesse (interruption de grossesse, avortement). À appeler une seule fois par conversation.",
  input_schema: {
    type: 'object',
    properties: {
      motif: {
        type: 'string',
        description: 'Résumé bref et neutre (1-2 phrases) de la situation décrite, sans diagnostic.',
      },
    },
    required: ['motif'],
  },
}

// Retour de la patiente sur une consultation (Sophietall, 2026-10-17, migration 078) : le bot
// classe l'avis ; mitigé / négatif / grave = alerte à l'admin et aux coordinatrices.
const SIGNALER_AVIS_TOOL: Anthropic.Tool = {
  name: 'signaler_avis',
  description:
    "Enregistre le retour de la patiente sur une consultation déjà faite avec une sage-femme d'Amanii (comment ça s'est passé, ce qu'elle a aimé ou pas, un reproche, un remerciement détaillé), même plusieurs jours ou semaines après. À appeler AVANT de lui répondre, à chaque message qui donne ou complète un avis. C'est le SEUL moyen de faire remonter un retour à l'équipe : sans cet appel réussi, personne n'en est informé. Ne pas appeler pour un simple « ok », « merci » ou « d'accord » sans contenu.",
  input_schema: {
    type: 'object',
    properties: {
      niveau: {
        type: 'string',
        enum: ['positif', 'mitige', 'negatif', 'grave'],
        description:
          "positif = satisfaite sans réserve ; mitige = globalement contente mais avec un bémol, une gêne ou un reproche, même léger (ex. « elle voulait raccrocher vite ») ; negatif = mécontente, mal reçue, pas aidée, pas rappelée ; grave = maltraitance, propos déplacés, erreur médicale, mise en danger, ou elle va mal à cause de la consultation. En cas de doute entre deux niveaux, choisis le plus sévère.",
      },
      resume: {
        type: 'string',
        description: "Une phrase neutre pour l'équipe, ce que la patiente reproche ou apprécie (ex. « A trouvé l'échange trop pressé, impression que la SF voulait raccrocher vite »).",
      },
      texte_patiente: {
        type: 'string',
        description: 'Le ou les messages de la patiente qui portent cet avis, recopiés tels quels.',
      },
    },
    required: ['niveau', 'resume', 'texte_patiente'],
  },
}

// Lien Wave fixe (en attendant l'API) : la patiente dit elle-même qu'elle a payé, la
// coordinatrice vérifie dans Wave Business (voir migration 067, valider_paiement_manuel).
const DECLARER_PAIEMENT_TOOL: Anthropic.Tool = {
  name: 'declarer_paiement_effectue',
  description:
    "À appeler quand la patiente dit qu'elle a payé le lien Wave. Prévient l'équipe, qui vérifie le paiement dans Wave Business avant de lancer la mise en relation. N'affirme jamais à la patiente que le paiement est confirmé.",
  input_schema: {
    type: 'object',
    properties: {
      numero_wave: {
        type: 'string',
        description: "Numéro Wave utilisé pour payer, UNIQUEMENT s'il est différent de son numéro WhatsApp (ex. un proche a payé). Laisser vide sinon.",
      },
    },
    required: [],
  },
}

const GENERER_LIEN_PAIEMENT_TOOL: Anthropic.Tool = {
  name: 'generer_lien_paiement_wave',
  description:
    "Génère le lien de paiement Wave pour une séance avec une sage-femme : Conseil (santé sexuelle et reproductive, 15 min) ou Écoute (bien-être mental, 30 min) — le montant est celui annoncé dans tes consignes (tarif Carte Jeune compris quand il s'applique). À appeler une fois que la patiente a dit oui à la séance annoncée. La demande n'est créée dans Amanii App qu'après confirmation du paiement.",
  input_schema: {
    type: 'object',
    properties: {
      service: {
        type: 'string',
        enum: ['conseil', 'ecoute'],
        description: "La séance que tu as annoncée à la patiente : 'conseil' (santé sexuelle et reproductive) ou 'ecoute' (bien-être mental).",
      },
      motif: {
        type: 'string',
        description: 'Résumé bref et neutre (1-2 phrases) du motif exprimé par la patiente, sans diagnostic.',
      },
      tel_confirme: {
        type: 'string',
        description: "Numéro que la patiente vient de taper elle-même pour confirmer/corriger son numéro de rappel — uniquement quand tu viens de le lui redemander suite à un signalement de numéro incomplet. Ne jamais remplir ce champ sinon.",
      },
    },
    required: ['service', 'motif'],
  },
}

const CHERCHER_DISPO_SF_TOOL: Anthropic.Tool = {
  name: 'chercher_disponibilite_sage_femme',
  description:
    "Vérifie si une sage-femme précise est disponible, dès que la patiente demande explicitement à reparler d'une sage-femme en particulier (nom donné, ou « la même que la dernière fois »). À appeler AVANT de proposer la mise en relation. Ne jamais deviner une disponibilité sans appeler cet outil.",
  input_schema: {
    type: 'object',
    properties: {
      nom: {
        type: 'string',
        description:
          "Nom ou prénom donné par la patiente. Laisser vide si elle dit seulement « la même que la dernière fois » sans donner de nom — le système retrouve alors automatiquement la sage-femme de sa dernière consultation à partir de son numéro.",
      },
    },
    required: [],
  },
}

const CHERCHER_CENTRES_TOOL: Anthropic.Tool = {
  name: 'chercher_centres_sante',
  description:
    "Cherche des centres de santé dans la base Amanii (~3000 centres en Côte d'Ivoire) par ville, pour orienter la patiente vers un service en présentiel (contraception, dépistage IST, suivi de grossesse, etc.). À utiliser quand la patiente demande où se rendre ou où trouver un centre proche. Peut être appelé plusieurs fois par conversation (villes différentes).",
  input_schema: {
    type: 'object',
    properties: {
      ville: {
        type: 'string',
        description: "Ville ou commune indiquée par la patiente (ex. Abidjan, Bouaké, Yopougon).",
      },
      adulte: {
        type: 'boolean',
        description: "true si la personne n'est clairement plus une jeune (25 ans ou plus, ou des indices nets : enfant adolescent, mariée depuis des années, essaie d'avoir un enfant depuis longtemps…). Les SSU-SAJ sont réservés aux jeunes : ils ne seront alors pas proposés. false ou absent si elle est jeune ou si tu ne sais pas.",
      },
    },
    required: ['ville'],
  },
}

// Suivi du cycle (Sophietall, 2026-08-24) — gratuit dès maintenant, jamais gaté par
// FREEMIUM_PAIEMENT_ACTIF (voir mémoire projet_pivot_suivi_cycle_sept2026). Deux outils
// distincts plutôt qu'un seul : demarrer_suivi_cycle porte dans sa description la
// restriction de déclenchement (sur demande explicite uniquement, jamais proposé dans le
// menu de mise en relation), logger_cycle n'a plus à re-vérifier cette éligibilité une
// fois le suivi commencé.
const DEMARRER_SUIVI_CYCLE_TOOL: Anthropic.Tool = {
  name: 'demarrer_suivi_cycle',
  description:
    "Démarre le suivi du cycle : enregistre la date de début des dernières règles de la patiente et renvoie une première estimation (prochaines règles, fenêtre de fertilité). À appeler UNIQUEMENT si la patiente demande explicitement à suivre/enregistrer son cycle, ou si elle en parle déjà spontanément (ses règles, leur régularité) — ne jamais le proposer de toi-même comme une option supplémentaire à côté de la mise en relation avec une sage-femme. N'appelle cet outil qu'une seule fois par conversation ; utilise logger_cycle pour toute date de règles donnée ensuite.",
  input_schema: {
    type: 'object',
    properties: {
      date_debut_dernieres_regles: {
        type: 'string',
        description:
          'Date de début des dernières règles, au format AAAA-MM-JJ — convertie à partir de ce que dit la patiente, en utilisant la date du jour indiquée plus haut dans ce prompt.',
      },
      duree_regles_jours: {
        type: 'integer',
        description:
          "Durée habituelle des règles en jours — convertis son choix parmi les options proposées (2-3 / 4-5 / 6-7 / plus de 7 jours) en un nombre représentatif.",
      },
      duree_cycle_estimee_jours: {
        type: 'integer',
        description:
          "Durée habituelle de son cycle telle qu'elle la perçoit — convertis son choix parmi les options proposées (moins de 21 / 21 à 35 / plus de 35 jours) en un nombre représentatif ; laisse vide si elle répond qu'elle ne sait pas.",
      },
      souhaite_rappels: {
        type: 'boolean',
        description:
          "true si elle a dit vouloir recevoir un petit message avant ses prochaines règles et sa période de fertilité, false si elle a dit non. Laisse vide si tu ne lui as pas encore posé la question.",
      },
      age: {
        type: 'integer',
        description: "Âge de la patiente en années (question 2 du questionnaire d'accueil). Laisse vide si elle ne l'a pas donné.",
      },
      regularite: {
        type: 'string',
        enum: ['reguliers', 'irreguliers', 'inconnu'],
        description: "Régularité perçue des cycles (question 5) : 'reguliers', 'irreguliers', ou 'inconnu' si elle a dit ne pas savoir.",
      },
      flux: {
        type: 'string',
        enum: ['leger', 'normal', 'abondant'],
        description: "Flux pendant les règles (question 6).",
      },
      douleur: {
        type: 'string',
        enum: ['aucune', 'legere', 'moyenne', 'forte'],
        description: "Niveau de douleur pendant les règles (question 7) : 'aucune', 'legere', 'moyenne' ou 'forte'.",
      },
      autres_symptomes: {
        type: 'array',
        items: { type: 'string' },
        description: "Autres symptômes cités (question 8), en minuscules sans accent parmi : ballonnements, fatigue, mal_de_tete, seins_sensibles, sautes_humeur, acne. Mets ['rien'] si elle dit qu'il n'y a rien de particulier.",
      },
      saignement_hors_regles: {
        type: 'string',
        enum: ['oui', 'non', 'ne_sait_pas'],
        description: "A-t-elle actuellement des saignements en dehors de ses règles ? (question dédiée, distincte de la douleur/du flux habituels).",
      },
      grossesse_possible: {
        type: 'string',
        enum: ['oui', 'non', 'ne_sait_pas', 'prefere_ne_pas_dire'],
        description: "Grossesse connue ou possible actuellement, d'après sa réponse à la question posée sans jugement. 'prefere_ne_pas_dire' si elle a utilisé l'option de ne pas répondre — ne jamais insister dans ce cas.",
      },
      contraception: {
        type: 'string',
        enum: ['aucune', 'pilule_ou_hormonal', 'diu', 'autre', 'prefere_ne_pas_dire'],
        description: "Méthode de contraception ou dispositif pouvant modifier les règles, si elle en utilise un.",
      },
      consentement_donnees: {
        type: 'boolean',
        description: "true si elle a accepté, après l'explication brève sur l'usage de ses données, false si elle a refusé.",
      },
    },
    required: ['date_debut_dernieres_regles'],
  },
}

// Calcul de dates du cycle fait par le code, jamais par le modèle (relecture du 2026-10-22 :
// dates fausses données de tête). Sans date : estimation du suivi enregistré ; avec une date :
// calcul ponctuel, rien n'est enregistré.
const CALCULER_DATES_CYCLE_TOOL: Anthropic.Tool = {
  name: 'calculer_dates_cycle',
  description:
    "Calcule les prochaines règles et la période fertile. À appeler AVANT de donner la moindre date de règles, d'ovulation ou de période fertile. Sans date : renvoie l'estimation de son suivi enregistré. Avec une date (question ponctuelle, sans suivi) : calcule sans rien enregistrer.",
  input_schema: {
    type: 'object',
    properties: {
      date_debut_dernieres_regles: {
        type: 'string',
        description: 'Seulement pour un calcul ponctuel : début de ses dernières règles, AAAA-MM-JJ.',
      },
      duree_cycle_jours: {
        type: 'integer',
        description: 'Durée de son cycle si elle la connaît (sinon 28 jours sont utilisés).',
      },
    },
  },
}

const LOGGER_CYCLE_TOOL: Anthropic.Tool = {
  name: 'logger_cycle',
  description:
    "Enregistre une nouvelle date de début de règles pour une patiente qui suit déjà son cycle avec toi, et renvoie une estimation mise à jour. À appeler chaque fois qu'elle donne une nouvelle date de règles dans une conversation ultérieure. Peut être appelé plusieurs fois dans le même tour si elle donne plusieurs dates d'un coup.",
  input_schema: {
    type: 'object',
    properties: {
      date_debut_regles: {
        type: 'string',
        description: 'Date de début des règles données par la patiente, au format AAAA-MM-JJ.',
      },
      duree_regles_jours: {
        type: 'integer',
        description: 'Durée habituelle des règles en jours, seulement si la patiente la donne spontanément.',
      },
      duree_cycle_estimee_jours: {
        type: 'integer',
        description: "Durée habituelle de son cycle telle qu'elle la perçoit, seulement si elle la donne spontanément.",
      },
    },
    required: ['date_debut_regles'],
  },
}

// Fin des règles (Sophietall, 2026-09-24) : les rappels « jour J », « pendant les règles »
// et « fin des règles » demandent à la patiente de prévenir quand elles sont finies — sans
// cet outil, sa réponse n'était enregistrée nulle part. Met à jour la durée des règles du
// cycle en cours, qui affine les prochaines estimations (durée moyenne, date du rappel
// « fin des règles »).
const TERMINER_REGLES_TOOL: Anthropic.Tool = {
  name: 'terminer_regles',
  description:
    "Enregistre la date de fin des règles en cours d'une patiente qui suit son cycle avec toi. À appeler dès qu'elle dit que ses règles sont finies ou arrêtées (\"c'est fini depuis hier\", \"elles se sont arrêtées le 22\"). Convertis toute date relative en AAAA-MM-JJ.",
  input_schema: {
    type: 'object',
    properties: {
      date_fin_regles: {
        type: 'string',
        description: 'Dernier jour de saignement, au format AAAA-MM-JJ.',
      },
    },
    required: ['date_fin_regles'],
  },
}

// Abonnement au suivi du cycle (migration 072) : 500 F / mois ou 1 200 F / 3 mois, même
// circuit de paiement que les consultations (lien Wave fixe, « c'est payé », vérification).
const PAYER_SUIVI_CYCLE_TOOL: Anthropic.Tool = {
  name: 'payer_suivi_cycle',
  description:
    "Génère le lien de paiement Wave pour continuer ou réactiver le suivi du cycle, une fois que la patiente a choisi 1 mois (500 F) ou 3 mois (1 200 F).",
  input_schema: {
    type: 'object',
    properties: {
      formule: { type: 'string', enum: ['1_mois', '3_mois'] },
    },
    required: ['formule'],
  },
}

// Droit à l'effacement (migration 072) : jamais sans confirmation explicite de la patiente.
const SUPPRIMER_DONNEES_TOOL: Anthropic.Tool = {
  name: 'supprimer_mes_donnees',
  description:
    "Efface l'historique de cycle, le profil et la conversation de la patiente (seules des statistiques anonymes, sans son numéro, sont gardées). N'appelle cet outil qu'APRÈS lui avoir expliqué ce qui sera effacé et obtenu une confirmation claire (confirme = true).",
  input_schema: {
    type: 'object',
    properties: {
      confirme: { type: 'boolean', description: 'true seulement si elle vient de confirmer explicitement.' },
    },
    required: ['confirme'],
  },
}

// Mécanique STOP/consentement demandée par les deux relectures de validation
// (2026-09-19) : une patiente déjà suivie doit pouvoir arrêter (ou réactiver) les
// rappels proactifs à tout moment de la relation, pas seulement en répondant à la
// question posée à l'accueil (demarrer_suivi_cycle).
const GERER_RAPPELS_CYCLE_TOOL: Anthropic.Tool = {
  name: 'gerer_rappels_cycle',
  description:
    "Active ou désactive les rappels proactifs du suivi du cycle (fenêtre de fertilité, avant les règles...) pour une patiente qui suit déjà son cycle avec toi. Appelle-le dès qu'elle demande d'arrêter ces messages ('stop', 'arrête les messages', 'je veux plus de rappels') ou de les réactiver — à tout moment de la conversation, pas seulement à l'accueil.",
  input_schema: {
    type: 'object',
    properties: {
      souhaite_rappels: {
        type: 'boolean',
        description: 'true pour activer/réactiver les rappels, false pour les arrêter.',
      },
    },
    required: ['souhaite_rappels'],
  },
}

export type StatutConversation = 'bot' | 'a_prendre_en_charge' | 'assignee' | 'en_cours' | 'terminee'

interface ConversationRow {
  tel: string
  messages: Anthropic.MessageParam[]
  demande_id: string | null
  paiement_patiente_id: string | null
  last_wamid: string | null
  statut: StatutConversation
  verification_en_attente: 'satisfaction' | 'sf_contactee' | 'patiente_relance_sf' | 'suivi_du_jour' | null
  verification_rapport_id: string | null
  numero_confirmation_demandee: boolean
  source: string | null
  updated_at: string | null
  // Posé seulement par loadOrCreateConversation, quand la ligne vient d'être créée.
  nouvelle?: boolean
}

async function readRawBody(req: VercelRequest): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function parseFormBody(rawBody: string): Record<string, string> {
  const params: Record<string, string> = {}
  for (const [key, value] of new URLSearchParams(rawBody)) {
    params[key] = value
  }
  return params
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).end()
    return
  }

  const rawBody = await readRawBody(req)
  const params = parseFormBody(rawBody)
  const signature = req.headers['x-twilio-signature']
  const webhookUrl = `https://${req.headers.host}${req.url}`

  if (!verifyTwilioSignature(webhookUrl, params, typeof signature === 'string' ? signature : undefined)) {
    console.error('[whatsapp/webhook] signature invalide', { webhookUrl })
    res.status(401).end()
    return
  }

  // On attend la fin complète du traitement avant de répondre : sur le runtime
  // serverless de Vercel, du code exécuté après res.end() n'a aucune garantie de
  // continuer à tourner (le conteneur peut être gelé dès la réponse envoyée).
  try {
    await processIncoming(params)
  } catch (err) {
    console.error('[whatsapp/webhook] échec traitement message entrant', err)
  }
  await Promise.allSettled(envoisEnArrierePlan.splice(0))
  res.status(200).end()
}

async function processIncoming(params: Record<string, string>): Promise<void> {
  const from = params.From // ex. "whatsapp:+2250700000000"
  const messageSid = params.MessageSid
  let body = params.Body
  if (!from || !messageSid) return // requête inattendue, rien à faire

  const tel = normalizeWhatsappTel(from)
  // Diagnostic (2026-08-21) : un numéro stocké à 9 chiffres au lieu de 10 a été signalé,
  // sans aucune trace du numéro brut envoyé par Twilio pour comprendre où le chiffre se
  // perd — on log désormais systématiquement les deux valeurs.
  console.log('[whatsapp/webhook] numéro reçu', { from, tel })

  // Photos, audios, vidéos (Sophietall, 2026-10-18, migration 079) : copiés et joints à la
  // demande, la coordinatrice est alertée et les traite à la main (≈ 20 / mois, pas
  // d'analyse automatique). Les autocollants sont ignorés.
  const autocollants = seulementAutocollants(params)
  const avecMedias = nombreDeMedias(params) > 0 && !autocollants
  if (!body && !avecMedias) {
    if (autocollants) return
    await sendWhatsappMessage(
      from,
      "Merci pour ton message 💜 Pour l'instant je ne peux lire que du texte — peux-tu m'écrire ce que tu veux me dire ?",
    )
    return
  }

  // Sage-femme qui écrit au numéro du bot (2026-10-20 : 5 sages ont répondu « Oui, je
  // confirme » à l'ancien rappel de disponibilité et reçu le message d'accueil patientes).
  if (await estNumeroSageFemme(tel)) {
    console.info('[whatsapp/webhook] message d\'une sage-femme sur le numéro du bot', { tel })
    await sendWhatsappMessage(
      from,
      "Bonjour 💜 Ce numéro est réservé aux patientes. Pour vos disponibilités et vos demandes, passez par l'appli Amanii (app.amanii.chat). Pour toute autre question, écrivez à la coordination.",
    )
    return
  }

  const conversation = await loadOrCreateConversation(tel)
  if (conversation.last_wamid === messageSid) return // relivraison Twilio du même message
  // En parallèle de la réponse du bot (pas d'attente avant Claude, limite des 10 s) ; le
  // handler attend la fin de l'envoi avant de répondre à Twilio.
  envoisEnArrierePlan.push(alerterConversation(conversation, body))

  const typesMedias = avecMedias ? await enregistrerMediasEntrants(tel, params, body || null, messageSid) : []
  if (avecMedias && !body) {
    await repondreMediaSansTexte(conversation, typesMedias, messageSid)
    return
  }

  body = await enregistrerSource(conversation, body)
  // Tunnel de conversion (migration 088) : noté après la source, que la fonction SQL relit.
  if (conversation.nouvelle) envoisEnArrierePlan.push(enregistrerEtape(tel, 'conversation'))
  // Fichier envoyé avec une légende : le bot répond à la légende comme d'habitude, en
  // sachant qu'un fichier l'accompagne (l'équipe vient d'être alertée, la patiente ne le sait pas).
  if (avecMedias) body = `${body}\n${noteMediaPourClaude(typesMedias)}`

  // Avis patientes : rattache la réponse au message de satisfaction par le numéro, même
  // sans marqueur sur la conversation (voir api/_lib/avisPatientes.ts). Ne bloque jamais le bot.
  let rapportSatisfaction: string | null = null
  if (conversation.verification_en_attente !== 'sf_contactee') {
    rapportSatisfaction = await enregistrerAvisSiAttendu(tel, body).catch(err => {
      console.error('[whatsapp/webhook] échec enregistrement avis patiente', err)
      return null
    })
  }
  const reponseSatisfaction = rapportSatisfaction !== null
  // Réponse au suivi écrit ou à « tu as pu aller au centre ? » (Sophietall, 2026-11-02).
  const retour = reponseSatisfaction
    ? null
    : await enregistrerRetourPatiente(tel, body).catch(err => {
        console.error('[whatsapp/webhook] échec enregistrement retour patiente', err)
        return null
      })

  // Suivi qualité post-consultation (Sophietall, 2026-08-21). Deux cas, traités
  // différemment :
  // - 'sf_contactee' (relance à 30 min, voir api/cron/check-delais.ts) : question fermée
  //   inventée par nous, jamais vue par Claude — réponse interceptée et traitée ici.
  // - 'satisfaction' (voir notify-post-consultation.ts) : le prompt sait déjà distinguer
  //   un simple "ça va" d'un nouveau problème (section "Après une consultation déjà
  //   réalisée") — on enregistre juste la réponse brute pour la compilation qualité, sans
  //   court-circuiter Claude, sinon une patiente qui décrit un vrai souci ici se ferait
  //   couper par un message générique.
  if (conversation.verification_en_attente === 'sf_contactee') {
    await traiterReponseSfContactee(conversation, body, messageSid)
    return
  }

  // "Patiente ne répond pas" (Sophietall, 2026-09-17) : la SF a signalé ne pas avoir réussi
  // à joindre la patiente (signaler_patiente_ne_repond_pas, migration 061) — la demande
  // reste dans sa file 15 minutes pendant que notify-patiente-injoignable.ts lui demande de
  // répondre si elle est disponible. Toute réponse dans cette fenêtre = "je suis dispo",
  // interceptée ici plutôt que passée à Claude (question fermée, pas une conversation).
  if (conversation.verification_en_attente === 'suivi_du_jour') {
    const geree = await traiterReponseSuiviDuJour(conversation, body, messageSid)
    if (geree) return
    conversation.verification_en_attente = null
  }

  if (conversation.verification_en_attente === 'patiente_relance_sf') {
    const geree = await traiterReponsePatienteRelanceSf(conversation, body, messageSid)
    if (geree) return
    // Fenêtre expirée (ou demande plus dans cet état) : on laisse le message continuer
    // normalement vers Claude ci-dessous, juste après avoir levé le marqueur.
    conversation.verification_en_attente = null
    await supabaseAdmin
      .from('whatsapp_conversations')
      .update({ verification_en_attente: null })
      .eq('tel', tel)
  }

  if (conversation.verification_en_attente === 'satisfaction' && conversation.verification_rapport_id) {
    await supabaseAdmin
      .from('rapports_conseil')
      .update({ satisfaction_reponse: body, satisfaction_repondue_at: new Date().toISOString() })
      .eq('id', conversation.verification_rapport_id)
    await supabaseAdmin
      .from('whatsapp_conversations')
      .update({ verification_en_attente: null, verification_rapport_id: null })
      .eq('tel', tel)
    // La réponse continue vers Claude normalement (pas de `return` ici) — c'est lui qui
    // décide de la suite (accusé de réception + invitation à recommander Amanii si tout va
    // bien, ou reprise du parcours normal si elle décrit un nouveau problème), voir
    // systemPrompt.ts § "Après une consultation déjà réalisée". Le lien de parrainage est
    // injecté dans le prompt via getSystemPrompt() ci-dessous plutôt qu'envoyé séparément
    // ici, pour éviter un double message et laisser Claude juger du bon moment/contexte
    // (Sophietall, 2026-08-28).
  }

  // Prise en main manuelle (Sophietall, 2026-08-16) : quand un·e admin/coordinatrice a
  // cliqué "Prendre la main", le bot n'intervient plus — le message entrant est juste
  // enregistré pour que la personne le voie et réponde elle-même (voir
  // api/whatsapp/manual-reply.ts). On ne bloque JAMAIS un renvoi de message : "terminee"
  // n'est pas un état bloquant, la conversation redevient "bot" au message suivant.
  if (conversation.statut === 'assignee' || conversation.statut === 'en_cours') {
    await supabaseAdmin
      .from('whatsapp_conversations')
      .update({
        messages: [...conversation.messages, { role: 'user', content: body }],
        last_wamid: messageSid,
        updated_at: new Date().toISOString(),
      })
      .eq('tel', tel)
    return
  }

  const messages: Anthropic.MessageParam[] = [...conversation.messages, { role: 'user', content: body }]

  // Filet de sécurité (incident du 2026-09-17, message "Bonjour la sage" jamais enregistré
  // ni répondu) : le plan Vercel Hobby tue la fonction sans erreur ni log si Claude dépasse
  // 10s (le commentaire de runClaudeTurn documente 5 à 16s de latence observée) — jusqu'ici
  // le message de la patiente n'était sauvegardé qu'APRÈS la réponse de Claude, donc un kill
  // en plein vol le faisait disparaître intégralement. On l'enregistre dès maintenant, avant
  // l'appel à Claude, avec last_wamid déjà posé : si la fonction meurt ensuite, le message
  // reste visible dans l'admin au lieu d'être perdu, et un retry Twilio du même messageSid
  // sera dédupliqué par le check `last_wamid === messageSid` plus haut plutôt que de relancer
  // Claude depuis zéro (risque de demande dupliquée).
  await supabaseAdmin
    .from('whatsapp_conversations')
    .update({
      messages,
      last_wamid: messageSid,
      updated_at: new Date().toISOString(),
    })
    .eq('tel', tel)

  sendTypingIndicator(messageSid).catch(err =>
    console.error('[whatsapp/webhook] échec indicateur "en train d\'écrire"', err),
  )

  // Messages automatiques d'Amanii (Sophietall, 2026-10-10/11) : « La sage-femme X va
  // t'appeler », « Comment ça s'est passé avec la sage-femme ? », etc. partent hors du bot et
  // ne sont pas dans l'historique, si bien que Claude prenait la réponse (« D'accord »,
  // « Très bien merci ») pour un 1er contact (message d'accueil) ou se mettait à parler comme
  // la sage-femme. On les retrouve dans l'historique Twilio et on les donne en contexte pour ce
  // tour seulement ; l'historique enregistré garde le message tel que la patiente l'a écrit.
  const automatiques = await messagesAmaniiHorsHistorique(from, conversation.messages).catch(err => {
    console.error('[whatsapp/webhook] échec lecture messages envoyés (Twilio)', err)
    return [] as string[]
  })
  // Simple accusé de réception en boucle (Sophietall, 2026-10-17) : « Ok » → « Avec plaisir,
  // prends soin de toi » → « D'accord » → « Avec plaisir, prends bien soin de toi »… Si elle
  // répond encore juste « ok / d'accord / merci » alors que son message précédent était déjà
  // un accusé de réception auquel le bot a répondu, l'échange est clos : on enregistre sans
  // répondre (le message reste visible dans l'admin). Jamais si le bot venait de poser une
  // question ou si un message automatique est parti entre-temps.
  // Sans être sèche (Sophietall, 2026-10-19) : à la première politesse après la clôture, un
  // simple « 💜 » plutôt que le silence ; ensuite seulement, plus de réponse.
  if (automatiques.length === 0 && estFormulePolitesse(body) && echangeDejaClos(conversation.messages)) {
    const dernier = conversation.messages[conversation.messages.length - 1]
    if (dernier?.role === 'assistant' && texteMessage(dernier).trim() !== COEUR_CLOTURE) {
      await sendWhatsappMessage(from, COEUR_CLOTURE)
      await supabaseAdmin
        .from('whatsapp_conversations')
        .update({ messages: [...messages, { role: 'assistant', content: COEUR_CLOTURE }] })
        .eq('tel', tel)
      return
    }
    console.info('[whatsapp/webhook] accusé de réception répété, pas de réponse')
    return
  }

  // Campagne « Je veux suivre mon cycle » (Sophietall, 2026-11-08, ••58) : ce message doit
  // TOUJOURS déclencher la compagne de cycle. Le bot, lui, avait inventé une date de règles au
  // lieu d'envoyer le message d'ouverture. Réponse fixe, sans passer par Claude : le message
  // d'ouverture mot pour mot (systemPrompt.ts, « Accueil du suivi »), ou, si elle suit déjà son
  // cycle avec Amanii, la question de la date. La suite (questionnaire) reste au bot.
  if (CAMPAGNE_CYCLE_RE.test(body.trim())) {
    const dejaSuivie = await suitDejaSonCycle(tel)
    const reponse = dejaSuivie ? MESSAGE_REPRISE_CYCLE : MESSAGE_OUVERTURE_CYCLE
    await sendWhatsappMessage(from, reponse)
    await supabaseAdmin
      .from('whatsapp_conversations')
      .update({ messages: [...messages, { role: 'assistant', content: reponse }], updated_at: new Date().toISOString() })
      .eq('tel', tel)
    envoisEnArrierePlan.push(enregistrerEtape(tel, 'besoin', 'regles'))
    return
  }

  const contextes: string[] = []
  // Patiente qui suit déjà son cycle (Sophietall, 2026-11-07, ••35 : elle répondait au rappel
  // « tes règles sont prévues aujourd'hui », sa conversation avait été effacée au bout de 30 j,
  // et le bot l'a accueillie comme une inconnue puis lui a renvoyé le message d'ouverture du
  // suivi). On le dit au bot à CHAQUE message, pas seulement au premier.
  const estimationCycle = (await suitDejaSonCycle(tel)) ? await obtenirEstimationCycle(tel) : null
  if (estimationCycle) {
    const leDernieres = new Date(`${estimationCycle.dernierDebutRegles}T00:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'long' })
    contextes.push(
      `Elle suit DÉJÀ son cycle avec Amanii (dernières règles enregistrées : le ${leDernieres}). Elle te connaît : ce n'est jamais un premier contact, pas de message d'accueil (« Bienvenue chez Amanii… »), et n'envoie JAMAIS le message d'ouverture du suivi (« Je peux devenir ta confidente de cycle… ») ni le questionnaire d'accueil. Elle répond peut-être à un rappel automatique (« tes règles sont prévues aujourd'hui, elles ont commencé ? », « tes règles sont finies ? »). Parle-lui comme à quelqu'un que tu connais. Si elle donne une date de début de règles (« elles sont venues aujourd'hui »), appelle logger_cycle tout de suite avec cette date, sans lui demander la permission. Seulement si c'est un NOUVEAU début de règles, au moins 15 jours après le ${leDernieres} (sinon c'est la même période déjà enregistrée : confirme simplement, sans parler de mois bouclé — ••92, 2026-11-08, a reçu « ravie de t'avoir accompagnée ce mois-ci » après 5 jours) : un mois de suivi est bouclé ensemble, réponds alors avec ce message, mot pour mot ou presque (validé par Sophietall le 2026-11-07) : « C'est noté 💜 Ravie d'avoir pu t'accompagner ce mois-ci, je suis contente d'avoir pu t'aider ! On repart sur un nouveau mois de suivi de cycle ensemble, pour que je continue à t'accompagner ? » Si elle dit oui : si le statut d'abonnement dit que le suivi est gratuit pour elle, confirme simplement que tu continues (ne parle jamais de prix) ; sinon suis la règle de l'abonnement au suivi du cycle (1 mois 500 F ou 3 mois 1 200 F, payer_suivi_cycle). Si elle dit non, appelle gerer_rappels_cycle avec false et remercie-la sans insister. Si elle dit que ses règles sont finies, appelle terminer_regles.`,
    )
  }
  if (automatiques.length > 0) {
    contextes.push(
      `Juste avant ce message, Amanii lui a envoyé automatiquement : ${automatiques.map(t => `« ${t} »`).join(' puis ')}. Elle y répond : ce n'est pas un premier contact, pas de message d'accueil. Réponds simplement en tenant compte de ce message (par ex. si on vient de lui dire qu'une sage-femme va l'appeler et qu'elle dit « d'accord », confirme brièvement qu'elle va être appelée, sans relancer de questions).`,
    )
  }
  // Patiente déjà connue (demande saisie à la main ou conversation purgée après la durée de
  // conservation) qui écrit au bot pour la première fois : pas de message d'accueil.
  const premierEchange = !conversation.messages.some(m => m.role === 'assistant')
  // État réel des demandes de ce numéro, relu à CHAQUE message (Sophietall, 2026-10-13) :
  // les messages automatiques (« X va t'appeler », « Comment ça s'est passé ? ») et les
  // contextes ci-dessous ne sont pas gardés dans l'historique. Sans ça, une patiente qui
  // remerciait après sa consultation s'entendait répondre « la sage-femme va te rappeler » /
  // « on revient vers toi dès qu'une sage-femme est disponible ».
  const etatReel = await demandesConnuesPourTel(tel).catch(() => ({ ouverte: false, recente: false, derniere: null }))
  // Numéro de test de l'équipe (Sophietall, 2026-11-01) : ses anciennes demandes de test terminées
  // ou annulées la faisaient passer pour une patiente déjà connue → plus d'accueil. On ne garde
  // que les demandes encore ouvertes.
  const etat = NUMEROS_TEST_PAIEMENT.includes(tel) && !etatReel.ouverte
    ? { ouverte: false, recente: false, derniere: null }
    : etatReel
  const connue = premierEchange && automatiques.length === 0 && !reponseSatisfaction
    ? etat
    : { ouverte: false, recente: false }
  // Demande ouverte pour ce numéro mais pas créée par ce bot (saisie à la main par la
  // coordination) : vaut à CHAQUE message, pas seulement au premier (2026-10-13 : le bot
  // proposait les tarifs à une patiente déjà prise en charge par une sage-femme).
  const demandeOuverteHorsBot = etat.ouverte && !conversation.demande_id
  if (connue.ouverte || demandeOuverteHorsBot) {
    contextes.push(
      "Une consultation est déjà en cours pour elle chez Amanii (demande déjà transmise à l'équipe, une sage-femme va l'appeler ou est en train de s'en occuper). Ce n'est pas un premier contact : pas de message d'accueil, ne recrée pas de demande. Réponds simplement à ce qu'elle dit et rassure-la : la sage-femme va la rappeler." +
        (conversation.paiement_patiente_id
          ? ''
          : " Aucun paiement n'est attendu d'elle pour cette consultation : ne parle jamais de paiement, de Wave ni de confirmation de paiement."),
    )
  } else if (connue.recente) {
    contextes.push(
      "Elle a déjà eu une consultation avec une sage-femme d'Amanii récemment. Ce n'est pas un premier contact : pas de message d'accueil (« Bienvenue chez Amanii… ») ni de présentation. Réponds directement à ce qu'elle dit.",
    )
  }
  const derniere = etat.ouverte ? null : etat.derniere
  const leDerniere = derniere
    ? new Date(derniere.le).toLocaleDateString('fr-FR', { timeZone: 'Africa/Abidjan', day: 'numeric', month: 'long' })
    : ''
  if (derniere?.statut === 'realise') {
    contextes.push(
      `État réel : sa dernière consultation avec une sage-femme d'Amanii est TERMINÉE (le ${leDerniere}) et aucune autre demande n'est en cours. Personne ne doit la rappeler : ne dis jamais qu'une sage-femme va la rappeler, que sa demande est enregistrée ni qu'on revient vers elle. Si elle remercie ou dit « d'accord », réponds simplement et chaleureusement, sans relancer. Ne crée une nouvelle demande que si elle demande clairement à reparler à une sage-femme pour un nouveau souci.`,
    )
  } else if (derniere && Date.now() - new Date(derniere.le).getTime() < 3 * 24 * 60 * 60 * 1000) {
    contextes.push(
      `État réel : sa dernière demande (le ${leDerniere}) n'a pas abouti — la sage-femme n'a pas réussi à la joindre ou la demande a été annulée — et aucune demande n'est en cours. Si elle dit qu'elle veut être rappelée (ex. « elle peut m'appeler demain »), pas de message d'accueil ni de « tu veux parler de quoi » : remercie-la, confirme sa disponibilité (« Tu es disponible maintenant pour l'appel ? », ou note le moment qu'elle propose dans le motif), puis remets-la en relation en reprenant le motif déjà donné si tu le connais, sinon demande-le brièvement.`,
    )
  }
  if (reponseSatisfaction) {
    contextes.push(
      "Elle vient d'avoir une consultation avec une sage-femme d'Amanii et répond au message automatique « Comment ça s'est passé avec la sage-femme ? ». Ce n'est pas un premier contact : pas de message d'accueil. Ce n'est pas toi qui l'as conseillée, c'est la sage-femme. Réponds à SON retour sur la consultation, en phrases courtes : si c'est positif, dis que tu es contente que ça se soit bien passé avec la sage-femme, remercie-la pour son retour, PUIS invite-la à recommander Amanii à une sœur, une amie ou un proche en donnant le lien de la section « Lien de parrainage » (obligatoire quand le retour est positif) ; si c'est négatif ou mitigé, montre que tu entends et demande-lui ce qui n'a pas été (pas de lien dans ce cas). Ne demande JAMAIS si c'était après une consultation (tu le sais déjà) et ne demande pas « comment je peux t'aider » ni « tu veux parler de quoi ».",
    )
  }
  if (retour) {
    contextes.push(retour.consigne)
    if (retour.enArrierePlan) envoisEnArrierePlan.push(retour.enArrierePlan)
  }
  const messagesPourClaude: Anthropic.MessageParam[] = contextes.length
    ? [
        ...conversation.messages,
        { role: 'user', content: `[Contexte, invisible pour la patiente : ${contextes.join(' ')}]\n\n${body}` },
      ]
    : messages

  const resultat = await runClaudeTurn(
    messagesPourClaude,
    tel,
    conversation.demande_id,
    conversation.paiement_patiente_id,
    conversation.numero_confirmation_demandee,
  )
  const { createdDemandeId, createdPaiementId, numeroConfirmationDemandee } = resultat
  // Notification pour chaque nouvel avis post-consultation (Sophietall, 2026-11-02). Un avis
  // mitigé / négatif / grave a déjà sa propre alerte (signalerAvis) : pas de doublon.
  if ((reponseSatisfaction || resultat.nouvelAvis) && !resultat.avisAvecReproche) {
    envoisEnArrierePlan.push(notifierNouvelAvis(body))
  }
  // Garde-fou déterministe (Sophietall, 2026-10-13) : malgré la consigne « accueil au premier
  // message uniquement », Claude renvoyait parfois tout le texte « Bienvenue chez Amanii… » à
  // une patiente déjà en conversation (ex. un simple « Bonjour » après 36 messages) ou qui
  // répondait à un message automatique. Hors premier contact, on le retire de la réponse.
  const premierContact = premierEchange && contextes.length === 0
  // Jamais de lien de parrainage en réponse à un avis avec reproche (2026-10-17).
  const replyAvecParrainage = ajouterParrainageSiOublie(resultat.replyText, reponseSatisfaction && !resultat.avisAvecReproche)
  const consultationTerminee = derniere?.statut === 'realise' && !createdDemandeId
  const replyAvantPaiement = retirerPromesseTransmission(resultat.avisTransmis, corrigerTarifsSiDejaPriseEnCharge(
    corrigerRappelApresConsultation(
      premierContact ? replyAvecParrainage : retirerMessageAccueil(replyAvecParrainage),
      consultationTerminee,
    ),
    demandeOuverteHorsBot && !createdDemandeId && !createdPaiementId,
  ))
  // Garde-fou (2026-10-19) : demande saisie à la main par la coordination, sans paiement →
  // Claude, qui suit le parcours payant, inventait « dès que ton paiement est confirmé ».
  const replyText = sagesFemmesAuCoeur(retirerEtoiles(retirerMentionPaiement(
    replyAvantPaiement,
    demandeOuverteHorsBot && !createdDemandeId && !createdPaiementId && !conversation.paiement_patiente_id,
  )))
  const messagesApresTour = premierContact
    ? resultat.updatedMessages
    : resultat.updatedMessages.map((m, i, arr) =>
        i === arr.length - 1 && m.role === 'assistant' ? retirerAccueilDuMessage(m) : m,
      )
  // Le texte corrigé est aussi gardé dans l'historique, sinon le bot recopie l'ancienne version.
  if (replyText !== resultat.replyText && !premierContact) {
    const dernier = messagesApresTour[messagesApresTour.length - 1]
    if (dernier?.role === 'assistant') messagesApresTour[messagesApresTour.length - 1] = { role: 'assistant', content: replyText }
  }
  const updatedMessages = contextes.length
    ? messagesApresTour.map((m, i) => (i === conversation.messages.length ? { role: 'user' as const, content: body } : m))
    : messagesApresTour

  // Une demande vient d'être déclenchée par le bot → signale qu'un suivi humain est utile,
  // sans pour autant couper le bot (la patiente peut continuer à écrire). Un simple lien de
  // paiement envoyé ne compte plus (2026-09-24) : l'équipe est prévenue plus utilement quand
  // la patiente déclare avoir payé (« Paiement à vérifier », declarerPaiement). Une
  // conversation "terminee" qui reçoit un nouveau message est réactivée.
  const nouveauStatut: StatutConversation =
    createdDemandeId ? 'a_prendre_en_charge' : conversation.statut === 'terminee' ? 'bot' : conversation.statut

  // On sauvegarde l'état de la conversation avant de tenter l'envoi WhatsApp : si
  // l'envoi échoue (ex. restriction de compte Twilio), on ne perd pas pour autant le
  // travail de Claude ni la demande/le paiement éventuellement déjà créés.
  await supabaseAdmin
    .from('whatsapp_conversations')
    .update({
      messages: updatedMessages,
      last_wamid: messageSid,
      demande_id: createdDemandeId ?? conversation.demande_id,
      paiement_patiente_id: createdPaiementId ?? conversation.paiement_patiente_id,
      numero_confirmation_demandee: numeroConfirmationDemandee,
      statut: nouveauStatut,
      // Repart de zéro si le statut change : évite qu'une conversation qui redevient
      // "à prendre en charge" plus tard reste silencieuse (déjà notifiée la fois d'avant).
      notifie_a_prendre_en_charge_at: nouveauStatut === conversation.statut ? undefined : null,
      updated_at: new Date().toISOString(),
    })
    .eq('tel', tel)

  await sendWhatsappMessage(from, await corrigerPhraseSageFemmeInterdite(replyText, tel))

  // Tunnel de conversion (migration 088) : séance proposée, puis besoin et freins classés
  // une fois la réponse partie, pour ne pas faire attendre la patiente.
  if (annonceUnePrestation(replyText)) envoisEnArrierePlan.push(enregistrerEtape(tel, 'proposition'))
  envoisEnArrierePlan.push(classerEtEnregistrerParcours(tel, updatedMessages))
  // Centres d'orientation puis accord pour le suivi : seulement maintenant qu'elle a répondu
  // à « Comment ça s'est passé ? », juste après la réponse du bot (Sophietall, 2026-11-02).
  if (rapportSatisfaction) {
    envoisEnArrierePlan.push(envoyerSuiteAvis(rapportSatisfaction, from).catch(err =>
      console.error('[whatsapp/webhook] échec envoi orientation / accord suivi', err)))
  }
}

// Garde-fou (Sophietall, 2026-10-17) : le bot répondait « je transmets ton retour à l'équipe »
// alors que rien n'était transmis. Hors appel réussi de signaler_avis à ce tour, on retire
// toute phrase qui promet de faire remonter un retour, un avis ou des remerciements (y compris
// « à la sage-femme » : elle n'est jamais informée des avis). « Ta demande est transmise » (mise
// en relation) n'est pas concerné.
const PROMESSE_TRANSMISSION_RE =
  /[^.!?\n]*(?:\b(?:transmet\w*|transmis\w*|transmettr\w*|remont\w*|fais part|faire part|préviens|prévenir)\b[^.!?\n]{0,50}\b(?:retour|avis|remerciements?|ressenti|remarques?|message|bémol)\b|\b(?:retour|avis|remerciements?|ressenti|remarques?|bémol)\b[^.!?\n]{0,50}\b(?:transmis\w*|transmet\w*|remont\w*)\b)[^.!?\n]*[.!?]?[ \t]*/gi

export function retirerPromesseTransmission(avisTransmis: boolean, texte: string): string {
  if (avisTransmis || !PROMESSE_TRANSMISSION_RE.test(texte)) return texte
  PROMESSE_TRANSMISSION_RE.lastIndex = 0
  console.warn('[whatsapp/webhook] promesse de transmission retirée (aucun avis signalé)', { texte })
  const sans = texte.replace(PROMESSE_TRANSMISSION_RE, '').replace(/\n{3,}/g, '\n\n').trim()
  return sans || 'Merci pour ton retour 💜'
}

// « Suit déjà son cycle » (Sophietall, 2026-11-08, ••58 : « pourquoi le bot ne pose pas toutes
// les questions ? ») : une date enregistrée pendant l'inscription (trop tôt, ou inventée) la
// faisait passer pour une patiente déjà suivie, et le bot sautait tout le questionnaire. On ne
// la considère suivie que si le questionnaire a été rempli (profil avec âge ou régularité) ou si
// son suivi date d'avant aujourd'hui.
async function suitDejaSonCycle(tel: string): Promise<boolean> {
  const [{ data: profil }, { data: ancien }] = await Promise.all([
    supabaseAdmin.from('cycles_profil').select('age, regularite').eq('tel', tel).maybeSingle(),
    supabaseAdmin.from('cycles_journal').select('id').eq('tel', tel)
      .lt('created_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()).limit(1),
  ])
  const p = profil as { age: number | null; regularite: string | null } | null
  return !!(p && (p.age != null || p.regularite != null)) || (ancien?.length ?? 0) > 0
}

const COEUR_CLOTURE = '💜'

const CAMPAGNE_CYCLE_RE = /^je veux (suivre|calculer) mon cycle\b/i
export const MESSAGE_OUVERTURE_CYCLE = `Je peux devenir ta confidente de cycle 💜

Je note tes dates de règles, j'apprends ton rythme avec le temps, et je te préviens avant tes prochaines menstrues et ta période de fertilité — comme ça t'es jamais surprise.

Ça m'aide aussi à voir plus vite si un truc change chez toi.

Et quand tu veux aller plus loin, une de nos sages-femmes peut t'appeler pour faire le point avec toi et répondre à toutes tes questions. 👩🏾‍⚕️

On commence ?`
const MESSAGE_REPRISE_CYCLE = "Coucou 💜 Contente de te retrouver ! Ton suivi de cycle continue avec moi. 📅 Dis-moi, c'est quand le début de tes dernières règles ?"

const MENTION_PAIEMENT_RE = /paiement|pay[ée]e?s?\b|payer|\bwave\b/i

export function retirerMentionPaiement(texte: string, aucunPaiementAttendu: boolean): string {
  if (!aucunPaiementAttendu || !MENTION_PAIEMENT_RE.test(texte)) return texte
  console.warn('[whatsapp/webhook] mention de paiement retirée : aucun paiement attendu', { texte })
  return "D'accord 💜 La sage-femme va te rappeler, reste dispo."
}

// Formules de politesse de fin d'échange : « pas de soucis », « merci pour votre fidélité »,
// « bonne journée à vous aussi »… — chaque mot doit appartenir à cette liste, donc « ok
// merci mais j'ai encore mal » n'en est PAS une (« mais », « mal » n'y sont pas).
const MOTS_POLITESSE = new Set([
  'ok', 'okay', 'okk', 'okkk', 'merci', 'mercii', 'beaucoup', 'bien', 'encore', 'infiniment', "d'accord", 'daccord', 'dacord', 'dac', 'dacc',
  'pas', 'de', 'du', 'souci', 'soucis', 'rien', 'problème', 'probleme', 'bonne', 'bon', 'journée', 'journee', 'soirée', 'soiree',
  'nuit', 'continuation', 'week-end', 'weekend', 'à', 'a', 'bientôt', 'bientot', 'toi', 'vous', 'aussi', 'pour', 'votre', 'ta',
  'ton', 'tout', 'fidélité', 'fidelite', 'aide', 'amen', 'que', 'dieu', 'te', 'vous', 'bénisse', 'benisse', 'super', 'cool',
  'parfait', 'très', 'tres', 'top', 'ça', 'ca', 'marche', 'la', 'sage', 'ma', 'chérie', 'cherie', 'ouf', 'hum', 'hmm', 'je',
  'suis', 'contente', 'content', 'gentille', 'gentil', 'et', 'avec', 'plaisir', 'bien', 'reçu', 'recu', 'noté', 'note', 'amanii',
])

export function estFormulePolitesse(texte: string): boolean {
  if (texte.includes('?')) return false
  if (estAccuseReception(texte)) return true
  const mots = texte
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/[!.,;:\p{Extended_Pictographic}‍️]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
  return mots.length > 0 && mots.length <= 10 && mots.every(m => MOTS_POLITESSE.has(m))
}

// « ok », « d'accord », « merci beaucoup », « 👍 », « ok merci 🙏 »… sans rien d'autre.
const ACCUSE_RECEPTION_RE =
  /^(ok+|okay|d'?accord|dac+|merci( beaucoup| bien| encore)?|ça marche|ca marche|super|cool|bien reçu|bien recu|parfait|très bien|tres bien|amen|ouf|hum+|[\s\p{Extended_Pictographic}‍️]+)$/iu

export function estAccuseReception(texte: string): boolean {
  const t = texte
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/[!.,;:?\p{Extended_Pictographic}‍️]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (t === '') return true // emoji seul
  // « ok merci », « d'accord merci beaucoup » : chaque morceau doit être un accusé.
  return t.split(/ (?=merci|ok|d'?accord)/).every(p => ACCUSE_RECEPTION_RE.test(p.trim()))
}

function texteMessage(m: Anthropic.MessageParam | undefined): string {
  if (!m) return ''
  if (typeof m.content === 'string') return m.content
  return m.content.map(b => (b.type === 'text' ? b.text : '')).join(' ')
}

// Échange déjà clos (2026-10-19, « trop de messages pour dire la même chose ») : le bot a
// déjà répondu une fois, sans question, à une formule de politesse — et tout ce que la
// patiente a envoyé depuis n'est que politesse. Les messages restés sans réponse sont en
// fin d'historique (enregistrés sans réponse du bot), d'où la remontée jusqu'au dernier
// message du bot.
export function echangeDejaClos(historique: Anthropic.MessageParam[]): boolean {
  let i = historique.length - 1
  while (i >= 0 && historique[i].role === 'user') {
    if (!estFormulePolitesse(texteMessage(historique[i]))) return false
    i--
  }
  if (i < 1) return false
  const bot = historique[i]
  const avant = historique[i - 1]
  if (bot.role !== 'assistant' || texteMessage(bot).includes('?')) return false
  // Le bot vient lui-même de clore (« D'accord 💜 Je reste là si besoin. ») : un « Ok » de plus
  // ne demande pas de nouvelle réponse (2026-10-23, 8 « Je reste là si besoin » d'affilée).
  if (texteMessage(bot).trim().length <= 120) return true
  return avant.role === 'user' && estFormulePolitesse(texteMessage(avant))
}

// Garde-fou de code (Sophietall, 2026-08-28) : malgré une consigne explicite dans le system
// prompt ("RÈGLE ABSOLUE", voir systemPrompt.ts), Claude a continué à produire par moments
// "Une sage-femme va t'appeler très bientôt" avant toute confirmation — une instruction en
// langage naturel n'est jamais suivie à 100%, même très insistante. On filtre donc aussi
// côté code, de façon déterministe : si la phrase interdite apparaît sans prénom (article
// "une"/"la" générique, jamais un vrai nom confirmé), on remplace le message entier par le
// texte correct et validé.
// "va" doit suivre "sage-femme" immédiatement (rien qu'un espace entre les deux) — s'il y a
// un prénom entre les deux ("la sage-femme Sarah va..."), ce n'est PAS la phrase interdite,
// c'est le cas légitime d'une SF déjà confirmée par son nom.
const PHRASE_SF_INTERDITE_RE = /\b(une|la)\s+sage[-\s]femme\s+va\b[^.!?]{0,25}\b(t'appeler|t'appelle|te contacter|te contactera|te rappeler|te rappellera|te joindre|te joindra)/i

// En parcours payant (2026-09-24), le texte de remplacement ne doit ni dire "gratuitement",
// ni laisser croire que la mise en relation est lancée avant la vérification du paiement.
// Texte d'accueil imposé par le prompt (systemPrompt.ts, section « Accueil »), en deux
// paragraphes (trois depuis le 2026-11-01) ; tolère les variations d'espaces / sauts de ligne et l'emoji.
const MESSAGE_ACCUEIL_RE =
  /Bienvenue chez Amanii[^\n]*?toujours là pour toi\.?\s*(Ici, tu peux parler[^\n]*\s*)?(Je t'aide à comprendre[^\n]*\s*)?(Avec moi, tu comprends ce qui se passe[^\n]*\s*)?(Une de nos sages-femmes Amanii peut t'appeler[^\n]*\s*)?/i

// Garde-fou (Sophietall, 2026-11-08, ••84) : même avec les nouvelles consignes, le bot
// recopiait sa façon de parler d'avant dans une conversation déjà commencée (« Une
// sage-femme… C'est 1 000 F par Wave. Tu veux qu'elle t'appelle ? »). Imposé ici :
// 1. « une sage-femme » → « une de nos sages-femmes » (sauf quand on parle d'un centre,
//    d'une clinique ou d'un hôpital : ce n'est alors pas une sage-femme Amanii) ;
// 2. la proposition « Tu veux qu'elle t'appelle ? » ne porte jamais le prix : il vient
//    seulement après, si elle est intéressée (prix une seule fois).
const UNE_SAGE_FEMME_RE = /\b([Uu])ne sage-femme\b(?! (?:de notre équipe|d['’]Amanii|précise))(?![^.?!\n]{0,50}\b(?:centre|clinique|hôpital|hopital|maternité|PMI|SSSU|SAJ|pharmacie))/g
const PHRASE_PRIX_RE = /[^.!?\n]*\b\d[\d\s\u202f]*\s?F\b(?:CFA)?[^.!?\n]*[.!?…]*[ \t]*/g

export function sagesFemmesAuCoeur(texte: string): string {
  let t = texte.replace(UNE_SAGE_FEMME_RE, (_m, u: string) => `${u}ne de nos sages-femmes`)
  if (PROPOSITION_SF_RE.test(t)) {
    t = t.replace(PHRASE_PRIX_RE, (phrase) => (PROPOSITION_SF_RE.test(phrase) ? phrase : ''))
    t = t.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  }
  return t
}

export function retirerMessageAccueil(texte: string): string {
  if (!MESSAGE_ACCUEIL_RE.test(texte)) return texte
  const sans = texte.replace(MESSAGE_ACCUEIL_RE, '').trim()
  console.warn('[whatsapp/webhook] message d\'accueil retiré hors premier contact')
  return sans || 'Coucou 🙂 Dis-moi, qu\'est-ce que je peux faire pour toi ?'
}

function retirerAccueilDuMessage(m: Anthropic.MessageParam): Anthropic.MessageParam {
  if (typeof m.content === 'string') return { ...m, content: retirerMessageAccueil(m.content) }
  return {
    ...m,
    content: m.content.map(b => (b.type === 'text' ? { ...b, text: retirerMessageAccueil(b.text) } : b)),
  }
}

// Garde-fou (Sophietall, 2026-10-13, 3 conversations incohérentes le même jour) : consultation
// terminée, aucune demande créée à ce tour, et pourtant Claude répondait « la sage-femme va
// te rappeler » / « on revient vers toi très vite » à une patiente qui remerciait. On
// remplace alors toute la réponse par une clôture simple.
const PROMESSE_RAPPEL_RE =
  /va (te |t.)(rappeler|recontacter|appeler)|revien(s|t|dra|drons) vers toi|on te recontacte|demande est (bien )?enregistr|v[ée]rifi\w* (encore )?la disponibilit|d[eè]s qu.une sage-femme est (disponible|confirm)/i

// Tarifs proposés alors qu'une sage-femme s'occupe déjà de la patiente (demande saisie à la
// main par la coordination) : on remplace par un message rassurant.
// Parrainage après un retour de satisfaction (Sophietall, 2026-10-14) : Claude oubliait parfois
// d'inviter à recommander Amanii avec le lien. Si la réponse ne pose pas de question (retour
// négatif → on demande ce qui n'a pas été) et ne contient pas déjà le lien, on l'ajoute.
function ajouterParrainageSiOublie(texte: string, reponseSatisfaction: boolean): string {
  if (!reponseSatisfaction || texte.includes('wa.me/') || texte.includes('?')) return texte
  return `${texte.trimEnd()}\n\nSi tu connais une sœur, une amie ou un proche qui a besoin de parler à une sage-femme, partage-lui Amanii 💜 ${getAmaniiReferralLink()}`
}

const OFFRE_TARIFS_RE = /\d[\s\u00a0\u202f]?\d{3}\s*F(CFA)?\b/i

export function corrigerTarifsSiDejaPriseEnCharge(texte: string, dejaPriseEnCharge: boolean): string {
  if (!dejaPriseEnCharge || !OFFRE_TARIFS_RE.test(texte)) return texte
  console.warn('[whatsapp/webhook] tarifs retirés : demande déjà en cours', { texte })
  return "Une sage-femme d'Amanii s'occupe déjà de toi 💜 Elle va t'appeler, reste disponible."
}

export function corrigerRappelApresConsultation(texte: string, consultationTerminee: boolean): string {
  if (!consultationTerminee || !PROMESSE_RAPPEL_RE.test(texte)) return texte
  console.warn('[whatsapp/webhook] promesse de rappel retirée après consultation terminée', { texte })
  return 'Avec plaisir 💜 Je reste là si tu as besoin de quoi que ce soit.'
}

export async function corrigerPhraseSageFemmeInterdite(replyText: string, tel: string): Promise<string> {
  if (!PHRASE_SF_INTERDITE_RE.test(replyText)) return replyText
  console.error('[whatsapp/webhook] phrase interdite détectée et corrigée', { replyText })
  if (!(await paiementActif(tel))) {
    return 'D\'accord 💜 Je vérifie la disponibilité des sages-femmes et je te reviens très rapidement, gratuitement.'
  }
  // Le texte de remplacement suit l'état réel (Sophietall, 2026-11-01, ••84 : après une alerte
  // urgence, la patiente a reçu « l'équipe vérifie ton paiement » sans avoir rien payé).
  const { data: conversation } = await supabaseAdmin
    .from('whatsapp_conversations')
    .select('paiement_patiente_id, demande_id')
    .eq('tel', tel)
    .maybeSingle()
  if (conversation?.paiement_patiente_id) {
    const { data: paiement } = await supabaseAdmin
      .from('paiements_patientes')
      .select('statut')
      .eq('id', conversation.paiement_patiente_id)
      .maybeSingle()
    if (paiement?.statut === 'a_verifier' || paiement?.statut === 'paye') {
      return "C'est noté 💜 L'équipe vérifie ton paiement, et dès que c'est bon on te met en relation avec une sage-femme."
    }
  }
  if (conversation?.demande_id) return "L'équipe Amanii est déjà prévenue de ta situation 💜 Je reste là si tu as besoin."
  return "D'accord 💜 Je reste là si tu as d'autres questions."
}

// Capte la réponse à la question "As-tu pu échanger avec la sage-femme ?" (relance à 30
// min, voir api/cron/check-delais.ts) — jamais interprétée par Claude : c'est une question
// fermée, une réponse mal interprétée ici pourrait faire louper une patiente jamais
// recontactée par sa sage-femme. Détection volontairement simple (mot "non" isolé).
async function traiterReponseSfContactee(
  conversation: ConversationRow,
  body: string,
  messageSid: string,
): Promise<void> {
  const tel = conversation.tel
  const reponseNegative = /\bnon\b/i.test(body)
  const reponseAuto = reponseNegative
    ? 'Merci de nous le dire 💜 Une coordinatrice s\'en occupe tout de suite.'
    : 'Parfait, merci 💜'
  const updatedMessages = [
    ...conversation.messages,
    { role: 'user' as const, content: body },
    { role: 'assistant' as const, content: reponseAuto },
  ]

  await supabaseAdmin
    .from('whatsapp_conversations')
    .update({
      messages: updatedMessages,
      last_wamid: messageSid,
      verification_en_attente: null,
      statut: reponseNegative ? 'a_prendre_en_charge' : conversation.statut,
      notifie_a_prendre_en_charge_at: reponseNegative ? null : undefined,
      updated_at: new Date().toISOString(),
    })
    .eq('tel', tel)

  await sendWhatsappMessage(tel, reponseAuto)

  // On vient de lui promettre une coordinatrice « tout de suite » : alerte immédiate,
  // plutôt que d'attendre le rappel des 15 minutes du cron (2026-10-22).
  if (reponseNegative) {
    const title = "⚠️ La sage-femme ne l'a pas appelée"
    const body = 'La patiente dit ne pas avoir été appelée. Relance la sage-femme ou attribue la demande à une autre.'
    const conversation = `whatsapp?tel=${encodeURIComponent(tel)}`
    await Promise.all([
      sendPushToRoles(['coordinatrice'], { title, body, url: `/coordination/${conversation}` }),
      sendPushToRoles(['admin'], { title, body, url: `/admin/${conversation}` }),
    ])
  }
}

// Réponse pendant la fenêtre de 15 min posée par signaler_patiente_ne_repond_pas
// (migration 061) — voir notify-patiente-injoignable.ts pour le message envoyé. Renvoie
// `true` si géré ici (fenêtre encore valide : on notifie la SF et on répond à la
// patiente), `false` si la fenêtre a expiré ou que la demande n'est plus dans cet état —
// dans ce cas processIncoming laisse le message continuer vers Claude normalement, sans
// qu'aucun effet de bord n'ait eu lieu ici.
async function traiterReponsePatienteRelanceSf(
  conversation: ConversationRow,
  body: string,
  messageSid: string,
): Promise<boolean> {
  const tel = conversation.tel

  if (!conversation.demande_id) return false

  const { data: demande } = await supabaseAdmin
    .from('demandes')
    .select('id, statut, sf_assignee_id, attente_reponse_patiente_jusqua, message_patiente')
    .eq('id', conversation.demande_id)
    .maybeSingle()

  const fenetreValide =
    demande &&
    demande.statut === 'accepte' &&
    demande.sf_assignee_id &&
    demande.attente_reponse_patiente_jusqua &&
    new Date(demande.attente_reponse_patiente_jusqua as string).getTime() > Date.now()

  if (!fenetreValide) return false

  const sfId = demande.sf_assignee_id as string

  await supabaseAdmin
    .from('demandes')
    .update({ attente_reponse_patiente_jusqua: null, updated_at: new Date().toISOString() })
    .eq('id', demande.id)

  // Nouvelle ligne de dispatch (audit trail, comme chaque attribution) — auto-acceptée
  // puisque la SF a déjà appelé une fois et vient de confirmer vouloir rappeler : pas de
  // sens à lui refaire subir un délai d'acceptation de 15 min pour la même patiente.
  await supabaseAdmin.from('teleconseils').insert({
    demande_id: demande.id,
    sf_id: sfId,
    statut: 'accepte',
    heure_dispatch: new Date().toISOString(),
    heure_action: new Date().toISOString(),
    message_patiente: demande.message_patiente,
  })

  await supabaseAdmin
    .from('whatsapp_conversations')
    .update({
      messages: [
        ...conversation.messages,
        { role: 'user' as const, content: body },
        { role: 'assistant' as const, content: 'Parfait, merci 💜 La sage-femme va te rappeler tout de suite.' },
      ],
      last_wamid: messageSid,
      verification_en_attente: null,
      updated_at: new Date().toISOString(),
    })
    .eq('tel', tel)

  await sendPushToUser(sfId, {
    title: 'La patiente est disponible',
    body: 'Elle vient de répondre 💜 Tu peux la rappeler maintenant.',
    url: '/sf/teleconseils',
  })

  await sendWhatsappMessage(tel, 'Parfait, merci 💜 La sage-femme va te rappeler tout de suite.')

  return true
}

const CONVERSATION_COLUMNS =
  'tel, messages, demande_id, paiement_patiente_id, last_wamid, statut, verification_en_attente, verification_rapport_id, numero_confirmation_demandee, source, updated_at'

const envoisEnArrierePlan: Promise<unknown>[] = []

// Notification à l'admin pour pouvoir lire les conversations du bot (Sophietall, 2026-10-22) :
// une personne qui écrit pour la première fois, ou qui revient après plusieurs jours sans
// échange. Pas à chaque message, sinon le téléphone sonnerait sans arrêt.
const JOURS_RETOUR = 3

async function alerterConversation(conversation: ConversationRow, body: string | undefined): Promise<void> {
  const derniere = conversation.updated_at ? Date.parse(conversation.updated_at) : NaN
  const retour = !conversation.nouvelle && Date.now() - derniere > JOURS_RETOUR * 86_400_000
  if (!conversation.nouvelle && !retour) return

  const tel = conversation.tel
  const telMasque = tel.length < 6 ? '••••••' : tel.slice(0, -2).replace(/\d/g, '•') + tel.slice(-2)
  const texte = (body ?? '').replace(/\s+/g, ' ').trim() || '📎 Photo ou audio'
  const apercu = texte.length > 90 ? `${texte.slice(0, 90)}…` : texte
  await sendPushToRoles(['admin'], {
    title: conversation.nouvelle ? '💬 Nouvelle conversation' : '💬 Elle revient écrire',
    body: `${telMasque} : « ${apercu} »`,
    url: `/admin/whatsapp?tel=${encodeURIComponent(tel)}`,
  })
}

// Messages envoyés par Amanii à cette patiente dans les dernières 24 h qui ne figurent pas
// dans l'historique du bot (messages automatiques, voir processIncoming). Comparaison sur le
// début du texte : la réponse envoyée peut différer légèrement de celle enregistrée.
async function messagesAmaniiHorsHistorique(to: string, historique: Anthropic.MessageParam[]): Promise<string[]> {
  const debut = (t: string) => t.replace(/\s+/g, ' ').trim().slice(0, 40)
  const connus = new Set(
    historique
      .filter(m => m.role === 'assistant')
      .flatMap(m => (typeof m.content === 'string' ? [m.content] : m.content.flatMap(b => (b.type === 'text' ? [b.text] : []))))
      .map(debut),
  )
  const envoyes = await listerMessagesEnvoyesA(to, new Date(Date.now() - 24 * 60 * 60 * 1000))
  return envoyes
    .filter(m => !connus.has(debut(m.texte)))
    .slice(-3)
    .map(m => m.texte)
}

async function estNumeroSageFemme(tel: string): Promise<boolean> {
  const fin = tel.replace(/\D/g, '').slice(-8)
  if (fin.length < 8) return false
  const { data, error } = await supabaseAdmin
    .from('users')
    .select('contact')
    .eq('role', 'sage_femme')
    .eq('actif', true)
  if (error) {
    console.error('[whatsapp/webhook] échec recherche sage-femme par numéro', error)
    return false
  }
  return (data ?? []).some(u => String(u.contact ?? '').replace(/\D/g, '').slice(-8) === fin)
}

export async function loadOrCreateConversation(tel: string): Promise<ConversationRow> {
  const { data } = await supabaseAdmin
    .from('whatsapp_conversations')
    .select(CONVERSATION_COLUMNS)
    .eq('tel', tel)
    .maybeSingle()

  if (data) return data as ConversationRow

  const { data: created, error } = await supabaseAdmin
    .from('whatsapp_conversations')
    .insert({ tel })
    .select(CONVERSATION_COLUMNS)
    .single()

  if (error || !created) throw new Error(error?.message ?? 'création de la conversation échouée')
  return { ...(created as ConversationRow), nouvelle: true }
}

const FALLBACK_REPLY = 'Merci 💜 Une sage-femme reviendra vers toi très bientôt.'
// 4 (et non 2) car chercher_centres_sante peut être appelé plusieurs fois dans le même
// tour (ex. la patiente cite deux villes), et chercher_disponibilite_sage_femme précède
// systématiquement la mise en relation quand une sage-femme précise est demandée.
const MAX_TOOL_ITERATIONS = 4

// Statuts qui marquent une demande comme terminée — une nouvelle demande ne doit être
// bloquée que si la précédente est encore en cours, sinon un même numéro ne pourrait
// plus jamais refaire de consultation après sa toute première (bug corrigé le 2026-08-17).
const STATUTS_DEMANDE_TERMINES = ['realise', 'non_realise', 'annule', 'timeout_sf']

async function demandeEstOuverte(demandeId: string): Promise<boolean> {
  const { data } = await supabaseAdmin.from('demandes').select('statut').eq('id', demandeId).maybeSingle()
  if (!data) return false
  return !STATUTS_DEMANDE_TERMINES.includes(data.statut as string)
}

// Demandes déjà connues pour ce numéro, y compris celles saisies à la main par la coordination
// (Sophietall, 2026-10-12). Tant que le numéro public Amanii est géré à la main, une patiente
// prise en charge manuellement reçoit quand même les messages automatiques (« X va t'appeler »,
// « Comment ça s'est passé ? ») depuis le numéro du bot : si elle y répond, le bot la prenait
// pour une inconnue (« Bienvenue chez Amanii ») et recréait une demande en doublon. Le numéro
// WhatsApp capté par le bot est souvent tronqué (8 chiffres au lieu de 10, voir
// numeroTelSuspect) : on compare donc sur les 8 derniers chiffres.
async function demandesConnuesPourTel(
  tel: string,
): Promise<{ ouverte: boolean; recente: boolean; derniere: { statut: string; le: string } | null }> {
  const fin = tel.replace(/\D/g, '').slice(-8)
  if (fin.length < 8) return { ouverte: false, recente: false, derniere: null }
  const { data } = await supabaseAdmin
    .from('demandes')
    .select('statut, created_at, updated_at')
    .ilike('tel', `%${fin}`)
    .gte('created_at', new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString())
    .order('created_at', { ascending: false })
  const lignes = data ?? []
  // La plus récente seulement : une consultation réalisée il y a un mois ne dit rien d'une
  // demande annulée hier (patiente injoignable qui veut être rappelée). « Récente » = dernière
  // mise à jour, pas date de création (2026-10-17) : un doublon saisi une minute après la vraie
  // demande puis annulé passait devant la consultation réalisée ensuite, et le bot répondait au
  // « merci » d'après consultation en redemandant le motif pour « remettre en relation ».
  const plusRecente = [...lignes].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))[0]
  return {
    ouverte: lignes.some(d => !STATUTS_DEMANDE_TERMINES.includes(d.statut as string)),
    recente: lignes.length > 0,
    derniere: plusRecente ? { statut: plusRecente.statut as string, le: plusRecente.updated_at as string } : null,
  }
}

// Demande en cours : le bot ne doit ni promettre un appel « tout de suite » que personne n'a
// encore accepté, ni redire « la sage-femme va t'appeler » une fois l'appel passé (relecture
// du 2026-10-22). Les demandes terminées sont déjà décrites par processIncoming (contextes).
function decrireDerniereDemande(derniere: { statut: string; le: string } | null): string | null {
  if (!derniere) return null
  const le = derniere.le.slice(0, 10)
  if (derniere.statut === 'a_faire' || derniere.statut === 'en_attente_sf') {
    return `Sa demande de sage-femme (${le}) est enregistrée mais aucune sage-femme ne l'a encore acceptée. Ne donne ni nom, ni heure, ni « tout de suite » / « très bientôt » : dis seulement que l'équipe lui trouve une sage-femme et qu'elle sera rappelée.`
  }
  if (derniere.statut === 'accepte' || derniere.statut === 'en_cours') {
    return `Une sage-femme a accepté sa demande (${le}). L'appel a peut-être déjà eu lieu : si elle dit avoir été appelée ou parle de l'échange, crois-la et ne redis jamais que la sage-femme va l'appeler.`
  }
  return null
}

// Numéro suspect (Sophietall, 2026-09-17, avant le lancement) : le numéro WhatsApp capté
// automatiquement peut être tronqué (compte enregistré avant une réforme de numérotation
// jamais reflétée côté WhatsApp — même détection que le badge ⚠️ côté coordination, voir
// src/lib/phone.ts::numeroTelSuspect). Dans ce cas on ne crée pas la demande tout de suite :
// on redemande le numéro une fois. Si `tel_confirme` est fourni (la patiente vient de le
// redonner), on l'utilise à la place du numéro WhatsApp. On ne redemande jamais deux fois
// (numeroDejaDemande) — mieux vaut créer la demande avec un numéro encore suspect (⚠️ reste
// visible pour la coordinatrice) que de bloquer indéfiniment, y compris parce que ce parcours
// ne concerne jamais signaler_urgence, qui doit toujours rester immédiat.
function resoudreTelPourDemande(
  telWhatsapp: string,
  telConfirmeInput: string | undefined,
  numeroDejaDemande: boolean,
): { tel: string; besoinConfirmation: boolean } {
  const telCandidat = telConfirmeInput ? normaliserTelSaisiParPatiente(telConfirmeInput) : telWhatsapp
  return { tel: telCandidat, besoinConfirmation: numeroTelSuspect(telCandidat) && !numeroDejaDemande }
}

// Historique abîmé (2026-10-21, panne de crédit Anthropic) : un appel d'outil enregistré sans
// son résultat fait refuser toute la conversation par l'API (« tool_use ids were found without
// tool_result blocks »), et la patiente reste sans réponse à chaque reprise. On retire les
// appels d'outil orphelins (et les résultats sans appel) avant d'envoyer l'historique.
// Le prix doit avoir été dit dans un des 6 derniers messages du bot qui précèdent le
// dernier message de la patiente : jamais de lien de paiement « surprise ».
// Garde-fou des dates de règles et du questionnaire (••58, 2026-11-08) : voir _lib/gardeFouCycle.ts.
export { dateDonneeParPatiente }

export function prixAnnonceAvantLien(messages: Anthropic.MessageParam[]): boolean {
  const texteDe = (m: Anthropic.MessageParam): string =>
    typeof m.content === 'string'
      ? m.content
      : m.content.map(b => (b.type === 'text' ? b.text : '')).join(' ')
  const estMessagePatiente = (m: Anthropic.MessageParam) =>
    m.role === 'user' && (typeof m.content === 'string' || m.content.some(b => b.type === 'text'))
  let i = messages.length - 1
  while (i >= 0 && !estMessagePatiente(messages[i])) i--
  const avant = messages.slice(0, Math.max(i, 0)).filter(m => m.role === 'assistant' && texteDe(m).trim() !== '').slice(-6)
  return avant.some(m => /\b\d[\d\s\u202f.]*\s?F\b/.test(texteDe(m)))
}

export function reparerHistorique(messages: Anthropic.MessageParam[]): Anthropic.MessageParam[] {
  // Conversation ouverte par un message automatique d'Amanii (rappel du cycle, suivi) : l'API
  // attend un premier message « user ». On garde le message automatique en contexte.
  if (messages[0]?.role === 'assistant') {
    messages = [{ role: 'user', content: '[Début de la conversation : Amanii a écrit en premier, message automatique ci-dessous]' }, ...messages]
  }
  const blocs = (m: Anthropic.MessageParam | undefined) => (m && Array.isArray(m.content) ? m.content : [])
  const idsResultats = (m: Anthropic.MessageParam | undefined) =>
    new Set(blocs(m).flatMap((b) => (b.type === 'tool_result' ? [b.tool_use_id] : [])))
  const idsAppels = (m: Anthropic.MessageParam | undefined) =>
    new Set(blocs(m).flatMap((b) => (b.type === 'tool_use' ? [b.id] : [])))
  return messages
    .map((m, i) => {
      if (!Array.isArray(m.content)) return m
      if (m.role === 'assistant') {
        const suivants = idsResultats(messages[i + 1])
        return { ...m, content: m.content.filter((b) => b.type !== 'tool_use' || suivants.has(b.id)) }
      }
      const precedents = idsAppels(messages[i - 1])
      return { ...m, content: m.content.filter((b) => b.type !== 'tool_result' || precedents.has(b.tool_use_id)) }
    })
    .filter((m) => !Array.isArray(m.content) || m.content.length > 0)
}

export async function runClaudeTurn(
  messages: Anthropic.MessageParam[],
  tel: string,
  existingDemandeId: string | null,
  existingPaiementId: string | null,
  existingNumeroConfirmationDemandee = false,
): Promise<{
  replyText: string
  updatedMessages: Anthropic.MessageParam[]
  createdDemandeId: string | null
  createdPaiementId: string | null
  numeroConfirmationDemandee: boolean
  avisTransmis: boolean
  avisAvecReproche: boolean
  nouvelAvis: boolean
}> {
  let createdDemandeId: string | null = null
  let createdPaiementId: string | null = null
  let numeroConfirmationDemandee = existingNumeroConfirmationDemandee
  let avisTransmis = false
  let avisAvecReproche = false
  let nouvelAvis = false
  let workingMessages = reparerHistorique(messages)

  const existingDemandeOuverte = existingDemandeId ? await demandeEstOuverte(existingDemandeId) : false
  // Demande déjà en cours pour ce numéro, même saisie à la main (voir demandesConnuesPourTel) :
  // bloque la création d'un doublon. Ne bloque jamais signaler_urgence, qui reste immédiat.
  const demandesConnues = await demandesConnuesPourTel(tel)
  const demandeOuverteAilleurs = existingDemandeOuverte || demandesConnues.ouverte
  const contexteDemande = decrireDerniereDemande(demandesConnues.derniere)
  const payant = await paiementActif(tel)
  const estIvoirien = !tel.startsWith('+')
  const contexteCycle = await contexteAbonnementPourClaude(tel)
  const mentionCarteJeune = messages.some(m => m.role === 'user' && CARTE_JEUNE_RE.test(texteMessage(m)))
  const carteJeune = payant && (await tarifCarteJeune(tel, mentionCarteJeune))
  // Accompagnement « bébé qui tarde » seulement si son premier message parle vraiment de bébé.
  // Plus déclenché par la seule source pub (Sophietall, 2026-11-01) : les nouvelles campagnes
  // arrivent aussi avec « pourrais-je avoir plus d'infos » sans rapport avec un bébé ; le bot
  // répond alors normalement. La source pub-fb reste enregistrée pour les statistiques.
  const venueDeLaPub = DESIR_ENFANT_RE.test(texteMessage(messages.find(m => m.role === 'user')))

  for (let iteration = 0; iteration < MAX_TOOL_ITERATIONS; iteration++) {
    const response = await anthropic.messages.create({
      // Sonnet plutôt qu'Opus (Sophietall, 2026-08-21) : 5 à 16 secondes de réponse
      // jugées trop lentes pour un public jeune sur WhatsApp — Sonnet répond nettement
      // plus vite tout en restant fiable sur la logique conditionnelle du script (urgence,
      // disponibilité SF...), contrairement à un modèle plus léger comme Haiku.
      model: 'claude-sonnet-5',
      max_tokens: 1024,
      thinking: { type: 'disabled' },
      output_config: { effort: 'low' },
      // Consignes fixes mises en cache (voir getSystemPromptBlocs) ; le cache automatique
      // couvre en plus l'historique de la conversation entre deux appels d'un même tour.
      system: getSystemPromptBlocs(new Date(), getAmaniiReferralLink(), payant, carteJeune, contexteCycle, contexteDemande, venueDeLaPub, estNumeroCameroun(tel)),
      cache_control: { type: 'ephemeral' },
      tools: [
        SIGNALER_URGENCE_TOOL,
        SIGNALER_AVIS_TOOL,
        // Plus jamais de mise en relation gratuite (Sophietall, 2026-11-02/03 : « aucune mise en
        // relation sans paiement », même en urgence) : l'outil gratuit n'est plus proposé au bot.
        ...(payant ? [GENERER_LIEN_PAIEMENT_TOOL] : []),
        // Paiement de l'abonnement au suivi du cycle : Côte d'Ivoire uniquement (migration 072).
        ...(payant || estIvoirien ? [DECLARER_PAIEMENT_TOOL] : []),
        ...(estIvoirien ? [PAYER_SUIVI_CYCLE_TOOL] : []),
        SUPPRIMER_DONNEES_TOOL,
        CHERCHER_CENTRES_TOOL,
        CHERCHER_DISPO_SF_TOOL,
        DEMARRER_SUIVI_CYCLE_TOOL,
        LOGGER_CYCLE_TOOL,
        TERMINER_REGLES_TOOL,
        CALCULER_DATES_CYCLE_TOOL,
        GERER_RAPPELS_CYCLE_TOOL,
      ],
      // L'heure de chaque message (champ « at », migration 094) n'est pas acceptée par l'API.
      messages: workingMessages.map(m => ({ role: m.role, content: m.content })),
    })

    // Suivi du coût réel (mise en cache du 2026-09-24) : cache_read doit dominer l'entrée.
    console.log('[whatsapp/webhook] usage', {
      entree: response.usage.input_tokens,
      cache_lu: response.usage.cache_read_input_tokens,
      cache_ecrit: response.usage.cache_creation_input_tokens,
      sortie: response.usage.output_tokens,
    })
    // Un texte qui accompagne un appel d'outil est le modèle qui « pense tout haut » (« J'appelle
    // d'abord l'outil… », relecture du 2026-10-22) : jamais destiné à la patiente. On ne le garde
    // ni dans l'historique (page Conversations, envoi éventuel) ni comme exemple pour la suite.
    const aDesOutils = response.content.some(b => b.type === 'tool_use')
    const contenuGarde = aDesOutils ? response.content.filter(b => b.type !== 'text') : response.content
    workingMessages = [...workingMessages, { role: 'assistant', content: contenuGarde }]

    if (response.stop_reason === 'refusal') {
      console.error('[whatsapp/webhook] refus du modèle', response.stop_details)
      return { replyText: FALLBACK_REPLY, updatedMessages: workingMessages, createdDemandeId, createdPaiementId, numeroConfirmationDemandee, avisTransmis, avisAvecReproche, nouvelAvis }
    }

    const toolUses = response.content.filter(
      (block): block is Anthropic.ToolUseBlock => block.type === 'tool_use',
    )

    if (toolUses.length === 0) {
      const textBlock = response.content.find(
        (block): block is Anthropic.TextBlock => block.type === 'text',
      )
      return {
        replyText: textBlock?.text ?? FALLBACK_REPLY,
        updatedMessages: workingMessages,
        createdDemandeId,
        createdPaiementId,
        numeroConfirmationDemandee,
        avisTransmis,
        avisAvecReproche,
        nouvelAvis,
      }
    }

    // Plusieurs outils demandés d'un coup (ex. logger_cycle + demarrer_suivi_cycle) : on les
    // exécute tous, dans l'ordre. L'API exige un résultat pour chaque appel (blocage du
    // 2026-10-21) et ne pas les exécuter faisait redemander l'âge à la patiente (2026-10-22).
    const resultats: Anthropic.ToolResultBlockParam[] = []
    for (const toolUse of toolUses) {
      let toolResultContent: string

      if (toolUse.name === 'signaler_avis') {
        const input = toolUse.input as { niveau?: NiveauAvis; resume?: string; texte_patiente?: string }
        const niveau: NiveauAvis = ['positif', 'mitige', 'negatif', 'grave'].includes(input.niveau ?? '')
          ? (input.niveau as NiveauAvis)
          : 'mitige'
        if (niveau !== 'positif') avisAvecReproche = true
        try {
          const { transmis, avisEnregistre } = await signalerAvis(tel, niveau, input.resume ?? '', input.texte_patiente || '(non recopié)')
          avisTransmis = avisTransmis || transmis
          nouvelAvis = nouvelAvis || avisEnregistre
          toolResultContent = niveau === 'positif'
            ? "Avis enregistré : l'équipe Amanii le verra."
            : "Retour transmis à l'équipe Amanii (l'équipe est prévenue). Tu peux lui dire que son retour a été transmis et sera lu. Ne promets aucun rappel ni aucune action précise, et ne dis jamais que la sage-femme sera informée."
        } catch (err) {
          console.error('[whatsapp/webhook] échec signalement avis', err)
          toolResultContent = "ÉCHEC : le retour n'a PAS pu être transmis. Ne dis surtout pas que tu l'as transmis à l'équipe ; remercie-la simplement pour son retour."
        }
      } else if (toolUse.name === 'signaler_urgence') {
        // Plus de consultation d'urgence dans la file (Sophietall, 2026-11-02) : un logo alarme
        // sur la conversation (détecté par cet appel d'outil, voir urgenceSignalee côté app) et
        // une notification à l'équipe. Aucune mise en relation avec une sage-femme sans paiement.
        const input = toolUse.input as { motif?: string }
        await notifyUrgenceSignalee(tel, input.motif ?? '')
        toolResultContent = "Équipe Amanii prévenue (alerte sur la conversation). Aucune sage-femme n'est mise en relation : ne promets ni rappel, ni gratuité, ni séance offerte. Suis exactement le message prévu dans tes consignes pour ce cas."
      } else if (toolUse.name === 'generer_lien_paiement_wave') {
        if (createdDemandeId || demandeOuverteAilleurs) {
          toolResultContent = existingPaiementId
            ? 'Une demande est déjà en cours pour cette conversation — aucun nouveau lien nécessaire.'
            : "L'équipe Amanii a déjà été prévenue de sa situation (alerte ou demande déjà transmise) : pas de lien de paiement. Ne parle pas de paiement et ne dis pas qu'on vérifie un paiement. Dis-lui simplement que l'équipe est déjà au courant de sa situation, sans promettre d'heure ni de rappel."
        } else {
          const input = toolUse.input as { service?: string; motif?: string; tel_confirme?: string }
          const service: ServiceSeance = input.service === 'ecoute' ? 'ecoute' : 'conseil'
          if (!prixAnnonceAvantLien(messages)) {
            // Sophietall, 2026-11-08 (••40) : lien envoyé sans que le prix ait été dit, alors
            // qu'elle ajoutait un symptôme (« ok avec les petits… au ventre »).
            toolResultContent = "Pas de lien maintenant : tu ne lui as pas encore dit le prix. Réponds d'abord à ce qu'elle vient d'écrire (si elle parle d'un symptôme, réagis à ce symptôme). Si ensuite tu lui proposes la sage-femme, dis le prix clairement (Étape 2) et attends un oui clair avant de générer le lien."
          } else {
          const { tel: telAUtiliser, besoinConfirmation } = resoudreTelPourDemande(tel, input.tel_confirme, numeroConfirmationDemandee)
          if (besoinConfirmation) {
            numeroConfirmationDemandee = true
            toolResultContent = "Le numéro de la patiente semble incomplet ou mal formaté. Ne crée rien pour l'instant : demande-lui d'abord de confirmer le numéro exact sur lequel la sage-femme doit la rappeler, puis rappelle cet outil avec tel_confirme rempli une fois qu'elle te l'a donné."
          } else {
            const lien = await obtenirLienPaiement(telAUtiliser, service, input.motif ?? '', existingPaiementId, carteJeune, estNumeroCameroun(tel))
            createdPaiementId = lien.paiementId
            toolResultContent = resultatLienPaiement(lien)
          }
          }
        }
      } else if (toolUse.name === 'declarer_paiement_effectue') {
        const paiementId = createdPaiementId ?? existingPaiementId
        const input = toolUse.input as { numero_wave?: string }
        toolResultContent = paiementId
          ? await declarerPaiement(paiementId, input.numero_wave)
          : "Aucun lien de paiement n'a encore été envoyé dans cette conversation : propose d'abord la séance (Conseil ou Écoute), puis génère le lien."
      } else if (toolUse.name === 'mettre_en_relation_sage_femme') {
        if (createdDemandeId || demandeOuverteAilleurs) {
          toolResultContent = 'Une demande est déjà en cours pour cette conversation — aucune nouvelle demande créée.'
        } else {
          const input = toolUse.input as { motif?: string; tel_confirme?: string }
          const { tel: telAUtiliser, besoinConfirmation } = resoudreTelPourDemande(tel, input.tel_confirme, numeroConfirmationDemandee)
          if (besoinConfirmation) {
            numeroConfirmationDemandee = true
            toolResultContent = "Le numéro de la patiente semble incomplet ou mal formaté. Ne crée pas encore la demande : demande-lui d'abord de confirmer le numéro exact sur lequel la sage-femme doit la rappeler, puis rappelle cet outil avec tel_confirme rempli une fois qu'elle te l'a donné."
          } else {
            createdDemandeId = await creerDemandeGratuite(telAUtiliser, input.motif ?? '')
            toolResultContent = 'Demande créée avec succès, gratuite — une sage-femme va recontacter la patiente.'
          }
        }
      } else if (toolUse.name === 'chercher_centres_sante') {
        const input = toolUse.input as { ville?: string; adulte?: boolean }
        toolResultContent = await chercherCentresSante(input.ville ?? '', input.adulte === true)
      } else if (toolUse.name === 'chercher_disponibilite_sage_femme') {
        const input = toolUse.input as { nom?: string }
        toolResultContent = await chercherDisponibiliteSageFemme(tel, input.nom)
      } else if (toolUse.name === 'demarrer_suivi_cycle') {
        const input = toolUse.input as {
          date_debut_dernieres_regles?: string
          duree_regles_jours?: number
          duree_cycle_estimee_jours?: number
          souhaite_rappels?: boolean
          age?: number
          regularite?: 'reguliers' | 'irreguliers' | 'inconnu'
          flux?: 'leger' | 'normal' | 'abondant'
          douleur?: 'aucune' | 'legere' | 'moyenne' | 'forte'
          autres_symptomes?: string[]
          saignement_hors_regles?: 'oui' | 'non' | 'ne_sait_pas'
          grossesse_possible?: 'oui' | 'non' | 'ne_sait_pas' | 'prefere_ne_pas_dire'
          contraception?: 'aucune' | 'pilule_ou_hormonal' | 'diu' | 'autre' | 'prefere_ne_pas_dire'
          consentement_donnees?: boolean
        }
        if (!input.date_debut_dernieres_regles) {
          toolResultContent = 'Date manquante — redemande la date de début des dernières règles.'
        } else if (!dateDonneeParPatiente(messages, input.date_debut_dernieres_regles, new Date().toISOString().slice(0, 10))) {
          console.warn('[whatsapp/webhook] date de règles refusée (inscription)', { date: input.date_debut_dernieres_regles })
          toolResultContent = refusDate(messages, input.date_debut_dernieres_regles, new Date().toISOString().slice(0, 10))
        } else if (questionsCycleManquantes(messages).length > 0) {
          console.warn('[whatsapp/webhook] inscription au cycle refusée : questionnaire incomplet', { manquantes: questionsCycleManquantes(messages) })
          toolResultContent = refusQuestionnaire(questionsCycleManquantes(messages))
        } else {
          // Inscription : une date enregistrée plus tôt dans la journée (trop tôt ou fausse) est
          // remplacée par celle-ci, au lieu de compter comme un cycle de plus (••58, 2026-11-08).
          if (!(await suitDejaSonCycle(tel))) {
            await supabaseAdmin.from('cycles_journal').delete().eq('tel', tel)
              .neq('date_debut_regles', input.date_debut_dernieres_regles)
              .gte('created_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
          }
          await enregistrerCycle(
            tel,
            input.date_debut_dernieres_regles,
            input.duree_regles_jours ?? null,
            input.duree_cycle_estimee_jours ?? null,
            input.souhaite_rappels ?? null,
            'declare',
          )
          // Démarre ses 2 mois gratuits (migration 072) — sans effet si elle en a déjà.
          await assurerAbonnement(tel)
          // Snapshot du questionnaire d'accueil (âge, régularité, flux, douleur, autres
          // symptômes, saignements hors règles, grossesse possible, contraception,
          // consentement données) — non bloquant pour l'estimation si ça échoue.
          try {
            await enregistrerProfilAccueil(tel, {
              age: input.age ?? null,
              regularite: input.regularite ?? null,
              flux: input.flux ?? null,
              douleur: input.douleur ?? null,
              autresSymptomes: input.autres_symptomes ?? null,
              saignementHorsRegles: input.saignement_hors_regles ?? null,
              grossessePossible: input.grossesse_possible ?? null,
              contraception: input.contraception ?? null,
              consentementDonnees: input.consentement_donnees ?? null,
            })
          } catch (err) {
            console.error('[whatsapp/webhook] échec enregistrerProfilAccueil', err)
          }
          toolResultContent = `Suivi démarré. ${formaterEstimationPourClaude(await obtenirEstimationCycle(tel))}`
        }
      } else if (toolUse.name === 'calculer_dates_cycle') {
        const input = toolUse.input as { date_debut_dernieres_regles?: string; duree_cycle_jours?: number }
        if (input.date_debut_dernieres_regles && /^\d{4}-\d{2}-\d{2}$/.test(input.date_debut_dernieres_regles)) {
          const estimation = estimerDepuisJournal([{
            date_debut_regles: input.date_debut_dernieres_regles,
            duree_regles_jours: null,
            duree_cycle_estimee_jours: input.duree_cycle_jours ?? null,
          }])
          toolResultContent = `Calcul ponctuel (rien n'est enregistré). ${formaterEstimationPourClaude(estimation)} Donne exactement ces dates, sans les recalculer.`
        } else {
          const estimation = await obtenirEstimationCycle(tel)
          toolResultContent = estimation
            ? `${formaterEstimationPourClaude(estimation)} Donne exactement ces dates, sans les recalculer.`
            : "Aucune date de règles enregistrée : demande-lui la date de début de ses dernières règles, puis rappelle cet outil avec cette date. Ne donne aucune date avant."
        }
      } else if (toolUse.name === 'logger_cycle') {
        const input = toolUse.input as {
          date_debut_regles?: string
          duree_regles_jours?: number
          duree_cycle_estimee_jours?: number
        }
        if (!input.date_debut_regles) {
          toolResultContent = 'Date manquante — redemande la date de début des règles.'
        } else if (!dateDonneeParPatiente(messages, input.date_debut_regles, new Date().toISOString().slice(0, 10))) {
          console.warn('[whatsapp/webhook] date de règles refusée (nouveau cycle)', { date: input.date_debut_regles })
          toolResultContent = refusDate(messages, input.date_debut_regles, new Date().toISOString().slice(0, 10))
        } else {
          await enregistrerCycle(
            tel,
            input.date_debut_regles,
            input.duree_regles_jours ?? null,
            input.duree_cycle_estimee_jours ?? null,
            null,
            'declare',
          )
          toolResultContent = `Nouveau cycle enregistré. ${formaterEstimationPourClaude(await obtenirEstimationCycle(tel))}`
        }
      } else if (toolUse.name === 'payer_suivi_cycle') {
        const input = toolUse.input as { formule?: '1_mois' | '3_mois' }
        const lien = await obtenirLienAbonnementCycle(tel, input.formule === '3_mois' ? 'cycle_3_mois' : 'cycle_1_mois')
        createdPaiementId = lien.paiementId
        toolResultContent = resultatLienPaiement(lien)
      } else if (toolUse.name === 'supprimer_mes_donnees') {
        const input = toolUse.input as { confirme?: boolean }
        if (!input.confirme) {
          toolResultContent = "Rien n'a été supprimé : demande-lui d'abord une confirmation claire."
        } else {
          await anonymiserDonneesCycle(tel, 'demande_patiente')
          toolResultContent = "Données supprimées : historique de cycle, profil, rappels et conversation effacés. Seules des statistiques anonymes, sans son numéro, sont conservées. Confirme-le-lui simplement."
        }
      } else if (toolUse.name === 'terminer_regles') {
        const input = toolUse.input as { date_fin_regles?: string }
        toolResultContent = input.date_fin_regles
          ? await terminerRegles(tel, input.date_fin_regles)
          : 'Date manquante — redemande le jour où ses règles se sont arrêtées.'
      } else if (toolUse.name === 'gerer_rappels_cycle') {
        const input = toolUse.input as { souhaite_rappels?: boolean }
        if (typeof input.souhaite_rappels !== 'boolean') {
          toolResultContent = 'Valeur manquante — redemande si elle veut activer ou arrêter les rappels.'
        } else {
          await mettreAJourConsentementRappels(tel, input.souhaite_rappels)
          toolResultContent = input.souhaite_rappels
            ? 'Rappels réactivés avec succès.'
            : 'Rappels arrêtés avec succès — plus aucun message proactif ne sera envoyé à cette patiente.'
        }
      } else {
        toolResultContent = 'Outil inconnu.'
      }
      resultats.push({ type: 'tool_result', tool_use_id: toolUse.id, content: toolResultContent })
    }

    workingMessages = [...workingMessages, { role: 'user', content: resultats }]
  }

  return { replyText: FALLBACK_REPLY, updatedMessages: workingMessages, createdDemandeId, createdPaiementId, numeroConfirmationDemandee, avisTransmis, avisAvecReproche, nouvelAvis }
}

const MAX_CENTRES_RESULTATS = 5

// "Commune" (ex. Yopougon, Abobo pour Abidjan) est stockée dans `localite`, pas `ville`
// (cf. supabase/migrations/024_centres_sante_structure.sql) — on cherche donc sur les
// deux colonnes pour couvrir la façon dont une patiente nomme sa zone.
interface CentreRow {
  nom: string
  ville: string
  localite: string | null
  telephone: string | null
  adresse: string | null
  carte: string | null
}

// Quartiers d'Abidjan → commune (Sophietall, 2026-11-05 : « Riviera 2 » ne donnait aucun
// centre, la base ne connaît que la commune, et le bot a parlé d'urgences au lieu d'orienter).
const QUARTIERS_ABIDJAN: Array<[string, string]> = [
  ['riviera', 'Cocody'], ['palmeraie', 'Cocody'], ['bonoumin', 'Cocody'], ['faya', 'Cocody'],
  ['mpouto', 'Cocody'], ['angre', 'Cocody'], ['deux plateaux', 'Cocody'], ['2 plateaux', 'Cocody'],
  ['ii plateaux', 'Cocody'], ['vallon', 'Cocody'], ['blockhauss', 'Cocody'], ['attoban', 'Cocody'],
  ['danga', 'Cocody'], ['saint jean', 'Cocody'], ['st jean', 'Cocody'], ['akouedo', 'Cocody'],
  ['ambassades', 'Cocody'], ['mermoz', 'Cocody'], ['lauriers', 'Cocody'],
  ['niangon', 'Yopougon'], ['siporex', 'Yopougon'], ['selmer', 'Yopougon'], ['toits rouges', 'Yopougon'],
  ['sideci', 'Yopougon'], ['wassakara', 'Yopougon'], ['andokoi', 'Yopougon'], ['koute', 'Yopougon'],
  ['gesco', 'Yopougon'], ['ananeraie', 'Yopougon'], ['banco', 'Yopougon'],
  ['pk18', 'Abobo'], ['pk 18', 'Abobo'], ['avocatier', 'Abobo'], ['dokui', 'Abobo'], ['akeikoi', 'Abobo'],
  ['anonkoua', 'Abobo'], ['samake', 'Abobo'], ['abobo baoule', 'Abobo'],
  ['williamsville', 'Adjamé'], ['220 logements', 'Adjamé'], ['bracodi', 'Adjamé'], ['paillet', 'Adjamé'],
  ['zone 4', 'Marcory'], ['bietry', 'Marcory'], ['anoumabo', 'Marcory'], ['champroux', 'Marcory'],
  ['remblais', 'Koumassi'], ['grand campement', 'Koumassi'],
  ['vridi', 'Port-Bouët'], ['gonzague', 'Port-Bouët'], ['adjouffou', 'Port-Bouët'], ['jean folly', 'Port-Bouët'],
  ['arras', 'Treichville'], ['biafra', 'Treichville'],
  ['locodjro', 'Attécoubé'], ['abobodoume', 'Attécoubé'],
]

function normaliserLieu(t: string): string {
  return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[-_,.]/g, ' ').replace(/\s+/g, ' ').trim()
}

function communeDuQuartier(q: string): { quartier: string; commune: string } | null {
  const n = ` ${normaliserLieu(q)} `
  const trouve = QUARTIERS_ABIDJAN.find(([quartier]) => n.includes(` ${quartier}`))
  return trouve ? { quartier: trouve[0], commune: trouve[1] } : null
}

// « Abidjan » seul ne suffit pas (10 communes) : sans commune, on orientait au hasard.
const VILLES_A_PRECISER = new Set(['abidjan', 'abj', 'abidjan ci', 'abidjan cote divoire', 'grand abidjan'])

// adulte (Sophietall, 2026-11-08, ••79 : 12 ans sans grossesse, un enfant de 14 ans, orientée
// vers deux SSU-SAJ) : les SSU-SAJ sont pour les jeunes ; pour une adulte on les retire et on
// fait passer devant les maternités, PMI et hôpitaux.
async function chercherCentresSante(ville: string, adulte = false): Promise<string> {
  const saisie = ville.trim()
  if (!saisie) return "Aucune ville fournie — demande à la patiente sa ville avant de chercher un centre."
  if (VILLES_A_PRECISER.has(normaliserLieu(saisie))) {
    return "Abidjan est trop grand pour orienter : ne propose AUCUN centre maintenant. Demande-lui d'abord dans quelle commune elle est (ex. Cocody, Yopougon, Abobo, Marcory…) et, si possible, son quartier, puis relance cet outil avec sa réponse."
  }
  const lieu = communeDuQuartier(saisie)
  const q = lieu?.commune ?? saisie
  const precision = lieu ? `« ${saisie} » est un quartier de ${lieu.commune} (Abidjan). ` : ''

  // Deux requêtes séparées (plutôt qu'un .or() avec interpolation de chaîne) : q vient
  // en dernier ressort du message libre d'une patiente relayé par le modèle — éviter de
  // construire une expression de filtre PostgREST à partir de texte non maîtrisé.
  // Les SSSU-SAJ (une centaine) sont tous chargés et filtrés ici sans tenir compte des accents
  // (« tiebissou » doit trouver Tiébissou), ce que ilike ne sait pas faire.
  // Recherche aussi dans le NOM du centre (Sophietall, 2026-11-07 : « Bonoufla » ne trouvait
  // rien alors que le « CSR-D PUBLIC de BONOUFLA » existe, rangé sous la ville de Vavoua).
  const [parVille, parLocalite, saj, parNom] = await Promise.all([
    supabaseAdmin.from('centres_sante').select('nom, ville, localite, telephone, adresse, carte')
      .eq('actif', true).ilike('ville', `%${q}%`).order('nom').limit(300),
    supabaseAdmin.from('centres_sante').select('nom, ville, localite, telephone, adresse, carte')
      .eq('actif', true).ilike('localite', `%${q}%`).order('nom').limit(300),
    supabaseAdmin.from('centres_sante').select('nom, ville, localite, telephone, adresse, carte')
      .eq('actif', true).ilike('nom', '%SAJ%').limit(300),
    supabaseAdmin.from('centres_sante').select('nom, ville, localite, telephone, adresse, carte')
      .eq('actif', true).ilike('nom', `%${q}%`).order('nom').limit(50),
  ])
  const sansAccents = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const qn = sansAccents(q)
  const sajTrouves = (saj.data ?? []).filter(c =>
    [c.nom, c.ville, c.localite, c.adresse].some(v => v && (sansAccents(v).includes(qn) || (!!lieu && normaliserLieu(v).includes(lieu.quartier)))))

  if (parVille.error && parLocalite.error) {
    console.error('[whatsapp/webhook] échec recherche centres_sante', parVille.error)
    return "Erreur technique lors de la recherche — informe la patiente qu'une sage-femme pourra l'orienter."
  }

  // Un village trouvé par le nom de son centre (Bonoufla → ville de Vavoua) : on ajoute le
  // SSSU-SAJ de cette ville, gratuit pour les jeunes.
  const villesDuNom = new Set((parNom.data ?? []).map(c => sansAccents(c.ville ?? '')).filter(Boolean))
  const sajDeLaVille = (saj.data ?? []).filter(c => villesDuNom.has(sansAccents(c.ville ?? '')))
  const seen = new Set<string>()
  const centres: CentreRow[] = [...sajTrouves, ...sajDeLaVille, ...(parNom.data ?? []), ...(parVille.data ?? []), ...(parLocalite.data ?? [])].filter(c => {
    const key = `${c.nom}|${c.ville}|${c.localite ?? ''}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
    // Psychiatrie : jamais proposée pour une orientation santé intime, sauf si elle la demande.
    .filter(c => /psy/i.test(saisie) || !/psychiatr/i.test(c.nom))
    .filter(c => !adulte || !/\bsaj\b/i.test(c.nom))
    // Classement (Sophietall, 2026-11-05 : l'ordre alphabétique donnait pour « Cocody »
    // l'hôpital psychiatrique de Bingerville et des villages) : SSU-SAJ d'abord, puis les
    // centres de son quartier, puis ceux qui portent le nom de la commune, puis avec numéro.
    .map(c => {
      const texteCentre = normaliserLieu(`${c.nom} ${c.adresse ?? ''}`)
      const score = (/\bsaj\b/i.test(c.nom) ? 100 : 0)
        + (adulte && /maternit|\bpmi\b|h[oô]pital|\bchr\b|\bchu\b|\bhg\b|\bcsu\b/i.test(c.nom) ? 30 : 0)
        + (lieu && texteCentre.includes(lieu.quartier) ? 50 : 0)
        + (texteCentre.includes(normaliserLieu(q)) ? 20 : 0)
        + (c.telephone ? 5 : 0)
        + (c.carte ? 2 : 0)
      return { c, score }
    })
    .sort((a, b) => b.score - a.score)
    .map(x => x.c)
    .slice(0, MAX_CENTRES_RESULTATS)

  if (centres.length === 0) {
    return `${precision}Aucun centre trouvé dans la base Amanii pour "${q}". Si c'est un quartier, retrouve sa commune (ex. un quartier d'Abidjan → Cocody, Yopougon, Abobo…) ou demande-la-lui, puis relance cet outil avec la commune ; sinon essaie la grande ville voisine. Ne parle pas d'urgences ni d'hôpital à la place. Si rien ne marche, dis simplement qu'aucun centre partenaire n'a été trouvé pour sa zone, et propose la mise en relation avec une sage-femme si pertinent.`
  }

  // SSSU-SAJ (PNSSU-SAJ) : centres publics pour les jeunes, consultation gratuite pour les
  // jeunes, position GPS de la cartographie officielle (Sophietall, 2026-10-30).
  const liste = centres
    .map(c => {
      const jeunes = /\bsaj\b/i.test(c.nom)
      return `- ${jeunes ? '💜 [SSSU-SAJ : centre pour les jeunes, consultation gratuite pour les jeunes] ' : ''}${c.nom} (${[c.adresse, c.localite, c.ville].filter(Boolean).join(', ')})`
        + `${c.telephone ? ` — ${c.telephone}` : ''}${c.carte ? ` — position : ${c.carte}` : ''}`
    })
    .join('\n')
  return `${precision}Centres trouvés pour "${q}" :\n${liste}`
}

const LIBELLE_CRENEAU: Record<string, string> = { matin: 'le matin', apres_midi: "l'après-midi", soir: 'le soir' }
const RANG_CRENEAU: Record<string, number> = { matin: 0, apres_midi: 1, soir: 2 }

// Bug trouvé le 2026-08-21 (Sophietall) : une SF disponible seulement l'après-midi était
// annoncée comme pouvant appeler "maintenant" alors qu'on était encore le matin — seule la
// date était vérifiée, jamais le créneau par rapport à l'heure actuelle. Abidjan = UTC+0
// (voir systemPrompt.ts::estHorsHoraires), donc l'heure serveur est directement l'heure
// locale.
//
// Bornes corrigées le 2026-09-19 (Sophietall) : cette fonction utilisait encore d'anciennes
// bornes (matin <13h, après-midi <19h) en désaccord avec le reste de l'app — mêmes bornes
// partout désormais (8h-12h / 12h-17h / 17h-23h), voir DispatchPanel.tsx,
// AttribuerSuiviPanel.tsx, DisponibilitesPage.tsx, api/_lib/dispatch.ts. Retourne un rang
// plutôt qu'un nom de créneau pour pouvoir représenter "avant l'ouverture" (rien passé
// aujourd'hui, rang du matin) et "après la fermeture" (tout passé aujourd'hui, rang au-delà
// du soir) sans avoir besoin d'un 4e nom de créneau qui n'existe pas dans `disponibilites`.
function rangCreneauActuel(maintenant: Date): number {
  const heure = maintenant.getUTCHours()
  if (heure < 12) return RANG_CRENEAU.matin
  if (heure < 17) return RANG_CRENEAU.apres_midi
  if (heure < 23) return RANG_CRENEAU.soir
  return RANG_CRENEAU.soir + 1
}

// Réutilise la même notion de disponibilité que l'écran coordinatrice (table
// `disponibilites`, granularité par créneau matin/après-midi/soir — voir
// useSfDisponibles.ts) plutôt que d'inventer un système parallèle.
async function chercherDisponibiliteSageFemme(tel: string, nomDemande?: string): Promise<string> {
  let sfId: string
  let sfNomComplet: string

  const nom = nomDemande?.trim()

  if (!nom) {
    // "la même que la dernière fois" — retrouve la sage-femme de la dernière
    // consultation réalisée pour ce numéro, sans demander son nom à la patiente.
    const { data } = await supabaseAdmin
      .from('demandes')
      .select('sf_assignee_id, sf_assignee:users!sf_assignee_id(nom, prenom)')
      .eq('tel', tel)
      .eq('statut', 'realise')
      .not('sf_assignee_id', 'is', null)
      .order('heure_saisie_systeme', { ascending: false })
      .limit(1)
      .maybeSingle()

    const sf = data?.sf_assignee as unknown as { nom: string; prenom: string } | null
    if (!data?.sf_assignee_id || !sf) {
      return "Aucune consultation précédente avec une sage-femme identifiée n'a été retrouvée pour ce numéro — informe la patiente que tu ne retrouves pas de sage-femme précédente, sans inventer de nom, et propose la mise en relation classique."
    }
    sfId = data.sf_assignee_id as string
    sfNomComplet = `la sage ${sf.nom || sf.prenom}`
  } else {
    // Table petite (quelques dizaines de sages-femmes) — on récupère tout et on
    // rapproche en JS plutôt qu'en SQL : un simple ILIKE sur nom OU prenom séparément ne
    // trouve jamais rien quand la patiente donne un nom complet ("Awa Koné", ni égal à
    // son nom seul "Kone" ni à son prénom seul "Awa") — bug trouvé le 2026-08-21. Le
    // rapprochement ignore aussi les accents (ILIKE seul ne le fait pas), pour couvrir
    // "Koné" tapé par la patiente contre "Kone" stocké en base.
    const { data, error } = await supabaseAdmin
      .from('users')
      .select('id, nom, prenom')
      .eq('role', 'sage_femme')
      .eq('actif', true)

    if (error) {
      console.error('[whatsapp/webhook] échec recherche sage-femme par nom', error)
      return "Erreur technique lors de la recherche — propose la mise en relation avec la première sage-femme disponible, sans mentionner de nom."
    }

    const normalise = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
    const q = normalise(nom)
    const correspondances = (data ?? []).filter(sf => {
      const n = normalise(sf.nom)
      const p = normalise(sf.prenom)
      return q.includes(n) || q.includes(p) || n.includes(q) || p.includes(q) || normalise(`${sf.prenom} ${sf.nom}`).includes(q)
    })

    if (correspondances.length === 0) {
      return `Aucune sage-femme active ne correspond au nom "${nom}" — informe la patiente sans inventer, et propose la mise en relation avec la première sage-femme disponible.`
    }
    if (correspondances.length > 1) {
      return `Plusieurs sages-femmes correspondent à "${nom}" — demande à la patiente de préciser (nom de famille complet par exemple) avant de rappeler cet outil.`
    }
    sfId = correspondances[0].id as string
    sfNomComplet = `la sage ${correspondances[0].nom || correspondances[0].prenom}`
  }

  const { data: sfInfo } = await supabaseAdmin.from('users').select('indisponible').eq('id', sfId).maybeSingle()
  if (sfInfo?.indisponible) {
    return `${sfNomComplet} n'est pas disponible actuellement, aucune reprise prévue pour l'instant — propose la mise en relation avec une autre sage-femme, sans donner de date.`
  }

  const maintenant = new Date()
  const today = maintenant.toISOString().slice(0, 10)
  const { data: dispos } = await supabaseAdmin
    .from('disponibilites')
    .select('date, creneau')
    .eq('sf_id', sfId)
    .gte('date', today)
    .order('date')
    .order('creneau')
    .limit(5)

  // Ignore les créneaux d'aujourd'hui déjà passés (ex. "le matin" alors qu'il est 15h) —
  // seule la date était filtrée avant, jamais l'heure du jour même.
  const rangActuel = rangCreneauActuel(maintenant)
  const prochaine = (dispos as { date: string; creneau: string }[] | null)?.find(
    d => d.date !== today || RANG_CRENEAU[d.creneau] >= rangActuel,
  )

  if (!prochaine) {
    return `${sfNomComplet} n'a aucune disponibilité prévue dans les prochains jours — informe la patiente sans donner de date, et propose la mise en relation avec une autre sage-femme.`
  }

  const libelleCreneau = LIBELLE_CRENEAU[prochaine.creneau] ?? prochaine.creneau

  if (prochaine.date === today && RANG_CRENEAU[prochaine.creneau] === rangActuel) {
    return `${sfNomComplet} est disponible maintenant. Continue normalement le parcours en mentionnant son prénom, et utilise SON NOM (pas "une sage-femme") dans le message de confirmation final.`
  }

  if (prochaine.date === today) {
    return `${sfNomComplet} n'est pas disponible maintenant, mais sera disponible plus tard aujourd'hui, ${libelleCreneau}. Ce n'est PAS "disponible maintenant" — demande à la patiente si elle préfère attendre ${libelleCreneau} ou être mise en relation avec une autre sage-femme dès maintenant, exactement comme pour une disponibilité à une date future.`
  }

  const dateFormatee = new Date(`${prochaine.date}T00:00:00`).toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
  return `${sfNomComplet} n'est pas disponible aujourd'hui — prochaine disponibilité le ${dateFormatee}, ${libelleCreneau}. Demande à la patiente si elle préfère attendre ce moment-là ou être mise en relation avec une autre sage-femme dès maintenant.`
}

async function creerDemandeGratuite(tel: string, motif: string): Promise<string> {
  const botUserId = process.env.WHATSAPP_BOT_USER_ID
  if (!botUserId) throw new Error('WHATSAPP_BOT_USER_ID manquant')

  const { data, error } = await supabaseAdmin
    .from('demandes')
    .insert({
      tel,
      type: 'nouvelle_demande',
      canal: 'whatsapp',
      heure_arrivee_patiente: new Date().toISOString(),
      message_patiente: motif,
      created_by: botUserId,
    })
    .select('id')
    .single()

  if (error || !data) throw new Error(error?.message ?? 'création de la demande échouée')

  await notifyNouvelleDemande(data.id as string, false)
  await dispatcherAutomatiquement(data.id as string).catch(err =>
    console.error('[whatsapp/webhook] échec dispatch automatique', err),
  )

  return data.id as string
}

// Deux séances (retour le 2026-10-28, Sophietall) : Conseil 1 000 F, Écoute 2 000 F.
// Carte Jeune à moitié prix pour tester (Sophietall, 2026-11-01) : 500 F / 1 000 F.
type ServiceSeance = 'conseil' | 'ecoute'
const TARIFS_PAR_DEFAUT: Record<ServiceSeance, { normal: number; carteJeune: number }> = {
  conseil: { normal: 1000, carteJeune: 500 },
  ecoute: { normal: 2000, carteJeune: 1000 },
}

async function getTarif(service: ServiceSeance, carteJeune = false): Promise<number> {
  const cle = `tarif_patiente_${service}${carteJeune ? '_carte_jeune' : ''}`
  const { data } = await supabaseAdmin.from('config').select('valeur').eq('cle', cle).maybeSingle()
  const montant = data ? parseInt(data.valeur, 10) : NaN
  if (Number.isFinite(montant)) return montant
  return carteJeune ? TARIFS_PAR_DEFAUT[service].carteJeune : TARIFS_PAR_DEFAUT[service].normal
}

// Tarif Carte Jeune (convention, 2026-09-24) : patiente arrivée par le lien Carte Jeune
// (migration 068) ou qui parle de la Carte Jeune dans la conversation (Sophietall, 2026-10-29),
// et qui n'a encore jamais eu de demande chez Amanii.
const CARTE_JEUNE_RE = /carte\s*jeune/i

async function tarifCarteJeune(tel: string, mentionCarteJeune = false): Promise<boolean> {
  if (!mentionCarteJeune) {
    const { data: conversation } = await supabaseAdmin.from('whatsapp_conversations').select('source').eq('tel', tel).maybeSingle()
    if (conversation?.source !== 'carte-jeune') return false
  }
  const { count } = await supabaseAdmin.from('demandes').select('id', { count: 'exact', head: true }).eq('tel', tel)
  return (count ?? 0) === 0
}

async function obtenirLienPaiement(
  tel: string,
  service: ServiceSeance,
  motif: string,
  existingPaiementId: string | null,
  carteJeune = false,
  momo = false,
): Promise<{ paiementId: string; waveLaunchUrl: string; montant?: number }> {
  // Un paiement en attente existe déjà pour cette conversation — on renvoie le même
  // lien plutôt que d'ouvrir une nouvelle session Wave.
  if (existingPaiementId) {
    const { data } = await supabaseAdmin
      .from('paiements_patientes')
      .select('id, statut, service, tarif, wave_launch_url')
      .eq('id', existingPaiementId)
      .maybeSingle()
    // Même séance et même tarif seulement : un lien d'une autre séance (ou un ancien « échange »),
    // ou à 1 000 F alors que la Carte Jeune vient d'être mentionnée, n'est pas réutilisé.
    const tarif = carteJeune ? 'carte_jeune' : 'normal'
    if (data && data.statut === 'en_attente' && data.service === service && data.tarif === tarif && data.wave_launch_url) {
      return { paiementId: data.id, waveLaunchUrl: data.wave_launch_url, montant: await getTarif(service, carteJeune) }
    }
  }

  const montant = await getTarif(service, carteJeune)

  // Patiente au Cameroun (Sophietall, 2026-11-01) : pas de Wave là-bas, elle paie par MoMo
  // sur le numéro Amanii ; mêmes prix, vérification manuelle par l'admin et la coordinatrice.
  if (momo) {
    const { data: paiement, error } = await supabaseAdmin
      .from('paiements_patientes')
      .insert({ tel, service, montant, motif: `[MoMo Cameroun] ${motif}`, tarif: carteJeune ? 'carte_jeune' : 'normal', wave_launch_url: MOMO_MARQUEUR })
      .select('id')
      .single()
    if (error || !paiement) throw new Error(error?.message ?? 'création du paiement échouée')
    return { paiementId: paiement.id, waveLaunchUrl: MOMO_MARQUEUR, montant }
  }

  const { data: paiement, error } = await supabaseAdmin
    .from('paiements_patientes')
    .insert({ tel, service, montant, motif, tarif: carteJeune ? 'carte_jeune' : 'normal' })
    .select('id')
    .single()

  if (error || !paiement) throw new Error(error?.message ?? 'création du paiement échouée')

  // Sans clé API Wave : lien fixe par montant, vérification manuelle (migration 067).
  if (!process.env.WAVE_API_KEY) {
    const { data: lien } = await supabaseAdmin
      .from('config')
      .select('valeur')
      .eq('cle', `wave_lien_${service}${carteJeune ? '_carte_jeune' : ''}`)
      .maybeSingle()
    if (!lien?.valeur) throw new Error('lien Wave fixe manquant dans config')
    await supabaseAdmin.from('paiements_patientes').update({ wave_launch_url: lien.valeur }).eq('id', paiement.id)
    return { paiementId: paiement.id, waveLaunchUrl: lien.valeur }
  }

  const session = await createCheckoutSession({ amount: montant, service, tel, paiementId: paiement.id })

  await supabaseAdmin
    .from('paiements_patientes')
    .update({ wave_session_id: session.id, wave_launch_url: session.waveLaunchUrl })
    .eq('id', paiement.id)

  return { paiementId: paiement.id, waveLaunchUrl: session.waveLaunchUrl }
}

// Résultat d'outil pour un lien de paiement : lien Wave, ou consignes MoMo pour le Cameroun.
function resultatLienPaiement(lien: { waveLaunchUrl: string; montant?: number }): string {
  if (lien.waveLaunchUrl !== MOMO_MARQUEUR) return `Lien de paiement : ${lien.waveLaunchUrl}`
  const montant = lien.montant ? `${lien.montant.toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ')} F` : 'le montant annoncé'
  return `Patiente au Cameroun : PAS de lien Wave, elle paie par MoMo. Envoie-lui ce message (adapte juste le ton, garde le montant et le numéro exacts) :\n« Pour payer, envoie ${montant} par MoMo au ${MOMO_NUMERO_AFFICHE} (Amanii) 💜 Quand c'est fait, écris-moi juste « c'est payé ». »\nNe parle jamais de Wave ni de lien à cliquer.`
}

async function declarerPaiement(paiementId: string, numeroWave?: string): Promise<string> {
  const { data: paiement } = await supabaseAdmin
    .from('paiements_patientes')
    .select('id, tel, service, montant, statut')
    .eq('id', paiementId)
    .maybeSingle()
  if (!paiement) return 'Paiement introuvable : dis à la patiente que tu préviens l\'équipe, sans rien confirmer.'
  if (paiement.statut === 'paye') return 'Ce paiement est déjà confirmé : une demande est en cours, rassure simplement la patiente.'
  if (paiement.statut === 'a_verifier') return "L'équipe a déjà été prévenue et vérifie ce paiement : rassure simplement la patiente."

  await supabaseAdmin
    .from('paiements_patientes')
    .update({
      statut: 'a_verifier',
      tel_paiement: numeroWave?.trim() || null,
      declare_paye_at: new Date().toISOString(),
      // Redéclaration après un refus : un nouveau message de décision devra partir.
      patiente_notifiee_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', paiementId)

  const service = ({ ecoute: 'Écoute', conseil: 'Conseil', cycle_1_mois: 'Suivi du cycle 1 mois', cycle_3_mois: 'Suivi du cycle 3 mois' } as Record<string, string>)[paiement.service as string] ?? 'Paiement'
  const payeur = numeroWave?.trim() || paiement.tel
  const title = 'Paiement à vérifier'
  const body = estNumeroCameroun(paiement.tel as string)
    ? `${service} · ${paiement.montant} F · MoMo Cameroun depuis le ${payeur}. Vérifie sur le MoMo ${MOMO_NUMERO_AFFICHE}.`
    : `${service} · ${paiement.montant} F · payé depuis le ${payeur}. Vérifie dans Wave Business.`
  await Promise.all([
    sendPushToRoles(['coordinatrice'], { title, body, url: '/coordination/paiements-a-verifier' }),
    sendPushToRoles(['admin'], { title, body, url: '/admin/paiements-a-verifier' }),
  ])
  return "L'équipe est prévenue et vérifie le paiement. Ne confirme rien toi-même."
}

// Liens par source (migration 068) : le message pré-rempli par app.amanii.chat/w/<code> se
// termine par « (réf. <code>) ». On garde la PREMIÈRE source d'une patiente (une patiente
// venue par TikTok qui repasse par Facebook reste TikTok) et on retire la référence du
// texte transmis à Claude, pour qu'il réponde au message comme s'il était tapé à la main.
const REF_SOURCE_RE = /\s*\(r[ée]f\.?\s*([a-z0-9-]{2,30})\)\s*$/i

// Fichier seul, sans texte : le bot ne peut pas le comprendre, il accuse réception (sans
// dire que l'équipe prend le relais) et la conversation passe « à prendre en charge ». Si
// quelqu'un a déjà la main, on enregistre juste le message, sans réponse automatique.
async function repondreMediaSansTexte(conversation: ConversationRow, types: TypeMedia[], messageSid: string): Promise<void> {
  const messageRecu: Anthropic.MessageParam = { role: 'user', content: `[${libelleMedias(types)} envoyé, sans texte]` }
  const priseEnMain = conversation.statut === 'assignee' || conversation.statut === 'en_cours'
  const reponse = priseEnMain ? null : accuseReceptionMedia(types)
  const messages: Anthropic.MessageParam[] = [
    ...conversation.messages,
    messageRecu,
    ...(reponse ? [{ role: 'assistant' as const, content: reponse }] : []),
  ]

  await supabaseAdmin
    .from('whatsapp_conversations')
    .update({
      messages,
      last_wamid: messageSid,
      updated_at: new Date().toISOString(),
      ...(priseEnMain ? {} : { statut: 'a_prendre_en_charge', notifie_a_prendre_en_charge_at: null }),
    })
    .eq('tel', conversation.tel)

  if (reponse) await sendWhatsappMessage(conversation.tel, reponse)
}

// Bouton « Envoyer un message WhatsApp » d'une pub Facebook : Meta pré-remplit son propre
// message, sans notre « (réf. …) ». On le reconnaît à son texte (Sophietall, 2026-10-23).
const MESSAGE_PUB_META_RE = /en savoir plus (à|a) ce sujet|more info(rmation)? (on|about) this/i
// Nouvelle campagne Facebook (Sophietall, 2026-10-28) : « Bonjour, pourrais-je avoir plus
// d'informations ». Seulement sur un message court, pour ne pas capter « je veux plus d'infos
// sur la pilule » tapé par quelqu'un d'autre.
const MESSAGE_PUB_INFOS_RE = /(avoir|obtenir)\s+(plus|davantage)\s+d['’]?\s*info/i
const SOURCE_PUB_META = 'pub-fb'
// Celles qui tapent leur propre premier message au lieu de celui de Meta (« que faire pour
// avoir un bébé ») : même accompagnement, centré sur la sage-femme (Sophietall, 2026-10-23).
const DESIR_ENFANT_RE = /\b(avoir|faire|veux|voulons|vouloir|d[ée]sir)\s+(d'|un\s+|une\s+)?(b[ée]b[ée]|bb|enfant)|tomber enceinte|concevoir|fertilit|st[ée]rilit/i

async function enregistrerSource(conversation: ConversationRow, body: string): Promise<string> {
  const match = body.match(REF_SOURCE_RE)
  const viaPubMeta = !match && (MESSAGE_PUB_META_RE.test(body) || (body.length <= 120 && MESSAGE_PUB_INFOS_RE.test(body)))
  if (!match && !viaPubMeta) return body
  const texte = match ? body.replace(REF_SOURCE_RE, '').trim() || body : body

  if (!conversation.source) {
    const code = match ? match[1].toLowerCase() : SOURCE_PUB_META
    const campagne = /cycle/i.test(texte) ? 'cycle' : 'sage_femme'
    const { error } = await supabaseAdmin
      .from('whatsapp_conversations')
      .update({ source: code, campagne })
      .eq('tel', conversation.tel)
      .is('source', null)
    if (error) console.error('[whatsapp/webhook] échec enregistrement source', error)
    else conversation.source = code
  }
  return texte
}

// Réponse au message du jour du suivi (cron relancerSuivisDuJour, migration 070). Question
// fermée inventée par nous : interceptée ici plutôt que passée à Claude, qui ne sait rien
// de ce suivi. Au-delà de 3 jours, ou si le suivi a été attribué/annulé entre-temps, on
// laisse le message repartir normalement vers Claude.
async function traiterReponseSuiviDuJour(conversation: ConversationRow, body: string, messageSid: string): Promise<boolean> {
  const tel = conversation.tel
  const limite = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString()
  const { data: suivi } = await supabaseAdmin
    .from('suivis')
    .select('id')
    .eq('tel', tel)
    .eq('statut', 'a_attribuer')
    .is('patiente_disponible_at', null)
    .gte('patiente_relancee_at', limite)
    .order('patiente_relancee_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!suivi) {
    await supabaseAdmin.from('whatsapp_conversations').update({ verification_en_attente: null }).eq('tel', tel)
    return false
  }

  const pasDispo = /\b(non|pas dispo|pas disponible|occup[ée]e?|plus tard|demain)\b/i.test(body)
  const reponse = pasDispo
    ? "Pas de souci 💜 Écris-moi dès que tu es disponible, et je préviens l'équipe."
    : "Merci 💜 Je préviens l'équipe pour qu'une sage-femme te rappelle très vite."

  if (!pasDispo) {
    await supabaseAdmin.from('suivis').update({ patiente_disponible_at: new Date().toISOString() }).eq('id', suivi.id)
    const title = 'Suivi : patiente disponible'
    const texte = `Une patiente attend son suivi aujourd'hui (${tel}). Attribue-le à une sage-femme.`
    await Promise.all([
      sendPushToRoles(['coordinatrice'], { title, body: texte, url: '/coordination/suivi' }),
      sendPushToRoles(['admin'], { title, body: texte, url: '/admin/suivi' }),
    ])
  }

  await supabaseAdmin
    .from('whatsapp_conversations')
    .update({
      messages: [
        ...conversation.messages,
        { role: 'user' as const, content: body },
        { role: 'assistant' as const, content: reponse },
      ],
      last_wamid: messageSid,
      // Tant qu'elle n'est pas dispo, on garde le marqueur pour capter son prochain message.
      verification_en_attente: pasDispo ? 'suivi_du_jour' : null,
      updated_at: new Date().toISOString(),
    })
    .eq('tel', tel)

  await sendWhatsappMessage(tel, reponse)
  return true
}

async function terminerRegles(tel: string, dateFin: string): Promise<string> {
  const { data: cycle } = await supabaseAdmin
    .from('cycles_journal')
    .select('id, date_debut_regles')
    .eq('tel', tel)
    .lte('date_debut_regles', dateFin)
    .order('date_debut_regles', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (!cycle) return "Aucun début de règles enregistré avant cette date : demande-lui d'abord quand elles ont commencé (logger_cycle)."

  const debut = new Date(`${cycle.date_debut_regles}T00:00:00Z`).getTime()
  const fin = new Date(`${dateFin}T00:00:00Z`).getTime()
  const duree = Math.round((fin - debut) / 86_400_000) + 1
  // Au-delà de 10 jours, ce n'est probablement pas la fin de ces règles-là (erreur de date,
  // ou saignement anormal à orienter vers une sage-femme) : on n'enregistre pas.
  if (duree < 1 || duree > 10) {
    return `Durée calculée de ${duree} jour(s) depuis le début le ${cycle.date_debut_regles} : incohérent. Vérifie la date avec elle, et si ses règles durent vraiment plus de 10 jours, propose-lui d'en parler à une sage-femme.`
  }

  await supabaseAdmin.from('cycles_journal').update({ duree_regles_jours: duree }).eq('id', cycle.id)
  return `Fin des règles enregistrée : ${duree} jour(s) de règles (début le ${cycle.date_debut_regles}). Remercie-la simplement, sans refaire toute l'estimation.`
}

async function obtenirLienAbonnementCycle(
  tel: string,
  service: 'cycle_1_mois' | 'cycle_3_mois',
): Promise<{ paiementId: string; waveLaunchUrl: string; montant?: number }> {
  const [{ data: tarif }, { data: lien }] = await Promise.all([
    supabaseAdmin.from('config').select('valeur').eq('cle', `tarif_patiente_${service}`).maybeSingle(),
    supabaseAdmin.from('config').select('valeur').eq('cle', `wave_lien_${service}`).maybeSingle(),
  ])
  const momo = estNumeroCameroun(tel)
  if (!momo && !lien?.valeur) throw new Error('lien Wave abonnement manquant dans config')
  const montant = tarif ? parseInt(tarif.valeur, 10) : service === 'cycle_3_mois' ? 1200 : 500
  const lienPaiement = momo ? MOMO_MARQUEUR : (lien?.valeur as string)

  const { data: paiement, error } = await supabaseAdmin
    .from('paiements_patientes')
    .insert({ tel, service, montant, motif: momo ? '[MoMo Cameroun] Abonnement suivi du cycle' : 'Abonnement suivi du cycle', wave_launch_url: lienPaiement })
    .select('id')
    .single()
  if (error || !paiement) throw new Error(error?.message ?? 'création du paiement échouée')
  // S'assure qu'elle a bien une ligne d'abonnement à prolonger à la validation.
  const { statut } = await statutAbonnement(tel)
  if (statut === 'aucun') await assurerAbonnement(tel)
  return { paiementId: paiement.id, waveLaunchUrl: lienPaiement, montant }
}
