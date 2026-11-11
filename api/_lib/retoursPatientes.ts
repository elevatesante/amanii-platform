import Anthropic from '@anthropic-ai/sdk'
import { supabaseAdmin } from './supabaseAdmin'
import { sendWhatsappMessageJournalise as sendWhatsappMessage } from './whatsapp'
import { cleTel } from './avisPatientes'
import { telConversationWhatsapp, type CentreOriente } from './postConsultation'

// Suivi par écrit et retour après orientation (Sophietall, 2026-11-02).
// - Juste après la consultation : accord pour le suivi (OUI/NON, postConsultation.ts), lu ici.
// - Jour du suivi (si elle n'a pas refusé) : « Comment tu vas ? » par écrit. Sa réponse est
//   enregistrée sur le suivi (onglet Suivi) et compte comme suivi fait ; le bot lui demande
//   ensuite si elle veut être remise en relation avec la sage-femme (séance payante).
// - 7 jours après une orientation : « Est-ce que tu as pu aller à <centre> ? ».
// Ces messages partent hors de la fenêtre de 24 h de WhatsApp : il faut un modèle validé par
// Meta (whatsappModeles.ts, créé et soumis automatiquement). Tant qu'il n'est pas validé :
// le suivi garde l'ancien message (rappel_suivi), le retour d'orientation attend.

const FENETRE_REPONSE_MS = 72 * 60 * 60 * 1000
const ORIENTATION_APRES_JOURS = 7
const ORIENTATION_JUSQU_A_JOURS = 14

export const TEXTE_SUIVI_NOUVELLES =
  "Coucou 💜 C'est Amanii. Comme convenu après ton échange avec la sage-femme, on prend de tes nouvelles : comment tu vas depuis ? Dis-moi en quelques mots."

export function texteSuiviOrientation(centre: string): string {
  return `Coucou 💜 C'est Amanii. La sage-femme t'avait conseillé ce lieu : ${centre}. Est-ce que tu as pu y aller ? Réponds OUI ou NON 😊`
}

export async function modeleApprouve(cle: string): Promise<boolean> {
  const { data } = await supabaseAdmin.from('config').select('cle').eq('cle', `whatsapp_modele_${cle}`).maybeSingle()
  return !!data
}

function heureDEnvoi(): boolean {
  const heure = new Date().getUTCHours() // Abidjan = UTC
  return heure >= 9 && heure < 20
}

// ─── Retour après orientation (cron) ───────────────────────────────────────────────────────

export async function envoyerSuivisOrientation(): Promise<void> {
  if (!heureDEnvoi() || !(await modeleApprouve('suivi_orientation'))) return
  const jour = 24 * 60 * 60 * 1000
  const maintenant = Date.now()
  const { data, error } = await supabaseAdmin
    .from('rapports_conseil')
    .select('id, centres_orientes, teleconseil:teleconseils(demande:demandes(tel, canal))')
    .not('centres_orientes', 'is', null)
    .is('orientation_relance_at', null)
    .lte('created_at', new Date(maintenant - ORIENTATION_APRES_JOURS * jour).toISOString())
    .gte('created_at', new Date(maintenant - ORIENTATION_JUSQU_A_JOURS * jour).toISOString())
    .limit(50)
  if (error || !data) {
    if (error) console.error('[retoursPatientes] lecture des orientations impossible', error)
    return
  }

  for (const r of data as unknown as Array<{
    id: string
    centres_orientes: CentreOriente[] | null
    teleconseil: { demande: { tel: string | null; canal: string | null } | null } | null
  }>) {
    // SSSU-SAJ le plus souvent, mais tout centre de la base peut avoir été conseillé : on
    // cite les deux premiers lieux du rapport.
    const centres = (r.centres_orientes ?? []).slice(0, 2)
    const demande = r.teleconseil?.demande
    if (centres.length === 0 || !demande?.tel) continue
    const tel = (await telConversationWhatsapp(demande.tel)) ?? (demande.canal === 'whatsapp' ? demande.tel : null)
    if (!tel) continue

    const { data: reserve } = await supabaseAdmin
      .from('rapports_conseil')
      .update({ orientation_relance_at: new Date().toISOString() })
      .eq('id', r.id)
      .is('orientation_relance_at', null)
      .select('id')
    if (!reserve || reserve.length === 0) continue

    const nom = centres.map(c => [c.nom, c.localite ?? c.ville].filter(Boolean).join(', ')).join(' ou ')
    try {
      await sendWhatsappMessage(tel, texteSuiviOrientation(nom), { cle: 'suivi_orientation', variables: { 1: nom } })
    } catch (err) {
      console.error('[retoursPatientes] échec message orientation', { rapport: r.id }, err)
    }
  }
}

