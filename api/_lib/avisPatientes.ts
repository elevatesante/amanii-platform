import Anthropic from '@anthropic-ai/sdk'
import { supabaseAdmin } from './supabaseAdmin'
import { listerMessagesRecus } from './whatsapp'
import { sendPushToRoles } from './pushNotifications'

// Avis patientes (Sophietall, 2026-10-08) : la réponse au message « Comment ça s'est passé
// avec la sage-femme ? » n'était capturée que si la conversation WhatsApp portait le marqueur
// verification_en_attente = 'satisfaction'. Or ce marqueur était perdu dès que la conversation
// n'existait pas encore / plus (purge à 5 jours) ou que le numéro de la demande était écrit
// autrement que celui de WhatsApp (espaces, caractères invisibles, ancien format à 8 chiffres).
// Résultat : 0 avis enregistré sur ~300 messages envoyés depuis le 31/08. On rattache donc
// désormais la réponse au rapport directement par le numéro, en comparant les 8 derniers
// chiffres — communs à l'ancien (8 chiffres) et au nouveau format ivoirien (10 chiffres).

const FENETRE_AVIS_MS = 72 * 60 * 60 * 1000

export function cleTel(tel: string): string {
  return tel.replace(/\D/g, '').slice(-8)
}

interface RapportEnAttente {
  id: string
  notifieAt: number
  cle: string
}

async function rapportsEnAttenteAvis(depuis: Date): Promise<RapportEnAttente[]> {
  const { data, error } = await supabaseAdmin
    .from('rapports_conseil')
    .select('id, notifie_post_consultation_at, teleconseil:teleconseils(demande:demandes(tel))')
    .not('notifie_post_consultation_at', 'is', null)
    .is('satisfaction_reponse', null)
    .gte('notifie_post_consultation_at', depuis.toISOString())
    .order('notifie_post_consultation_at', { ascending: true })
    .range(0, 4999)
  if (error) throw error
  const rows = (data ?? []) as unknown as Array<{
    id: string
    notifie_post_consultation_at: string
    teleconseil: { demande: { tel: string | null } | null } | null
  }>
  return rows
    .map(r => ({
      id: r.id,
      notifieAt: new Date(r.notifie_post_consultation_at).getTime(),
      cle: cleTel(r.teleconseil?.demande?.tel ?? ''),
    }))
    .filter(r => r.cle.length === 8)
}

// Le rapport le plus récent de cette patiente dont le message de satisfaction est parti avant
// `recuLe`, depuis moins de 72 h, et qui n'a pas encore d'avis.
function rapportPourMessage(rapports: RapportEnAttente[], cle: string, recuLe: number): RapportEnAttente | null {
  let choisi: RapportEnAttente | null = null
  for (const r of rapports) {
    if (r.cle !== cle || r.notifieAt > recuLe || recuLe - r.notifieAt > FENETRE_AVIS_MS) continue
    if (!choisi || r.notifieAt > choisi.notifieAt) choisi = r
  }
  return choisi
}

async function enregistrerAvis(rapportId: string, texte: string, recuLe: Date): Promise<void> {
  const { error } = await supabaseAdmin
    .from('rapports_conseil')
    .update({ satisfaction_reponse: texte, satisfaction_repondue_at: recuLe.toISOString() })
    .eq('id', rapportId)
    .is('satisfaction_reponse', null)
  if (error) throw error
}

// Appelé par le webhook pour chaque message entrant : enregistre le message comme avis s'il
// répond à un message de satisfaction encore sans réponse. N'interrompt pas le bot.
// Renvoie l'id du rapport concerné (null si ce n'est pas une réponse attendue).
export async function enregistrerAvisSiAttendu(tel: string, texte: string, recuLe = new Date()): Promise<string | null> {
  const cle = cleTel(tel)
  if (cle.length !== 8) return null
  const rapports = await rapportsEnAttenteAvis(new Date(recuLe.getTime() - FENETRE_AVIS_MS))
  const rapport = rapportPourMessage(rapports, cle, recuLe.getTime())
  if (!rapport) return null
  await enregistrerAvis(rapport.id, texte, recuLe)
  return rapport.id
}

// Rattrapage unique : relit l'historique Twilio des messages reçus depuis le 30/08 et
// enregistre les avis perdus. Lancé une seule fois par le cron (clé config ci-dessous).
const CLE_RATTRAPAGE = 'avis_patientes_rattrapage_twilio'

