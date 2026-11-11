import type { VercelRequest, VercelResponse } from '@vercel/node'
import { supabaseAdmin } from '../_lib/supabaseAdmin'
import { notifyCcEtAdmin, sendPushToRoles, sendPushToUser } from '../_lib/pushNotifications'
import { extraireMotsCles } from '../_lib/motsCles'
import { sendWhatsappMessage, sendWhatsappMessageJournalise, normalizeWhatsappTel, toTwilioWhatsappAddress } from '../_lib/whatsapp'
import { obtenirEstimationCycle } from '../_lib/cycles'
import { dispatcherAutomatiquement } from '../_lib/dispatch'
import { traiterVeilleFacebook } from '../_lib/veilleFacebook'
import { verifierModelesApprouves, creerModelesManquants } from '../_lib/whatsappModeles'
import { traiterAbonnementsCycle, anonymiserInactifs, rappelsAutorises } from '../_lib/abonnementCycle'
import { runClaudeTurn, corrigerPhraseSageFemmeInterdite, retirerPromesseTransmission } from '../whatsapp/webhook'
import type Anthropic from '@anthropic-ai/sdk'
import { rattraperAvisDepuisTwilio, classerAvisPartageables } from '../_lib/avisPatientes'
import { purgerMediasAnciens, purgerVocauxEnvoyes } from '../_lib/mediasPatientes'
import { envoyerRelancesDouces } from '../_lib/relanceDouce'
import { demanderAccordsEnRetard, rattraperMessagesPostConsultation } from '../_lib/postConsultation'
import { envoyerSuivisOrientation, modeleApprouve, TEXTE_SUIVI_NOUVELLES } from '../_lib/retoursPatientes'
import { attribuerSuivisReserves } from '../_lib/suivisReserves'
import { envoyerRappelDispoDimanche, resumerJournee } from '../_lib/rappelDispoDimanche'
import { envoyerReleveHebdo } from '../_lib/releveHebdo'

// Appelé toutes les 5 minutes par un service de cron externe (cron-job.org — le plan
// Vercel Hobby limite les Cron Jobs natifs à une fois par jour, insuffisant pour des
// seuils de 15/30 min) — seule façon de notifier la coordinatrice/l'admin d'un délai
// dépassé même si personne n'a l'app ouverte (la logique de timeout existante,
// useGestionTimeouts côté client, ne tourne que si quelqu'un regarde l'app). Trois
// seuils, chacun avec sa propre colonne "déjà notifié" (migration 039) pour n'envoyer
// qu'une seule notification par demande et par seuil.

const QUINZE_MIN_MS = 15 * 60 * 1000
const TRENTE_MIN_MS = 30 * 60 * 1000

interface DemandeRow {
  id: string
  identifiant_unique: string
  sf_assignee_id: string | null
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Vercel Cron envoie un header Authorization: Bearer <CRON_SECRET> — protège contre un
  // appel public de cet endpoint (déclenchement arbitraire de notifications).
  const auth = req.headers.authorization
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    res.status(401).end()
    return
  }

  // Contrôle de santé (panne du VPS Supabase, 01/10/2026) : les tâches ci-dessous avalent
  // leurs erreurs de requête, si bien que le cron répondait 200 même serveur coupé et que
  // personne n'a été prévenu. Base injoignable → 503, ce qui déclenche l'alerte email
  // « échec d'exécution » de cron-job.org (le seul plan Hobby Vercel interdit une 13e fonction).
  const sante = await Promise.race([
    supabaseAdmin.from('config').select('cle').limit(1).then(({ error }) => error),
    new Promise<Error>((resolve) => setTimeout(() => resolve(new Error('délai dépassé')), 10_000)),
  ])
  if (sante) {
    console.error('[cron/check-delais] base Supabase injoignable', sante)
    res.status(503).json({ ok: false, en_panne: 'base de données' })
    return
  }

  const now = Date.now()
  const seuil15 = new Date(now - QUINZE_MIN_MS).toISOString()
  const seuil30 = new Date(now - TRENTE_MIN_MS).toISOString()

  try {
    await Promise.all([
      verifierSeuil({
        statuts: ['a_faire'],
        seuilIso: seuil15,
        colonneNotif: 'notifie_non_assignee_at',
        title: '🚨 Demande en attente',
        body: (id) => `${id} attend depuis plus de 15 min : personne ne l'a encore attribuée à une sage-femme.`,
      }),
      verifierSeuil({
        statuts: ['en_attente_sf'],
        seuilIso: seuil15,
        colonneNotif: 'notifie_sf_non_reponse_at',
        title: 'Délai dépassé',
        body: (id, sfNom) =>
          sfNom
            ? `La sage-femme ${sfNom} n'a pas encore accepté la demande ${id} depuis 15 minutes.`
            : `La sage-femme n'a pas répondu pour la demande ${id} depuis 15 minutes.`,
      }),
      verifierSeuil({
        statuts: ['en_attente_sf', 'accepte', 'timeout_sf'],
        seuilIso: seuil30,
        colonneNotif: 'notifie_en_cours_at',
        title: 'Délai dépassé',
        body: (id, sfNom) =>
          sfNom
            ? `La sage-femme ${sfNom} n'a pas encore finalisé la demande ${id} depuis plus de 30 minutes.`
            : `La demande ${id} est en cours depuis plus de 30 minutes.`,
      }),
      purgerConversationsWhatsapp(),
      notifierConversationsAPrendreEnCharge(),
      verifierPatientesSansNouvelles(seuil30),
      envoyerRappelsCycle(),
      envoyerRappelDisponibiliteMatin(),
      envoyerRappelDispoDimanche(),
      envoyerReleveHebdo(),
      verifierAttenteReponsePatiente(),
      rappelerAvantExpiration(),
      verifierTimeoutsDispatch(),
      rebroadcastDemandesAFaire(),
      traiterVeilleFacebook(),
      verifierModelesApprouves(),
      relancerSuivisDuJour(),
      attribuerSuivisReserves(),
      traiterAbonnementsCycle(),
      anonymiserInactifs(),
      reprendreConversationsSansReponse(),
      rattraperAvisDepuisTwilio(),
      classerAvisPartageables(),
      purgerMediasAnciens(),
      purgerVocauxEnvoyes(),
      envoyerRelancesDouces(),
      demanderAccordsEnRetard(),
      rattraperMessagesPostConsultation(),
      envoyerSuivisOrientation(),
      creerModelesManquants(),
    ])
    res.status(200).json({ ok: true })
  } catch (err) {
    console.error('[cron/check-delais] échec', err)
    res.status(500).json({ ok: false })
  }
}