// ─── Réponses de la patiente (webhook) ─────────────────────────────────────────────────────

// Accord pour le suivi : « d'accord », « ok », « vas-y » valent oui.
function lireAccord(texte: string): boolean | null {
  const t = texte.toLowerCase()
  const base = lireOuiNon(texte)
  if (base !== null) return base
  return /\b(d'?accord|dac+o?r?d?|ok|okay|vas-y|pas de souci|pas de probl[eè]me)\b/.test(t) ? true : null
}

function lireOuiNon(texte: string): boolean | null {
  const t = texte.toLowerCase()
  if (/\b(non|nn|pas encore|pas pu|pas allée?|jamais)\b/.test(t)) return false
  if (/\b(oui|ouais|wi|yes|déjà|deja|j'y suis allée?|ça va mieux|ca va mieux)\b/.test(t)) return true
  return null
}

// Si le message répond à un suivi écrit ou à « tu as pu aller au centre ? » envoyé depuis
// moins de 72 h, l'enregistre et renvoie la consigne à donner au bot pour sa réponse.
const anthropic = new Anthropic()

// Réponse au « Comment tu vas ? » du jour J résumée en un état, seul élément montré à la
// sage-femme (« Après mes consultations », migration 092) — jamais ses mots bruts.
async function classerNouvelles(suiviId: string, texte: string): Promise<void> {
  try {
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-5',
      max_tokens: 50,
      thinking: { type: 'disabled' },
      output_config: {
        effort: 'low',
        format: {
          type: 'json_schema',
          schema: {
            type: 'object',
            properties: { etat: { type: 'string', enum: ['mieux', 'pas_mieux', 'pas_clair'] } },
            required: ['etat'],
            additionalProperties: false,
          },
        },
      },
      system: "Une personne répond à « Comment tu vas depuis ton échange avec la sage-femme ? ». Classe sa réponse : mieux (ça va mieux, c'est réglé, ça va bien), pas_mieux (toujours pareil, pire, ça ne va pas, toujours mal), pas_clair (autre chose, mitigé, ou impossible à dire).",
      messages: [{ role: 'user', content: texte }],
    })
    const bloc = response.content.find((b): b is Anthropic.TextBlock => b.type === 'text')
    if (response.stop_reason !== 'end_turn' || !bloc) return
    const { etat } = JSON.parse(bloc.text) as { etat: string }
    await supabaseAdmin.from('suivis').update({ etat_nouvelles: etat }).eq('id', suiviId)
  } catch (err) {
    console.error('[retoursPatientes] échec classement des nouvelles', err)
  }
}

export interface RetourPatiente {
  consigne: string
  // Travail à finir après la réponse du bot (classement des nouvelles).
  enArrierePlan?: Promise<void>
}

export async function enregistrerRetourPatiente(tel: string, texte: string): Promise<RetourPatiente | null> {
  const cle = cleTel(tel)
  if (cle.length !== 8 || !texte.trim()) return null
  const depuis = new Date(Date.now() - FENETRE_REPONSE_MS).toISOString()
  const maintenant = new Date().toISOString()

  // 0. Accord pour le suivi (question posée juste après la consultation)
  const { data: accords } = await supabaseAdmin
    .from('suivis')
    .select('id, tel')
    .gte('accord_demande_at', depuis)
    .is('accord_reponse', null)
    .in('statut', ['a_attribuer', 'attribue'])
  const accord = (accords ?? []).find(s => cleTel(s.tel as string) === cle)
  if (accord) {
    const ouiNon = lireAccord(texte)
    await supabaseAdmin
      .from('suivis')
      .update({
        accord_reponse: texte,
        accord_reponse_at: maintenant,
        accord_patiente: ouiNon,
        // NON = elle ne souhaite pas de suivi : on ne la relancera pas.
        ...(ouiNon === false ? { statut: 'annule' } : {}),
        updated_at: maintenant,
      })
      .eq('id', accord.id)
      .is('accord_reponse', null)
    const consigneAccord = ouiNon === false
      ? "Elle répond NON à « Tu es d'accord pour qu'on revienne vers toi pour prendre de tes nouvelles ? ». C'est enregistré, on ne la relancera pas. Pas de message d'accueil : réponds en une phrase chaleureuse que c'est noté, sans insister, et qu'elle peut revenir quand elle veut."
      : ouiNon === true
        ? "Elle répond OUI à « Tu es d'accord pour qu'on revienne vers toi pour prendre de tes nouvelles ? ». C'est enregistré. Pas de message d'accueil : remercie-la en une phrase et dis-lui qu'on reviendra vers elle à la date prévue."
        : "Elle répond à la question « Tu es d'accord pour qu'on revienne vers toi pour prendre de tes nouvelles ? » (sa réponse est enregistrée pour l'équipe), mais ce n'est pas un oui ou un non clair. Pas de message d'accueil : réponds à ce qu'elle dit et, si besoin, redemande-lui simplement si elle est d'accord, oui ou non."
    return { consigne: consigneAccord }
  }

  // 1. Suivi écrit (jour J)
  const { data: suivis } = await supabaseAdmin
    .from('suivis')
    .select('id, tel')
    .gte('nouvelles_demandees_at', depuis)
    .is('reponse_patiente', null)
    .in('statut', ['a_attribuer', 'attribue'])
  const suivi = (suivis ?? []).find(s => cleTel(s.tel as string) === cle)
  if (suivi) {
    await supabaseAdmin
      .from('suivis')
      .update({ reponse_patiente: texte, reponse_patiente_at: maintenant, statut: 'realise', updated_at: maintenant })
      .eq('id', suivi.id)
      .is('reponse_patiente', null)
    return {
      consigne: "Elle répond au message de suivi « Comment tu vas depuis ton échange avec la sage-femme ? ». Sa réponse est enregistrée pour l'équipe (c'est le suivi). Pas de message d'accueil. Réagis d'abord à ce qu'elle dit, en une ou deux phrases chaleureuses (réjouis-toi si ça va mieux, montre que tu l'entends sinon). Puis demande-lui si elle veut être remise en relation avec la sage-femme (séance payante : dis le prix une fois, Étape 2). Si elle dit non, aucun souci, tu restes là pour ses questions.",
      enArrierePlan: classerNouvelles(suivi.id as string, texte),
    }
  }

  // 2. Retour après orientation
  const { data: rapports } = await supabaseAdmin
    .from('rapports_conseil')
    .select('id, centres_orientes, teleconseil:teleconseils(demande:demandes(tel))')
    .gte('orientation_relance_at', depuis)
    .is('orientation_reponse', null)
  const rapport = ((rapports ?? []) as unknown as Array<{
    id: string
    centres_orientes: CentreOriente[] | null
    teleconseil: { demande: { tel: string | null } | null } | null
  }>).find(r => cleTel(r.teleconseil?.demande?.tel ?? '') === cle)
  if (rapport) {
    const rendue = lireOuiNon(texte)
    await supabaseAdmin
      .from('rapports_conseil')
      .update({ orientation_reponse: texte, orientation_rendue: rendue, orientation_reponse_at: maintenant })
      .eq('id', rapport.id)
      .is('orientation_reponse', null)
    const centres = (rapport.centres_orientes ?? []).slice(0, 2).map(c => c.nom)
    const centre = centres.join(' ou ') || 'le centre conseillé'
    if (rendue === true) {
      // On demande comment ça s'est passé (accueil, réponses) : retour pour les centres partenaires.
      await supabaseAdmin
        .from('rapports_conseil')
        .update({ orientation_experience_demandee_at: maintenant })
        .eq('id', rapport.id)
      const quelCentre = centres.length > 1 ? ` Comme deux centres avaient été conseillés (${centre}), demande aussi dans la même phrase lequel.` : ''
      return { consigne: `Elle répond OUI au message « Est-ce que tu as pu aller à ${centre} ? » (conseillé par la sage-femme). C'est enregistré. Pas de message d'accueil. Réjouis-toi en quelques mots, puis demande-lui simplement comment ça s'est passé là-bas, à peu près ainsi : « On t'a bien reçu ? Et tu as eu des réponses à tes questions ? 😊 ».${quelCentre} Une seule question groupée, rien d'autre.` }
    }
    return { consigne: `Elle répond au message « Est-ce que tu as pu aller à ${centre} ? » (conseillé par la sage-femme). Sa réponse est enregistrée pour l'équipe. Pas de message d'accueil. Si elle y est allée : réjouis-toi, demande-lui en une phrase si ça s'est bien passé. Si elle n'y est pas allée : sans reproche, demande-lui avec douceur ce qui l'en a empêchée (distance, argent, peur, temps…) et aide-la : proposer un autre centre plus proche (chercher_centres_sante si elle donne sa ville), rappeler que les centres SSSU-SAJ sont gratuits pour les jeunes, ou lui proposer une seule fois de reparler à une sage-femme (séance payante, Étape 2).` }
  }

  // 3. Comment ça s'est passé au centre (après « oui, j'y suis allé·e »)
  const { data: experiences } = await supabaseAdmin
    .from('rapports_conseil')
    .select('id, centres_orientes, teleconseil:teleconseils(demande:demandes(tel))')
    .gte('orientation_experience_demandee_at', depuis)
    .is('orientation_experience', null)
  const experience = ((experiences ?? []) as unknown as Array<{
    id: string
    centres_orientes: CentreOriente[] | null
    teleconseil: { demande: { tel: string | null } | null } | null
  }>).find(r => cleTel(r.teleconseil?.demande?.tel ?? '') === cle)
  if (experience) {
    await supabaseAdmin
      .from('rapports_conseil')
      .update({ orientation_experience: texte, orientation_experience_at: maintenant })
      .eq('id', experience.id)
      .is('orientation_experience', null)
    return {
      consigne: "Elle raconte comment ça s'est passé au centre de santé où la sage-femme l'avait orientée (accueil, réponses à ses questions). C'est enregistré pour l'équipe. Pas de message d'accueil. Remercie-la en une ou deux phrases et réagis à ce qu'elle dit : si c'était bien, réjouis-toi ; si elle a été mal reçue ou n'a pas eu de réponses, montre que tu l'entends, dis que c'est noté pour l'équipe, et propose-lui de répondre toi-même à ses questions restantes ou une seule fois de reparler à une sage-femme (séance payante, Étape 2).",
      enArrierePlan: classerExperienceCentre(experience.id, texte, (experience.centres_orientes ?? []).map(c => c.nom)),
    }
  }

  return null
}

// Réponse « comment ça s'est passé au centre » résumée pour les bilans partenaires.
async function classerExperienceCentre(rapportId: string, texte: string, centres: string[]): Promise<void> {
  try {
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-5',
      max_tokens: 120,
      thinking: { type: 'disabled' },
      output_config: {
        effort: 'low',
        format: {
          type: 'json_schema',
          schema: {
            type: 'object',
            properties: {
              bien_recu: { type: 'string', enum: ['oui', 'non', 'pas_dit'] },
              reponses_obtenues: { type: 'string', enum: ['oui', 'non', 'pas_dit'] },
              centre: { type: 'string', enum: [...new Set([...centres, 'pas_dit'])] },
            },
            required: ['bien_recu', 'reponses_obtenues', 'centre'],
            additionalProperties: false,
          },
        },
      },
      system: "Une personne raconte sa visite dans un centre de santé. Indique : bien_recu (a-t-elle été bien accueillie ?), reponses_obtenues (a-t-elle eu des réponses à ses questions / été prise en charge ?), centre (lequel de la liste, si elle le dit ou si un seul est possible). « pas_dit » si ce n'est pas clair.",
      messages: [{ role: 'user', content: `Centres possibles : ${centres.join(' ; ') || 'inconnu'}\n\nSa réponse : ${texte}` }],
    })
    const bloc = response.content.find((b): b is Anthropic.TextBlock => b.type === 'text')
    if (response.stop_reason !== 'end_turn' || !bloc) return
    const r = JSON.parse(bloc.text) as { bien_recu: string; reponses_obtenues: string; centre: string }
    const bool = (v: string) => (v === 'oui' ? true : v === 'non' ? false : null)
    await supabaseAdmin
      .from('rapports_conseil')
      .update({
        orientation_bien_recu: bool(r.bien_recu),
        orientation_reponses_obtenues: bool(r.reponses_obtenues),
        orientation_centre_visite: r.centre !== 'pas_dit' ? r.centre : centres.length === 1 ? centres[0] : null,
      })
      .eq('id', rapportId)
  } catch (err) {
    console.error('[retoursPatientes] échec classement expérience centre', err)
  }
}
