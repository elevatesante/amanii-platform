import { supabaseAdmin } from './supabaseAdmin'
import { sendWhatsappMessageJournalise as sendWhatsappMessage } from './whatsapp'
import { cleTel } from './avisPatientes'
import { modeleApprouve } from './retoursPatientes'

interface CentreOriente {
  nom: string
  ville: string
  localite?: string | null
  telephone?: string | null
  carte?: string | null
}

// Messages après une consultation (« Comment ça s'est passé ? », rappel de suivi, centres
// d'orientation). Sophietall, 2026-11-02 : « systématiquement le message doit être envoyé ».
// Avant, ils ne partaient que si le téléphone de la sage-femme prévenait le serveur juste
// après le rapport (réseau coupé, appli fermée… = rien), et seulement si la demande était
// marquée canal WhatsApp. Maintenant : appel immédiat depuis l'appli de la SF + rattrapage
// par le cron toutes les 5 min (rattraperMessagesPostConsultation), et envoi aussi quand la
// demande a été saisie avec un autre canal mais que la patiente nous écrit sur WhatsApp.
// Un seul envoi garanti : la consultation est « réservée » (notifie_post_consultation_at)
// AVANT l'envoi.

export async function notifierApresConsultation(teleconseilId: string, rattrapage = false): Promise<void> {
  const { data: teleconseil, error: teleconseilError } = await supabaseAdmin
    .from('teleconseils')
    .select('demande_id')
    .eq('id', teleconseilId)
    .single()
  if (teleconseilError || !teleconseil?.demande_id) {
    throw new Error(teleconseilError?.message ?? 'téléconseil introuvable')
  }

  const { data: demande, error: demandeError } = await supabaseAdmin
    .from('demandes')
    .select('tel, canal')
    .eq('id', teleconseil.demande_id)
    .single()
  if (demandeError || !demande) throw new Error(demandeError?.message ?? 'demande introuvable')

  // Numéro WhatsApp réel de la patiente : celui de sa conversation avec le bot s'il existe
  // (même si la demande a été saisie à la main avec un autre canal), sinon celui de la demande
  // quand elle est venue par WhatsApp. Ni l'un ni l'autre : pas de WhatsApp à qui écrire.
  const telConversation = await telConversationWhatsapp(demande.tel as string)
  if (!telConversation && demande.canal !== 'whatsapp') return

  const { data: rapport, error: rapportError } = await supabaseAdmin
    .from('rapports_conseil')
    .select('id, created_at')
    .eq('teleconseil_id', teleconseilId)
    .single()
  if (rapportError || !rapport) throw new Error(rapportError?.message ?? 'rapport introuvable')

  // Rattrapage seulement : si la patiente a déjà réécrit elle-même depuis le rapport, le bot
  // lui a déjà répondu, on ne lui envoie pas ces messages en retard (Sophietall, 2026-11-02).
  if (rattrapage && telConversation && (await aEcritDepuis(telConversation, rapport.created_at as string))) return

  // Réservation : un seul envoi même si l'appli de la SF et le cron passent en même temps.
  const { data: reserve } = await supabaseAdmin
    .from('rapports_conseil')
    .update({ notifie_post_consultation_at: new Date().toISOString() })
    .eq('id', rapport.id)
    .is('notifie_post_consultation_at', null)
    .is('echec_notification_post_consultation_at', null)
    .select('id')
  if (!reserve || reserve.length === 0) return

  const tel = telConversation ?? (demande.tel as string)

  try {
    // Ton révisé le 2026-08-28 (Sophietall) : un cœur/emoji sur quasiment chaque message de
    // cette séquence de 4 faisait "spam" — on n'en garde plus qu'un seul, sur le message de
    // clôture, et on enlève le "Bonjour" (déjà en pleine conversation, pas une prise de
    // contact) pour une question plus directe et naturelle.
    // Avec un smiley (Sophietall, 2026-11-02) : nouveau modèle Meta « satisfaction_v2 » ;
    // l'ancien modèle (sans smiley) reste utilisé tant que le nouveau n'est pas validé.
    const cleSatisfaction = (await modeleApprouve('satisfaction_v2')) ? 'satisfaction_v2' : 'satisfaction'
    await sendWhatsappMessage(tel, 'Comment ça s\'est passé avec la sage-femme ? 😊', { cle: cleSatisfaction })

    // Suivi et centres d'orientation : plus envoyés ici (Sophietall, 2026-11-02 : « attendre le
    // retour de la patiente »). Les centres partent quand elle a répondu (envoyerOrientation,
    // appelé par le webhook) ; le suivi se fait par écrit le jour prévu (retoursPatientes.ts).

    // Le message de recommandation/parrainage ne part plus ici automatiquement (Sophietall,
    // 2026-08-28 : "effet bloc" — 4 messages d'affilée, dont une demande de recommandation
    // avant même de savoir si tout s'est bien passé). Il part maintenant en réponse à la
    // patiente, une fois qu'elle a effectivement répondu à "Comment ça s'est passé ?" — voir
    // api/whatsapp/webhook.ts, traitement de verification_en_attente === 'satisfaction'.

    // Marque l'envoi (badge "message envoyé" côté carte consultation) et arme la capture
    // de la prochaine réponse de la patiente comme réponse de satisfaction — plutôt que de
    // la laisser repartir dans le bot conversationnel normal (voir processIncoming côté
    // webhook.ts, qui vérifie whatsapp_conversations.verification_en_attente en premier).
    await supabaseAdmin
      .from('rapports_conseil')
      .update({ notifie_post_consultation_at: new Date().toISOString() })
      .eq('id', rapport.id)

    await supabaseAdmin
      .from('whatsapp_conversations')
      .update({ verification_en_attente: 'satisfaction', verification_rapport_id: rapport.id })
      .eq('tel', tel)
  } catch (err) {
    // Bug trouvé le 2026-08-28 (Sophietall) : un échec d'envoi (numéro invalide, erreur
    // Twilio...) était jusqu'ici indiscernable d'un "pas encore traité" — notifié nulle
    // part, ni en base ni en UI, alors que la CC/l'admin doivent savoir que la patiente n'a
    // rien reçu. On enregistre l'échec explicitement, puis on repropage l'erreur pour
    // garder le comportement existant (log serveur dans le handler ci-dessus).
    await supabaseAdmin
      .from('rapports_conseil')
      .update({
        notifie_post_consultation_at: null,
        echec_notification_post_consultation_at: new Date().toISOString(),
        echec_notification_post_consultation_detail: err instanceof Error ? err.message : String(err),
      })
      .eq('id', rapport.id)
    throw err
  }
}