// Reprise des messages restés sans réponse (Sophietall, 2026-10-08, panne de crédit Claude) :
// si le bot n'a pas pu répondre (crédit épuisé, fonction coupée, erreur Claude...), le
// message de la patiente reste en dernier dans l'historique. On relance alors le bot sur
// cette conversation, avec des excuses si l'attente a dépassé 1 h. Au-delà de 24 h,
// WhatsApp interdit tout message libre (fenêtre de service) : ces conversations sont ignorées.
const REPRISE_DELAI_MIN_MS = 3 * 60 * 1000          // laisse le webhook finir son propre tour
const REPRISE_FENETRE_MS = 23.5 * 60 * 60 * 1000    // marge sous la limite WhatsApp de 24 h
const REPRISE_EXCUSES_MS = 60 * 60 * 1000
const REPRISE_MAX_PAR_PASSAGE = 3                   // ~10 s par réponse Claude, limite 60 s
const MESSAGE_EXCUSES = "Pardon pour le retard 🙏 On a eu un petit souci technique de notre côté, mais je suis là maintenant."

async function reprendreConversationsSansReponse(): Promise<void> {
  const maintenant = Date.now()
  const { data, error } = await supabaseAdmin
    .from('whatsapp_conversations')
    .select('tel, messages, demande_id, paiement_patiente_id, numero_confirmation_demandee, statut, verification_en_attente, updated_at')
    .in('statut', ['bot', 'a_prendre_en_charge', 'terminee'])
    .is('verification_en_attente', null)
    .lte('updated_at', new Date(maintenant - REPRISE_DELAI_MIN_MS).toISOString())
    .gte('updated_at', new Date(maintenant - REPRISE_FENETRE_MS).toISOString())
    .order('updated_at', { ascending: true })

  if (error || !data) {
    if (error) console.error('[cron/check-delais] échec requête reprendreConversationsSansReponse', error)
    return
  }

  const enAttente = data.filter(c => {
    const dernier = (c.messages as WhatsappConversationRow['messages'])?.at(-1)
    return dernier?.role === 'user' && typeof dernier.content === 'string'
  })

  for (const conv of enAttente.slice(0, REPRISE_MAX_PAR_PASSAGE)) {
    // Verrou : on ne prend la conversation que si personne ne l'a touchée entre-temps (nouveau
    // message de la patiente traité par le webhook, ou autre passage du cron).
    const { data: prise } = await supabaseAdmin
      .from('whatsapp_conversations')
      .update({ updated_at: new Date().toISOString() })
      .eq('tel', conv.tel)
      .eq('updated_at', conv.updated_at)
      .select('tel')
    if (!prise?.length) continue

    try {
      // updated_at = heure du DERNIER message ; si la patiente a réécrit plusieurs fois sans
      // réponse, elle attend depuis plus longtemps que ça → excuses dans tous les cas.
      const messagesConv = conv.messages as WhatsappConversationRow['messages']
      let nbSansReponse = 0
      for (let i = messagesConv.length - 1; i >= 0 && messagesConv[i].role === 'user' && typeof messagesConv[i].content === 'string'; i--) nbSansReponse++
      const attenteMs = nbSansReponse > 1
        ? Math.max(REPRISE_EXCUSES_MS + 1, maintenant - new Date(conv.updated_at).getTime())
        : maintenant - new Date(conv.updated_at).getTime()
      const { replyText, updatedMessages, createdDemandeId, createdPaiementId, numeroConfirmationDemandee, avisTransmis } = await runClaudeTurn(
        conv.messages as Anthropic.MessageParam[],
        conv.tel,
        conv.demande_id,
        conv.paiement_patiente_id,
        conv.numero_confirmation_demandee,
      )
      const reponse = await corrigerPhraseSageFemmeInterdite(retirerPromesseTransmission(avisTransmis, replyText), conv.tel)
      const texte = attenteMs > REPRISE_EXCUSES_MS ? `${MESSAGE_EXCUSES}\n\n${reponse}` : reponse
      // L'historique garde le même texte que celui réellement envoyé à la patiente.
      if (attenteMs > REPRISE_EXCUSES_MS) {
        const dernier = updatedMessages.at(-1)
        if (dernier?.role === 'assistant' && Array.isArray(dernier.content)) {
          const bloc = dernier.content.find((b): b is Anthropic.TextBlockParam => b.type === 'text')
          if (bloc) bloc.text = `${MESSAGE_EXCUSES}\n\n${bloc.text}`
        }
      }
      const nouveauStatut = createdDemandeId ? 'a_prendre_en_charge' : conv.statut === 'terminee' ? 'bot' : conv.statut
      await supabaseAdmin
        .from('whatsapp_conversations')
        .update({
          messages: updatedMessages,
          demande_id: createdDemandeId ?? conv.demande_id,
          paiement_patiente_id: createdPaiementId ?? conv.paiement_patiente_id,
          numero_confirmation_demandee: numeroConfirmationDemandee,
          statut: nouveauStatut,
          notifie_a_prendre_en_charge_at: nouveauStatut === conv.statut ? undefined : null,
          updated_at: new Date().toISOString(),
        })
        .eq('tel', conv.tel)
      await sendWhatsappMessage(conv.tel, texte)
      console.log('[cron/check-delais] conversation reprise', { tel: conv.tel, attenteMin: Math.round(attenteMs / 60000) })
    } catch (err) {
      console.error('[cron/check-delais] échec reprise conversation', { tel: conv.tel }, err)
    }
  }
}