export async function rattraperAvisDepuisTwilio(): Promise<void> {
  const { data: deja } = await supabaseAdmin.from('config').select('valeur').eq('cle', CLE_RATTRAPAGE).maybeSingle()
  if (deja) return
  await supabaseAdmin.from('config').upsert({ cle: CLE_RATTRAPAGE, valeur: `en cours ${new Date().toISOString()}` })

  try {
    const depuis = new Date('2026-08-30T00:00:00Z')
    const [rapports, messages] = await Promise.all([rapportsEnAttenteAvis(depuis), listerMessagesRecus(depuis)])
    messages.sort((a, b) => a.recuLe.getTime() - b.recuLe.getTime())

    let nb = 0
    for (const m of messages) {
      if (!m.texte.trim()) continue
      const rapport = rapportPourMessage(rapports, cleTel(m.de), m.recuLe.getTime())
      if (!rapport) continue
      await enregistrerAvis(rapport.id, m.texte.trim(), m.recuLe)
      rapports.splice(rapports.indexOf(rapport), 1) // un seul avis par consultation : le 1er message
      nb++
    }
    await supabaseAdmin
      .from('config')
      .upsert({ cle: CLE_RATTRAPAGE, valeur: `fait ${new Date().toISOString()} : ${nb} avis sur ${messages.length} messages` })
    console.log('[avisPatientes] rattrapage Twilio terminé', { avis: nb, messages: messages.length })
  } catch (err) {
    // On libère la clé pour réessayer au passage suivant du cron.
    await supabaseAdmin.from('config').delete().eq('cle', CLE_RATTRAPAGE)
    console.error('[avisPatientes] échec rattrapage Twilio', err)
  }
}

// ─── Avis signalés par le bot (Sophietall, 2026-10-17, migration 078) ───────────────────────
// Le bot classe lui-même tout retour de la patiente sur une consultation (outil signaler_avis
// dans api/whatsapp/webhook.ts), même des semaines après le message de satisfaction. Positif :
// simplement enregistré sur le rapport s'il n'a pas encore d'avis. Mitigé / négatif / grave :
// ligne dans avis_signales (admin + coordinatrices seulement, jamais la sage-femme) et
// notification push. Le bot ne peut dire « j'ai transmis ton retour » que si ceci a réussi.

export type NiveauAvis = 'positif' | 'mitige' | 'negatif' | 'grave'

const FENETRE_CONSULTATION_MS = 60 * 24 * 60 * 60 * 1000
// Une patiente qui complète son retour en plusieurs messages : on regroupe dans le même
// signalement (et une seule notification) pendant 24 h tant qu'il n'est pas traité.
const FENETRE_REGROUPEMENT_MS = 24 * 60 * 60 * 1000

const NIVEAU_LIBELLE: Record<Exclude<NiveauAvis, 'positif'>, string> = {
  mitige: 'Avis mitigé',
  negatif: 'Avis négatif',
  grave: '🚨 Avis grave',
}

// Dernière consultation (rapport) de cette patiente sur 60 jours, par les 8 derniers chiffres.
async function derniereConsultationPourTel(
  tel: string,
): Promise<{ id: string; sfId: string; satisfactionReponse: string | null } | null> {
  const cle = cleTel(tel)
  if (cle.length !== 8) return null
  const { data, error } = await supabaseAdmin
    .from('rapports_conseil')
    .select('id, sf_id, satisfaction_reponse, created_at, teleconseil:teleconseils(demande:demandes(tel))')
    .gte('created_at', new Date(Date.now() - FENETRE_CONSULTATION_MS).toISOString())
    .order('created_at', { ascending: false })
    .range(0, 4999)
  if (error) throw error
  const rows = (data ?? []) as unknown as Array<{
    id: string
    sf_id: string
    satisfaction_reponse: string | null
    teleconseil: { demande: { tel: string | null } | null } | null
  }>
  const r = rows.find(x => cleTel(x.teleconseil?.demande?.tel ?? '') === cle)
  return r ? { id: r.id, sfId: r.sf_id, satisfactionReponse: r.satisfaction_reponse } : null
}