async function aEcritDepuis(tel: string, depuis: string): Promise<boolean> {
  const { data } = await supabaseAdmin.from('whatsapp_conversations').select('updated_at').eq('tel', tel).maybeSingle()
  return !!data && new Date(data.updated_at as string).getTime() > new Date(depuis).getTime()
}

export async function telConversationWhatsapp(telDemande: string): Promise<string | null> {
  const cle = cleTel(telDemande)
  if (cle.length !== 8) return null
  const { data } = await supabaseAdmin
    .from('whatsapp_conversations')
    .select('tel')
    .like('tel', `%${cle}`)
    .limit(5)
  const conv = (data ?? []).find(c => cleTel(c.tel as string) === cle)
  return conv ? (conv.tel as string) : null
}

// Rattrapage (cron check-delais, toutes les 5 min) : toute consultation dont le rapport est
// envoyé depuis plus de 3 min (le temps que l'appli de la SF le fasse elle-même) et depuis
// moins de 3 jours, sans message envoyé ni échec enregistré.
export async function rattraperMessagesPostConsultation(): Promise<void> {
  const maintenant = Date.now()
  const { data, error } = await supabaseAdmin
    .from('rapports_conseil')
    .select('teleconseil_id')
    .is('notifie_post_consultation_at', null)
    .is('echec_notification_post_consultation_at', null)
    .lte('created_at', new Date(maintenant - 3 * 60 * 1000).toISOString())
    .gte('created_at', new Date(maintenant - 3 * 24 * 60 * 60 * 1000).toISOString())
    .limit(300)
  if (error || !data) {
    if (error) console.error('[postConsultation] lecture des rapports impossible', error)
    return
  }
  for (const r of data as { teleconseil_id: string }[]) {
    try {
      await notifierApresConsultation(r.teleconseil_id, true)
    } catch (err) {
      console.error('[postConsultation] échec rattrapage', { teleconseil: r.teleconseil_id }, err)
    }
  }
}

export function listeCentres(centres: CentreOriente[]): string {
  return centres
    .map((c) => {
      // 💜 = SSSU-SAJ, centre public pour les jeunes (consultation gratuite pour les jeunes).
      const jeunes = /\bsaj\b/i.test(c.nom)
      const lieu = [c.nom, c.localite, c.ville].filter(Boolean).join(', ')
      return `• ${jeunes ? '💜 ' : ''}${lieu}${c.telephone ? ` — ${c.telephone}` : ''}`
        + `${jeunes ? ' (centre pour les jeunes, consultation gratuite)' : ''}${c.carte ? ` — 📍 ${c.carte}` : ''}`
    })
    .join('\n')
}