interface WhatsappConversationRow {
  tel: string
  messages: Array<{ role: 'user' | 'assistant'; content: string | Array<{ type: string; text?: string }> }>
  demande_id: string | null
  statut: string
  created_at: string
  updated_at: string
}

function texteMessage(m: WhatsappConversationRow['messages'][number]): string {
  if (typeof m.content === 'string') return m.content
  return m.content.filter(b => b.type === 'text' && b.text).map(b => b.text).join(' ')
}

// La relance du lien de paiement non payé (2026-11-01) est remplacée par la relance douce
// « Alors, tu vas mieux ? » (api/_lib/relanceDouce.ts, Sophietall, 2026-11-02).

// Rétention des conversations WhatsApp (Sophietall, 2026-08-16) : archive les stats
// anonymisées (dont les mots-clés des messages patiente, pour le nuage de mots de
// l'écran admin) puis supprime les conversations brutes plus vieilles que
// config.whatsapp_retention_days (5 jours par défaut). Fait en TypeScript (pas en SQL)
// pour pouvoir calculer les mots-clés avec la même logique que le client
// (src/lib/motsCles.ts). Réutilise ce cron existant (déjà appelé toutes les 5 min par
// cron-job.org) plutôt que d'en configurer un nouveau côté externe.
async function purgerConversationsWhatsapp(): Promise<void> {
  const { data: config } = await supabaseAdmin
    .from('config')
    .select('valeur')
    .eq('cle', 'whatsapp_retention_days')
    .maybeSingle()
  const retentionDays = config?.valeur ? parseInt(config.valeur, 10) : 5
  const seuil = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString()

  const { data: aPurger, error } = await supabaseAdmin
    .from('whatsapp_conversations')
    .select('tel, messages, demande_id, statut, created_at, updated_at')
    .lt('updated_at', seuil)

  if (error) {
    console.error('[cron/check-delais] échec lecture whatsapp_conversations à purger', error)
    return
  }
  if (!aPurger || aPurger.length === 0) return

  const rows = aPurger as unknown as WhatsappConversationRow[]

  const archives = rows.map(row => ({
    nb_messages: row.messages.length,
    demande_id: row.demande_id,
    statut_final: row.statut,
    conversation_debut: row.created_at,
    conversation_fin: row.updated_at,
    mots_cles: extraireMotsCles(row.messages.filter(m => m.role === 'user').map(texteMessage)),
  }))

  const { error: archiveError } = await supabaseAdmin.from('whatsapp_conversations_archive').insert(archives)
  if (archiveError) {
    console.error('[cron/check-delais] échec archivage whatsapp_conversations', archiveError)
    return // on ne supprime pas si l'archivage a échoué
  }

  const { error: deleteError } = await supabaseAdmin
    .from('whatsapp_conversations')
    .delete()
    .in('tel', rows.map(r => r.tel))
  if (deleteError) console.error('[cron/check-delais] échec suppression whatsapp_conversations', deleteError)
}

const SEUIL_A_PRENDRE_EN_CHARGE_MS = 15 * 60 * 1000

// Notifie CC/admin quand une conversation attend une prise en main depuis 15 min sans
// action — sans ça, le statut "à prendre en charge" n'était visible qu'en ouvrant
// l'écran (trouvé lors de la revue du 2026-08-16). Un seul envoi par conversation tant
// qu'elle reste dans cet état (notifie_a_prendre_en_charge_at), comme les seuils sur
// `demandes` ci-dessus.
async function notifierConversationsAPrendreEnCharge(): Promise<void> {
  const seuil = new Date(Date.now() - SEUIL_A_PRENDRE_EN_CHARGE_MS).toISOString()

  const { data, error } = await supabaseAdmin
    .from('whatsapp_conversations')
    .select('tel, demande:demandes(statut)')
    .eq('statut', 'a_prendre_en_charge')
    .lte('updated_at', seuil)
    .is('notifie_a_prendre_en_charge_at', null)

  if (error || !data || data.length === 0) return

  // Une demande déjà dans le circuit des sages-femmes a ses propres alertes (« Demande en
  // attente », délai SF…) : on ne double pas avec celle-ci (2026-10-22, alertes jugées
  // confuses). Restent les vocaux/photos, « la SF ne m'a pas appelée », etc.
  const statutDemande = (d: unknown) => ((Array.isArray(d) ? d[0] : d) as { statut?: string } | null)?.statut
  const aSignaler = data.filter(c => !['a_faire', 'en_attente_sf', 'accepte'].includes(statutDemande(c.demande) ?? ''))

  if (aSignaler.length > 0) {
    const une = aSignaler.length === 1
    const title = '💬 Conversation à reprendre'
    const body = une
      ? 'Une conversation attend une personne depuis plus de 15 minutes. Ouvre-la : la raison et quoi faire sont indiqués.'
      : `${aSignaler.length} conversations attendent une personne depuis plus de 15 minutes. Commence par « À traiter maintenant ».`
    const chemin = une ? `whatsapp?tel=${encodeURIComponent(aSignaler[0].tel as string)}` : 'whatsapp'
    await Promise.all([
      sendPushToRoles(['coordinatrice'], { title, body, url: `/coordination/${chemin}` }),
      sendPushToRoles(['admin'], { title, body, url: `/admin/${chemin}` }),
    ])
  }

  await supabaseAdmin
    .from('whatsapp_conversations')
    .update({ notifie_a_prendre_en_charge_at: new Date().toISOString() })
    .in('tel', data.map(d => d.tel))
}

interface TeleconseilAccepteRow {
  demande_id: string
  heure_action: string
  demande: { tel: string; canal: string; statut: string; notifie_verif_patiente_at: string | null } | null
}