export async function signalerAvis(
  tel: string,
  niveau: NiveauAvis,
  resume: string,
  textePatiente: string,
): Promise<{ transmis: boolean; avisEnregistre: boolean }> {
  const consultation = await derniereConsultationPourTel(tel)

  // L'avis apparaît aussi sur la page Avis patientes (comme une réponse au message de
  // satisfaction) quand la consultation n'en a pas encore.
  let avisEnregistre = false
  if (consultation && !consultation.satisfactionReponse) {
    const { data: maj } = await supabaseAdmin
      .from('rapports_conseil')
      .update({ satisfaction_reponse: textePatiente, satisfaction_repondue_at: new Date().toISOString() })
      .eq('id', consultation.id)
      .is('satisfaction_reponse', null)
      .select('id')
    avisEnregistre = (maj ?? []).length > 0
  }
  if (niveau === 'positif') return { transmis: true, avisEnregistre }

  const { data: recent } = await supabaseAdmin
    .from('avis_signales')
    .select('id, niveau, texte')
    .eq('tel', tel)
    .neq('statut', 'traite')
    .gte('created_at', new Date(Date.now() - FENETRE_REGROUPEMENT_MS).toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  const ordre: NiveauAvis[] = ['mitige', 'negatif', 'grave']
  if (recent) {
    const plusGrave = ordre.indexOf(niveau) > ordre.indexOf(recent.niveau as NiveauAvis)
    const { error } = await supabaseAdmin
      .from('avis_signales')
      .update({
        texte: `${recent.texte}\n\n${textePatiente}`,
        ...(plusGrave ? { niveau, resume } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('id', recent.id)
    if (error) throw error
    if (plusGrave) await notifierAvis(niveau, resume)
    return { transmis: true, avisEnregistre }
  }

  const { error } = await supabaseAdmin.from('avis_signales').insert({
    rapport_id: consultation?.id ?? null,
    sf_id: consultation?.sfId ?? null,
    tel,
    niveau,
    resume,
    texte: textePatiente,
  })
  if (error) throw error
  await notifierAvis(niveau, resume)
  return { transmis: true, avisEnregistre }
}

// Tout nouvel avis post-consultation, même positif (Sophietall, 2026-11-02). Admin et
// coordinatrices seulement, jamais la sage-femme.
export async function notifierNouvelAvis(texte: string): Promise<void> {
  const propre = texte.replace(/\s+/g, ' ').trim()
  const body = propre.length > 140 ? `${propre.slice(0, 137)}…` : propre || 'Nouvel avis reçu.'
  const title = '💬 Nouvel avis patiente'
  await Promise.all([
    sendPushToRoles(['coordinatrice'], { title, body, url: '/coordination/avis' }),
    sendPushToRoles(['admin'], { title, body, url: '/admin/avis' }),
  ])
}

async function notifierAvis(niveau: Exclude<NiveauAvis, 'positif'>, resume: string): Promise<void> {
  const title = NIVEAU_LIBELLE[niveau]
  await Promise.all([
    sendPushToRoles(['coordinatrice'], { title, body: resume, url: '/coordination/avis' }),
    sendPushToRoles(['admin'], { title, body: resume, url: '/admin/avis' }),
  ])
}

// ─── « Mon impact » des sages-femmes (Sophietall, 2026-11-03) ─────────────────────────────
// Un avis n'est montré à la sage-femme que s'il est clairement positif ET ne contient rien
// de personnel (prénom, détail médical, situation). Tout autre avis reste réservé à l'équipe.
// Classe les avis encore non classés (nouveaux et anciens), quelques-uns à chaque passage.
const anthropicAvis = new Anthropic()

export async function classerAvisPartageables(): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from('rapports_conseil')
    .select('id, satisfaction_reponse')
    .not('satisfaction_reponse', 'is', null)
    .is('avis_classe_at', null)
    .order('satisfaction_repondue_at', { ascending: false })
    .limit(15)
  if (error) {
    console.error('[avisPatientes] lecture des avis à classer impossible', error)
    return
  }
  for (const r of data ?? []) {
    let partageable = false
    try {
      const response = await anthropicAvis.messages.create({
        model: 'claude-sonnet-5',
        max_tokens: 50,
        thinking: { type: 'disabled' },
        output_config: {
          effort: 'low',
          format: {
            type: 'json_schema',
            schema: {
              type: 'object',
              properties: { partageable: { type: 'boolean' } },
              required: ['partageable'],
              additionalProperties: false,
            },
          },
        },
        system: "Une personne jeune répond à « Comment ça s'est passé avec la sage-femme ? ». Réponds partageable=true seulement si l'avis est clairement positif (merci, c'était bien, elle m'a aidé, gentille…) SANS aucune critique ni réserve, ET qu'il ne contient rien de personnel : pas de prénom ou nom de la personne, pas de détail sur sa santé, sa situation, son corps, sa vie privée, pas de numéro. Dans le doute : false.",
        messages: [{ role: 'user', content: r.satisfaction_reponse as string }],
      })
      const bloc = response.content.find((b): b is Anthropic.TextBlock => b.type === 'text')
      if (response.stop_reason !== 'end_turn' || !bloc) continue
      partageable = (JSON.parse(bloc.text) as { partageable: boolean }).partageable === true
    } catch (err) {
      console.error('[avisPatientes] échec classement avis', { rapport: r.id }, err)
      return
    }
    await supabaseAdmin
      .from('rapports_conseil')
      .update({ avis_partageable: partageable, avis_classe_at: new Date().toISOString() })
      .eq('id', r.id)
  }
}