// Centres d'orientation, envoyés juste après la réponse de la patiente à « Comment ça s'est
// passé ? » (elle vient d'écrire : message libre autorisé). Une seule fois par consultation.
export async function envoyerOrientation(rapportId: string, tel: string): Promise<void> {
  const { data: reserve } = await supabaseAdmin
    .from('rapports_conseil')
    .update({ orientation_envoyee_at: new Date().toISOString() })
    .eq('id', rapportId)
    .is('orientation_envoyee_at', null)
    .select('centres_orientes')
  const centres = ((reserve?.[0]?.centres_orientes as CentreOriente[] | null) ?? [])
  if (centres.length === 0) return
  try {
    await sendWhatsappMessage(
      tel,
      `La sage-femme t'a conseillé ce ou ces lieux, je te les remets ici :\n\n${listeCentres(centres)}\n\nN'hésite pas à nous réécrire si besoin.`,
    )
  } catch (err) {
    await supabaseAdmin.from('rapports_conseil').update({ orientation_envoyee_at: null }).eq('id', rapportId)
    throw err
  }
}

export type { CentreOriente }

// Accord pour le suivi (Sophietall, 2026-11-02 : « le consentement pour le suivi c'est après
// la consultation, comme ça on enregistre s'il ou elle veut ou pas »). Posé juste après sa
// réponse à « Comment ça s'est passé ? » (et après les centres), si la sage-femme a demandé
// un suivi. Sa réponse est lue par retoursPatientes.enregistrerRetourPatiente.
export async function demanderAccordSuivi(rapportId: string, tel: string): Promise<void> {
  const { data: reserve } = await supabaseAdmin
    .from('suivis')
    .update({ accord_demande_at: new Date().toISOString() })
    .eq('rapport_conseil_id', rapportId)
    .is('accord_demande_at', null)
    .in('statut', ['a_attribuer', 'attribue'])
    .select('id, date_suivi_suggeree')
  const suivi = reserve?.[0]
  if (!suivi) return
  const quand = suivi.date_suivi_suggeree
    ? `autour du ${new Date(`${suivi.date_suivi_suggeree as string}T00:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' })}`
    : 'dans quelques jours'
  try {
    // Avec les boutons Oui / Non dès que Meta a validé le modèle « accord_suivi » ; texte
    // libre en attendant (seulement possible dans les 24 h après son dernier message).
    const avecBoutons = await modeleApprouve('accord_suivi')
    await sendWhatsappMessage(
      tel,
      avecBoutons
        ? `Coucou 💜 C'est Amanii. La sage-femme aimerait prendre de tes nouvelles ${quand}. Tu es d'accord pour qu'on revienne vers toi à ce moment-là ?`
        : `La sage-femme aimerait prendre de tes nouvelles ${quand}. Tu es d'accord pour qu'on revienne vers toi à ce moment-là ? Réponds OUI ou NON 😊`,
      avecBoutons ? { cle: 'accord_suivi', variables: { 1: quand } } : undefined,
    )
  } catch (err) {
    await supabaseAdmin.from('suivis').update({ accord_demande_at: null }).eq('id', suivi.id)
    throw err
  }
}

// Patiente qui n'a pas répondu à « Comment ça s'est passé ? » (Sophietall, 2026-11-08 : deux
// suivis de la semaine du 2 nov. n'ont jamais eu la question d'accord) : 24 h après la
// consultation, on lui pose quand même la question, avec le modèle à boutons validé par Meta.
export async function demanderAccordsEnRetard(): Promise<void> {
  const heure = new Date().getUTCHours() // Abidjan = UTC
  if (heure < 9 || heure >= 20 || !(await modeleApprouve('accord_suivi'))) return
  const jour = 24 * 60 * 60 * 1000
  const { data } = await supabaseAdmin
    .from('suivis')
    .select('rapport_conseil_id, tel')
    .is('accord_demande_at', null)
    .is('patiente_relancee_at', null)
    // Pas pour un suivi dont la date est déjà là : demander « autour du 4 novembre » le 8 n'a
    // pas de sens (le suivi part directement).
    .or(`date_suivi_suggeree.is.null,date_suivi_suggeree.gt.${new Date(Date.now() + jour).toISOString().slice(0, 10)}`)
    .in('statut', ['a_attribuer', 'attribue'])
    .lte('created_at', new Date(Date.now() - jour).toISOString())
    .gte('created_at', new Date(Date.now() - 7 * jour).toISOString())
    .limit(20)
  for (const s of (data ?? []) as { rapport_conseil_id: string; tel: string }[]) {
    try {
      await demanderAccordSuivi(s.rapport_conseil_id, s.tel)
    } catch (err) {
      console.error('[postConsultation] accord en retard non envoyé', s.rapport_conseil_id, err)
    }
  }
}

// Après sa réponse à « Comment ça s'est passé ? » : centres d'orientation, puis accord pour
// le suivi (la question en dernier, pour que son prochain message y réponde).
export async function envoyerSuiteAvis(rapportId: string, tel: string): Promise<void> {
  await envoyerOrientation(rapportId, tel)
  await demanderAccordSuivi(rapportId, tel)
}