// Relance la PATIENTE (pas seulement CC/admin, voir verifierSeuil ci-dessous) quand une
// sage-femme a accepté depuis plus de 30 min sans que la consultation soit finalisée —
// demandé par Sophietall le 2026-08-21 : une patiente qui n'a jamais reçu l'appel doit
// pouvoir le signaler elle-même. Sa réponse est captée par
// api/whatsapp/webhook.ts::traiterReponseVerification, jamais par le bot conversationnel.
async function verifierPatientesSansNouvelles(seuilIso: string): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from('teleconseils')
    .select('demande_id, heure_action, demande:demandes(tel, canal, statut, notifie_verif_patiente_at)')
    .eq('action_sf', 'accepte')
    .lte('heure_action', seuilIso)

  if (error || !data) {
    if (error) console.error('[cron/check-delais] échec requête verifierPatientesSansNouvelles', error)
    return
  }

  for (const row of data as unknown as TeleconseilAccepteRow[]) {
    const demande = row.demande
    if (!demande || demande.canal !== 'whatsapp') continue
    if (demande.statut !== 'accepte') continue // déjà finalisée ou réattribuée entretemps
    if (demande.notifie_verif_patiente_at) continue // déjà relancée pour cette demande

    await sendWhatsappMessageJournalise(
      demande.tel,
      "Coucou 💜 As-tu pu échanger avec la sage-femme ? Réponds juste oui ou non.",
      { cle: 'verif_sf_contactee' },
    )

    await supabaseAdmin
      .from('whatsapp_conversations')
      .update({ verification_en_attente: 'sf_contactee' })
      .eq('tel', demande.tel)

    await supabaseAdmin
      .from('demandes')
      .update({ notifie_verif_patiente_at: new Date().toISOString() })
      .eq('id', row.demande_id)
  }
}

// Horaires d'ouverture Amanii réels : 8h-23h (voir api/_lib/systemPrompt.ts) — même
// correction que côté coordination (DispatchPanel.tsx, AttribuerSuiviPanel.tsx,
// DisponibilitesPage.tsx) où "soir" s'arrêtait à tort à 20h (Sophietall, 2026-09-17).
// 7h30-8h30 : la question arrive avant le début du créneau du matin (8h).
const DEBUT_RAPPEL_MATIN_MIN = 7 * 60 + 30 // Abidjan = UTC+0, pas de conversion de fuseau nécessaire

interface DisponibiliteRow {
  sf_id: string
  creneau: string
}

// Rappel matinal de disponibilité (Sophietall, 2026-09-17, avant le lancement du chatbot) :
// chaque SF ayant déclaré au moins un créneau aujourd'hui reçoit un rappel de ses créneaux
// du jour. Depuis le 2026-10-19, c'est une vraie confirmation : notification (jamais de
// WhatsApp aux sages) avec les boutons « Oui, je confirme » / « Non, je change » ; « je
// change » ouvre l'appli sur « Ce matin seulement » / « Pas dispo aujourd'hui », qui met les
// créneaux à jour (src/features/sf/components/ConfirmationDispo.tsx). Dédupliqué par jour via
// rappels_disponibilite_envoyes (migration 059), réservé AVANT l'envoi pour qu'un passage
// concurrent du cron n'envoie pas deux fois.
async function envoyerRappelDisponibiliteMatin(): Promise<void> {
  const maintenant = new Date()
  const minutes = maintenant.getUTCHours() * 60 + maintenant.getUTCMinutes()
  if (minutes < DEBUT_RAPPEL_MATIN_MIN || minutes >= DEBUT_RAPPEL_MATIN_MIN + 60) return

  const aujourdHui = maintenant.toISOString().slice(0, 10)

  const { data, error } = await supabaseAdmin
    .from('disponibilites')
    .select('sf_id, creneau')
    .eq('date', aujourdHui)
  if (error || !data || data.length === 0) {
    if (error) console.error('[cron/check-delais] échec lecture disponibilites du jour', error)
    return
  }

  const creneauxParSf = new Map<string, string[]>()
  for (const row of data as DisponibiliteRow[]) {
    const creneaux = creneauxParSf.get(row.sf_id) ?? []
    creneaux.push(row.creneau)
    creneauxParSf.set(row.sf_id, creneaux)
  }

  for (const [sfId, creneaux] of creneauxParSf) {
    const { error: deja } = await supabaseAdmin
      .from('rappels_disponibilite_envoyes')
      .insert({ sf_id: sfId, date: aujourdHui })
    if (deja) continue // déjà envoyé aujourd'hui

    await sendPushToUser(sfId, {
      title: 'Ta dispo du jour',
      body: `Bonjour ma sage 💜 Aujourd'hui tu es dispo ${resumerJournee(creneaux)}. Tu confirmes ?`,
      url: '/sf/profil?confirmer=jour',
      actions: [
        { action: 'oui', title: 'Oui, je confirme', url: '/sf/profil?confirmer=jour&reponse=oui' },
        { action: 'changer', title: 'Non, je change', url: '/sf/profil?confirmer=jour' },
      ],
    })
  }
}

// Contenu des cinq messages encore "☐ à valider" par la sage-femme référente (voir
// amanii-contenu-medical-v1.md section F : F1 fenêtre de fertilité, F2 J-3, F3 jour J,
// F4 pendant les règles, F5 phase folliculaire ; et l'artifact "Le compagnon de cycle —
// flow & sources", 2026-08-24) — n'envoie jamais rien tant que CYCLE_RAPPELS_PROACTIFS_ACTIFS
// n'est pas explicitement activé sur Vercel, exactement comme FREEMIUM_PAIEMENT_ACTIF pour
// le paiement Wave (api/whatsapp/webhook.ts). Flipper ce flag est un choix de contenu, pas
// technique — à faire seulement après le retour de la sage-femme référente. F4/F5 ajoutés
// le 2026-08-29 (passage à un message par phase, façon compagnon Flo) : même statut
// provisoire que F1/F2/F3, la SF peut encore rejeter F5 pour retomber à 4 messages/cycle.
const CYCLE_RAPPELS_PROACTIFS_ACTIFS = process.env.CYCLE_RAPPELS_PROACTIFS_ACTIFS === 'true'

export type TypeRappelCycle =
  | 'fenetre_fertilite'
  | 'j_moins_3'
  | 'jour_j'
  | 'pendant_regles'
  | 'phase_folliculaire' // plus envoyé depuis le 2026-09-24, remplacé par fin_regles
  | 'fin_regles'

// Exporté pour l'endpoint jetable api/whatsapp/test-cycle-sim.ts (envoi des 5 messages à
// la suite pour relire le rythme d'un cycle) — source de vérité unique, pas de recopie.
// Mécanique STOP demandée par les deux relectures de validation (2026-09-19) : chaque
// message proactif rappelle qu'on peut l'arrêter — une patiente qui répond "stop" ou
// équivalent est prise en charge par gerer_rappels_cycle (voir systemPrompt.ts § Étape
// 1ter), pas par ce cron.
const MENTION_STOP = '\n\nDis STOP à tout moment si tu veux que j\'arrête ces messages.'

// Textes simplifiés et validés par Sophietall le 2026-09-24 (plus de jargon « estimation »,
// « méthode du calendrier »… ; pas de bouillotte ni de bouteille d'eau chaude, peu courantes
// ou dangereuses) — identiques aux modèles Meta cycle_* (api/_lib/whatsappModeles.ts).
export const MESSAGES_RAPPEL_CYCLE: Record<TypeRappelCycle, string> = {
  fenetre_fertilite:
    "Tu entres dans ta période fertile 🌸 C'est le moment du cycle où une grossesse est le plus possible. Tu peux sentir une petite gêne dans le bas-ventre ou avoir des pertes plus abondantes, c'est normal. Tu veux éviter ou chercher une grossesse ? Une sage-femme peut t'accompagner 💜" + MENTION_STOP,
  j_moins_3:
    "Tes règles devraient arriver dans environ 3 jours 💜 Tu peux avoir les seins sensibles, le ventre gonflé, un peu de fatigue ou d'énervement, c'est normal avant les règles. Si c'est difficile à vivre, une sage-femme peut t'aider." + MENTION_STOP,
  jour_j:
    "Tes règles sont prévues aujourd'hui 💜 Elles ont commencé ? Dis-moi la date, et préviens-moi aussi quand elles sont finies, comme ça ton suivi reste juste. Si elles ont du retard et que ça t'inquiète, une sage-femme peut en parler avec toi." + MENTION_STOP,
  pendant_regles:
    "Tes règles sont là 💜 Si tu as mal, pose un linge chaud sur ton bas-ventre, bois quelque chose de chaud et repose-toi un peu. Si la douleur t'empêche de faire tes activités, ce n'est pas normal de souffrir comme ça : une sage-femme peut t'aider. Change de protection toutes les 4 à 6 heures, et préviens-moi quand elles sont finies." + MENTION_STOP,
  fin_regles:
    "Tes règles sont finies ? 💜 Dis-moi juste le jour où elles se sont arrêtées, comme ça je connais mieux ton cycle. Si tu as remarqué quelque chose d'inhabituel (douleurs, saignements entre les règles, pertes bizarres), tu peux m'en parler ou en parler à une sage-femme." + MENTION_STOP,
  phase_folliculaire:
    "Tu es dans la phase qui suit tes règles : souvent l'énergie remonte et les symptômes se calment. Rien de spécial à surveiller ici — mais si tu remarques quelque chose d'inhabituel (pertes, douleurs, saignement entre les règles), tu peux me le dire ou en parler à une sage-femme." + MENTION_STOP,
}

// Modèles WhatsApp approuvés par Meta correspondant à chaque rappel (voir sendWhatsappMessage).
const MODELES_RAPPEL_CYCLE: Record<TypeRappelCycle, string> = {
  fenetre_fertilite: 'cycle_fertilite',
  j_moins_3: 'cycle_j_moins_3',
  jour_j: 'cycle_jour_j',
  pendant_regles: 'cycle_pendant_regles',
  fin_regles: 'cycle_fin_regles',
  phase_folliculaire: 'cycle_fin_regles', // plus envoyé
}

// Suivi recommandé par la sage-femme (Sophietall, 2026-09-24, migration 070) : le matin de
// la date suggérée, on écrit à la patiente pour savoir si elle est disponible ; sa réponse
// est interceptée par le bot (webhook.ts, 'suivi_du_jour') et prévient la coordinatrice.
// Seulement les suivis encore à attribuer (si la coordinatrice l'a déjà attribué, la
// sage-femme appelle et la patiente reçoit déjà le modèle suivi_sf_confirmee), et jamais
// pour un suivi en retard de plus de 2 jours (rattrapage d'un backlog ancien).
async function relancerSuivisDuJour(): Promise<void> {
  const heure = new Date().getUTCHours() // Abidjan = UTC+0
  if (heure < 9 || heure >= 20) return

  const aujourdHui = new Date().toISOString().slice(0, 10)
  const { data, error } = await supabaseAdmin
    .from('suivis')
    .select('id, tel')
    .eq('statut', 'a_attribuer')
    .is('patiente_relancee_at', null)
    // Jamais de suivi sans son accord (Sophietall, 2026-11-08 : « non, pas de suivi sans son
    // accord ») : elle doit avoir répondu Oui à la question posée après la consultation.
    .eq('accord_patiente', true)
    .lte('date_suivi_suggeree', aujourdHui)
    .gte('date_suivi_suggeree', addJoursIso(aujourdHui, -2))
  if (error || !data) {
    if (error) console.error('[cron/check-delais] échec lecture suivis du jour', error)
    return
  }

  // Suivi par écrit (Sophietall, 2026-11-02) dès que le modèle Meta est validé ; d'ici là,
  // l'ancien message « tu es disponible pour qu'une sage-femme te rappelle ? ».
  const suiviEcrit = await modeleApprouve('suivi_nouvelles')

  for (const suivi of data as { id: string; tel: string }[]) {
    // Uniquement les patientes qui nous ont déjà écrit sur WhatsApp. Rapprochement sur les
    // 8 derniers chiffres (Sophietall, 2026-11-05) : le numéro saisi par la sage-femme
    // (« 07 08 … », « +225… ») ne s'écrit pas toujours comme celui de WhatsApp, et le suivi
    // était alors sauté sans rien dire.
    const fin = suivi.tel.replace(/\D/g, '').slice(-8)
    if (fin.length < 8) {
      console.warn('[cron/check-delais] suivi du jour : numéro incomplet', suivi.id)
      continue
    }
    const { data: proches } = await supabaseAdmin
      .from('whatsapp_conversations')
      .select('tel')
      .ilike('tel', `%${fin}`)
      .order('updated_at', { ascending: false })
      .limit(1)
    // Pas encore de conversation (Sophietall, 2026-11-06 : 13 suivis sur 16 n'étaient jamais
    // envoyés car la patiente n'avait jamais écrit au bot — « je veux que tout parte comme
    // prévu »). Le modèle Meta permet d'écrire en premier : on crée la conversation pour que
    // le message et sa réponse soient visibles dans Conversations WhatsApp.
    let telWhatsapp = (proches?.[0]?.tel as string | undefined) ?? null
    if (!telWhatsapp) {
      if (!suiviEcrit) {
        console.info('[cron/check-delais] suivi du jour : pas de conversation et pas de modèle validé', suivi.id)
        continue
      }
      const cle = normalizeWhatsappTel(toTwilioWhatsappAddress(suivi.tel))
      const { error: errCreation } = await supabaseAdmin.from('whatsapp_conversations').insert({ tel: cle })
      if (errCreation) {
        console.error('[cron/check-delais] suivi du jour : création de conversation impossible', suivi.id, errCreation)
        continue
      }
      telWhatsapp = cle
    }

    if (suiviEcrit) {
      const { data: reserve } = await supabaseAdmin
        .from('suivis')
        .update({ patiente_relancee_at: new Date().toISOString(), nouvelles_demandees_at: new Date().toISOString() })
        .eq('id', suivi.id)
        .is('patiente_relancee_at', null)
        .select('id')
      if (!reserve || reserve.length === 0) continue
      try {
        await sendWhatsappMessageJournalise(telWhatsapp, TEXTE_SUIVI_NOUVELLES, { cle: 'suivi_nouvelles' })
      } catch (err) {
        console.error('[cron/check-delais] échec suivi écrit', suivi.id, err)
        await supabaseAdmin.from('suivis').update({ patiente_relancee_at: null, nouvelles_demandees_at: null }).eq('id', suivi.id)
      }
      continue
    }

    try {
      await sendWhatsappMessageJournalise(
        telWhatsapp,
        "Coucou 💜 C'est Amanii. Comme convenu avec la sage-femme lors de ta dernière consultation, c'est le moment de refaire le point. Tu es disponible pour qu'une sage-femme te rappelle ? Réponds-moi ici.",
        { cle: 'rappel_suivi' },
      )
    } catch (err) {
      console.error('[cron/check-delais] échec message suivi du jour', suivi.id, err)
      continue
    }
    await supabaseAdmin.from('suivis').update({ patiente_relancee_at: new Date().toISOString() }).eq('id', suivi.id)
    await supabaseAdmin
      .from('whatsapp_conversations')
      .update({ verification_en_attente: 'suivi_du_jour', statut: 'bot' })
      .eq('tel', telWhatsapp)
  }
}

function addJoursIso(dateIso: string, jours: number): string {
  const d = new Date(`${dateIso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + jours)
  return d.toISOString().slice(0, 10)
}

// Un seul envoi par patiente et par cycle estimé (dédup via cycles_rappels_envoyes,
// clé unique tel+type+date_reference) — le cron tourne toutes les 5 minutes, sans ça
// chaque rappel partirait des dizaines de fois le jour où sa condition est vraie.
async function envoyerRappelSiPasDejaEnvoye(
  tel: string,
  type: TypeRappelCycle,
  dateReference: string,
): Promise<void> {
  const { data: dejaEnvoye } = await supabaseAdmin
    .from('cycles_rappels_envoyes')
    .select('id')
    .eq('tel', tel)
    .eq('type_rappel', type)
    .eq('date_reference', dateReference)
    .maybeSingle()
  if (dejaEnvoye) return

  await sendWhatsappMessageJournalise(tel, MESSAGES_RAPPEL_CYCLE[type], { cle: MODELES_RAPPEL_CYCLE[type] })
  await supabaseAdmin
    .from('cycles_rappels_envoyes')
    .insert({ tel, type_rappel: type, date_reference: dateReference })
}

// Rappels proactifs du suivi du cycle (F1 fenêtre de fertilité, F2 J-3, F3 jour J) — voir
// api/_lib/cycles.ts pour le calcul de l'estimation. Volume attendu très faible en
// septembre (produit gratuit, sur demande explicite seulement), donc une requête par
// patiente suivie plutôt qu'une optimisation prématurée.
async function envoyerRappelsCycle(): Promise<void> {
  if (!CYCLE_RAPPELS_PROACTIFS_ACTIFS) return
  // Jamais la nuit (Sophietall, 2026-11-05 : les rappels partaient à minuit, au premier
  // passage du jour). Même plage que les suivis : 9h-20h, heure d'Abidjan = UTC+0. Le rappel
  // du jour part au premier passage après 9h (les conditions portent sur la date du jour).
  const heure = new Date().getUTCHours()
  if (heure < 9 || heure >= 20) return

  // rappels_actives : consentement demandé à l'accueil du suivi (systemPrompt.ts § Étape
  // 1ter, question 9) — n'envoie que si elle a explicitement dit oui (true). null (jamais
  // demandé, ex. compte créé avant cette question) ou false (a dit non) => on ignore.
  const { data, error } = await supabaseAdmin
    .from('cycles_journal')
    .select('tel, rappels_actives, created_at')
    .order('created_at', { ascending: false })
  if (error || !data) {
    if (error) console.error('[cron/check-delais] échec lecture tels cycles_journal', error)
    return
  }

  const rows = data as { tel: string; rappels_actives: boolean | null }[]
  const consentementParTel = new Map<string, boolean>()
  for (const row of rows) {
    if (!consentementParTel.has(row.tel) && row.rappels_actives != null) {
      consentementParTel.set(row.tel, row.rappels_actives)
    }
  }
  const tels = Array.from(consentementParTel.entries())
    .filter(([, consentement]) => consentement === true)
    .map(([tel]) => tel)
  const aujourdHui = new Date().toISOString().slice(0, 10)

  for (const tel of tels) {
    // Abonnement en pause (migration 072) : plus de rappels tant qu'elle n'a pas réactivé.
    if (!(await rappelsAutorises(tel))) continue
    const estimation = await obtenirEstimationCycle(tel)
    if (!estimation) continue

    // F4 — pendant les règles, à J2 (lendemain de la date de début loggée). Rattaché au
    // début de règles en cours, pas à la date estimée : c'est un événement déjà survenu.
    if (aujourdHui === addJoursIso(estimation.dernierDebutRegles, 1)) {
      await envoyerRappelSiPasDejaEnvoye(tel, 'pendant_regles', estimation.dernierDebutRegles)
    }
    // Fin des règles (remplace F5 le 2026-09-24) : le lendemain du dernier jour prévu
    // d'après la durée habituelle donnée par la patiente — on lui demande si elles sont
    // finies, sa réponse affine la durée (outil terminer_regles du bot).
    if (aujourdHui === addJoursIso(estimation.dernierDebutRegles, estimation.dureeReglesMoyenneJours)) {
      await envoyerRappelSiPasDejaEnvoye(tel, 'fin_regles', estimation.dernierDebutRegles)
    }
    if (aujourdHui === estimation.fenetreFertiliteDebut) {
      await envoyerRappelSiPasDejaEnvoye(tel, 'fenetre_fertilite', estimation.prochaineDateEstimee)
    }
    if (aujourdHui === addJoursIso(estimation.prochaineDateEstimee, -3)) {
      await envoyerRappelSiPasDejaEnvoye(tel, 'j_moins_3', estimation.prochaineDateEstimee)
    }
    if (aujourdHui === estimation.prochaineDateEstimee && estimation.dernierDebutRegles !== aujourdHui) {
      await envoyerRappelSiPasDejaEnvoye(tel, 'jour_j', estimation.prochaineDateEstimee)
    }
  }
}

// Libère vers la file générale les demandes dont la fenêtre de 15 min (signaler_patiente_ne_repond_pas,
// migration 061) a expiré sans réponse de la patiente — le cas "elle a répondu à temps" est
// déjà traité immédiatement dans webhook.ts::traiterReponsePatienteRelanceSf (qui vide
// attente_reponse_patiente_jusqua), donc ce qui reste ici à l'échéance n'a reçu aucune
// réponse. `.eq('statut', 'accepte')` sur l'update, pas seulement la lecture, pour ne rien
// écraser si elle a répondu entre les deux (fenêtre de course de quelques secondes max, le
// cron tournant toutes les 5 min).
async function verifierAttenteReponsePatiente(): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from('demandes')
    .select('id')
    .not('attente_reponse_patiente_jusqua', 'is', null)
    .lte('attente_reponse_patiente_jusqua', new Date().toISOString())
    .eq('statut', 'accepte')

  if (error || !data || data.length === 0) {
    if (error) console.error('[cron/check-delais] échec lecture demandes en attente réponse patiente', error)
    return
  }

  for (const demande of data as { id: string }[]) {
    await supabaseAdmin
      .from('demandes')
      .update({
        statut: 'a_faire',
        sf_assignee_id: null,
        attente_reponse_patiente_jusqua: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', demande.id)
      .eq('statut', 'accepte')
  }
}

// Rappel avant expiration (Sophietall, 2026-10-13) : une SF qui n'a pas encore accepté
// reçoit une notification quand il reste quelques minutes. Le cron tourne toutes les
// 5 min, d'où une fenêtre de 7 min (rappel reçu entre ~7 et ~2 min avant la fin).
// L'UPDATE conditionnel sur rappel_expiration_at garantit un seul envoi par téléconseil.
const FENETRE_RAPPEL_EXPIRATION_MS = 7 * 60 * 1000

async function rappelerAvantExpiration(): Promise<void> {
  const maintenant = new Date()
  const { data, error } = await supabaseAdmin
    .from('teleconseils')
    .select('id, sf_id')
    .eq('statut', 'en_attente_sf')
    .is('rappel_expiration_at', null)
    .gt('heure_expiration', maintenant.toISOString())
    .lte('heure_expiration', new Date(maintenant.getTime() + FENETRE_RAPPEL_EXPIRATION_MS).toISOString())

  if (error || !data || data.length === 0) {
    if (error) console.error('[cron/check-delais] échec lecture rappels avant expiration', error)
    return
  }

  for (const tc of data as { id: string; sf_id: string }[]) {
    const { data: marque } = await supabaseAdmin
      .from('teleconseils')
      .update({ rappel_expiration_at: maintenant.toISOString() })
      .eq('id', tc.id)
      .is('rappel_expiration_at', null)
      .eq('statut', 'en_attente_sf')
      .select('id')
    if (!marque || marque.length === 0) continue
    await sendPushToUser(tc.sf_id, {
      title: 'Demande en attente',
      body: 'Coucou ma sage 💜 Une demande t\'attend encore, il reste quelques minutes pour l\'accepter.',
      url: `/sf/teleconseils?teleconseil=${tc.id}`,
    })
  }
}

// Détection serveur des expirations de dispatch (Sophietall, 2026-09-19) : jusqu'ici,
// seul useGestionTimeouts.ts (client, coordination) marquait un téléconseil expiré en
// 'timeout_sf' — s'il n'y avait jamais eu personne sur le tableau de bord pendant la
// fenêtre de 15 min, l'expiration n'était jamais détectée et la demande restait bloquée
// indéfiniment. Nécessaire pour le dispatch automatique (rebroadcastDemandesAFaire
// ci-dessous) : sans lui, une demande diffusée à des SF qui ne répondent jamais ne
// repasserait jamais "à faire" pour être rediffusée.
async function verifierTimeoutsDispatch(): Promise<void> {
  const { data: expires, error } = await supabaseAdmin
    .from('teleconseils')
    .select('id, demande_id')
    .eq('statut', 'en_attente_sf')
    .lt('heure_expiration', new Date().toISOString())

  if (error || !expires || expires.length === 0) {
    if (error) console.error('[cron/check-delais] échec lecture teleconseils expirés', error)
    return
  }

  for (const tc of expires as { id: string; demande_id: string }[]) {
    await supabaseAdmin
      .from('teleconseils')
      .update({ statut: 'timeout_sf', action_sf: 'timeout', heure_action: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', tc.id)
      .eq('statut', 'en_attente_sf')
  }

  // Si plus aucune candidate n'est en attente pour une demande, elle repart "à faire"
  // pour que rebroadcastDemandesAFaire la rediffuse au prochain passage.
  const demandeIds = [...new Set((expires as { demande_id: string }[]).map(e => e.demande_id))]
  for (const demandeId of demandeIds) {
    const { count } = await supabaseAdmin
      .from('teleconseils')
      .select('id', { count: 'exact', head: true })
      .eq('demande_id', demandeId)
      .eq('statut', 'en_attente_sf')
    if (!count || count === 0) {
      await supabaseAdmin
        .from('demandes')
        .update({ statut: 'a_faire', updated_at: new Date().toISOString() })
        .eq('id', demandeId)
        .eq('statut', 'en_attente_sf')
    }
  }
}

// Filet de sécurité du dispatch automatique (Sophietall, 2026-09-19) : diffuse (ou
// rediffuse) toute demande encore "à faire" — dispatcherAutomatiquement est déjà appelé
// immédiatement à la création dans webhook.ts, ce passage couvre les demandes créées
// manuellement par la coordinatrice, les refus/timeouts qui viennent de libérer une
// demande, et le cas hors-horaires (rien diffusé la nuit, rediffusé ici dès la réouverture).
async function rebroadcastDemandesAFaire(): Promise<void> {
  const { data, error } = await supabaseAdmin.from('demandes').select('id').eq('statut', 'a_faire')
  if (error || !data || data.length === 0) {
    if (error) console.error('[cron/check-delais] échec lecture demandes à faire', error)
    return
  }
  for (const demande of data as { id: string }[]) {
    await dispatcherAutomatiquement(demande.id)
  }
}

// Nom de la SF dans le message + rappels répétés (Sophietall, 2026-09-17 : "je ne reçois
// pas les notifications de façon systématique" — en fait un seul envoi à vie par seuil,
// puis plus jamais rien même si ça traîne des heures). Rappel toutes les 30 min tant que
// ce n'est pas résolu, au lieu d'une notification unique — deux requêtes (jamais notifié /
// à re-notifier) plutôt qu'un .or() PostgREST, pour éviter tout souci de parsing avec le
// "." des millisecondes d'un timestamp ISO dans un filtre.
const RAPPEL_MS = 30 * 60 * 1000

interface DemandeAvecEnvois extends DemandeRow {
  statut: string
  heure_saisie_systeme: string
  teleconseils: { heure_dispatch: string; action_sf: string | null; heure_action: string | null }[] | null
}

// Même règle que heureReferenceAttente (src/features/coordination/types.ts), en ISO UTC.
function heureReference(d: DemandeAvecEnvois): string {
  const derniere = [...(d.teleconseils ?? [])]
    .sort((a, b) => new Date(b.heure_dispatch).getTime() - new Date(a.heure_dispatch).getTime())[0]
  let ref = d.heure_saisie_systeme
  if (derniere) {
    if (d.statut === 'accepte' && derniere.action_sf === 'accepte' && derniere.heure_action) ref = derniere.heure_action
    else if (['en_attente_sf', 'accepte', 'timeout_sf'].includes(d.statut)) ref = derniere.heure_dispatch
  }
  return new Date(ref).toISOString()
}

async function verifierSeuil({
  statuts,
  seuilIso,
  colonneNotif,
  title,
  body,
}: {
  statuts: string[]
  seuilIso: string
  colonneNotif: 'notifie_non_assignee_at' | 'notifie_sf_non_reponse_at' | 'notifie_en_cours_at'
  title: string
  body: (identifiantUnique: string, sfNom: string | null) => string
}): Promise<void> {
  const seuilRappelIso = new Date(Date.now() - RAPPEL_MS).toISOString()
  const colonnes = 'id, identifiant_unique, sf_assignee_id, statut, heure_saisie_systeme, teleconseils!demande_id(heure_dispatch, action_sf, heure_action)'

  const [{ data: jamaisNotifiee, error: err1 }, { data: aRerappeler, error: err2 }] = await Promise.all([
    supabaseAdmin.from('demandes').select(colonnes).in('statut', statuts).lte('heure_saisie_systeme', seuilIso).is(colonneNotif, null),
    supabaseAdmin.from('demandes').select(colonnes).in('statut', statuts).lte('heure_saisie_systeme', seuilIso).lte(colonneNotif, seuilRappelIso),
  ])

  if (err1 || err2) {
    console.error('[cron/check-delais] échec requête', colonneNotif, err1 ?? err2)
    return
  }

  // Le délai se compte depuis l'acceptation (ou le dernier envoi à une sage-femme), pas depuis
  // l'arrivée de la demande (Sophietall, 2026-11-02 : « une sage-femme en retard » alors
  // qu'elle venait d'accepter une demande arrivée 37 min plus tôt). La requête filtre déjà sur
  // l'arrivée (toujours plus ancienne) ; on affine ici.
  const demandes = ([...(jamaisNotifiee ?? []), ...(aRerappeler ?? [])] as unknown as DemandeAvecEnvois[])
    .filter(d => heureReference(d) <= seuilIso)
  if (demandes.length === 0) return

  const sfIds = [...new Set(demandes.map(d => d.sf_assignee_id).filter((id): id is string => !!id))]
  const nomParSf = new Map<string, string>()
  if (sfIds.length > 0) {
    const { data: sfs } = await supabaseAdmin.from('users').select('id, prenom, nom').in('id', sfIds)
    for (const sf of sfs ?? []) nomParSf.set(sf.id as string, `${sf.prenom} ${sf.nom}`)
  }

  for (const demande of demandes) {
    const sfNom = demande.sf_assignee_id ? nomParSf.get(demande.sf_assignee_id) ?? null : null
    await notifyCcEtAdmin(demande.id, title, body(demande.identifiant_unique, sfNom))
    await supabaseAdmin
      .from('demandes')
      .update({ [colonneNotif]: new Date().toISOString() })
      .eq('id', demande.id)
  }
}
