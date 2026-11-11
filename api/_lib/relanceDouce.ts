import Anthropic from '@anthropic-ai/sdk'
import { supabaseAdmin } from './supabaseAdmin'
import { sendWhatsappMessage } from './whatsapp'

// Relance douce (Sophietall, 2026-11-02) : quand une patiente a parlé d'un souci puis n'a plus
// répondu, le bot prend de ses nouvelles une fois, comme une grande sœur — « Alors, tu vas
// mieux ? », « Ça s'est arrangé ? », « Une sage-femme est là pour toi si tu le souhaites » —
// et non plus « je reviens vers toi pour ton échange / le paiement » (ancienne relance du
// lien non payé, remplacée par celle-ci).
//
// Une seule relance par silence (colonne relance_douce_at, migration 089), entre 7 h et 21 h
// (Abidjan = UTC), de 3 h à 23 h après son dernier message : on reste dans la fenêtre de 24 h
// où WhatsApp autorise un message libre. Jamais si une demande est en cours, un paiement à
// vérifier, une urgence signalée, ni si la conversation est entre les mains de l'équipe.

const DELAI_MIN_MS = 3 * 60 * 60 * 1000
const DELAI_MAX_MS = 23 * 60 * 60 * 1000 // reste sous les 24 h de la fenêtre WhatsApp
const STATUTS_DEMANDE_OUVERTE = ['a_faire', 'en_attente_sf', 'accepte', 'timeout_sf', 'en_cours']

type Bloc = { type: string; text?: string; name?: string }
type Message = { role: 'user' | 'assistant'; content: string | Bloc[] }

interface ConvRow {
  tel: string
  messages: Message[]
  demande_id: string | null
  statut: string
  updated_at: string
  relance_douce_at: string | null
}

const anthropic = new Anthropic()

const CONSIGNES = `Tu es Amanii, la confidente virtuelle d'un service de santé intime pour les jeunes en Côte d'Ivoire (une grande sœur bienveillante sur WhatsApp). Une personne t'a parlé d'un souci il y a quelques heures, puis n'a plus répondu. Tu décides s'il faut prendre de ses nouvelles et, si oui, tu écris ce message.

Le message :
- 1 ou 2 phrases très courtes, français oral simple et chaleureux comme on écrit entre amies à Abidjan, tutoiement, au plus un emoji (💜). Jamais littéraire, jamais commercial.
- Tu prends d'abord de SES nouvelles. Exemples du ton voulu : « Coucou 💜 Alors, tu vas mieux ? », « Ça s'est arrangé depuis tout à l'heure ? », « Une de nos sages-femmes est là pour toi si tu le souhaites. »
- Reste discrète : quelqu'un peut voir l'écran de son téléphone. Ne nomme jamais le sujet intime (règles, pertes, IST, grossesse, rapport…) : dis plutôt « ton souci », « depuis tout à l'heure ».
- Tu peux finir par « une sage-femme est là pour toi si tu le souhaites » (ou proche), SAUF si elle a refusé la sage-femme, dit qu'elle n'a pas d'argent ou qu'elle va réfléchir : dans ce cas, seulement des nouvelles.
- Jamais de prix, de lien, de paiement, de Wave, ni le mot « gratuit ». Pas de conseil médical, pas de nouvelle question médicale.

Ne relance PAS (relancer = false) si :
- elle n'a exprimé aucun souci personnel (juste « bonjour », une question d'information générale, le suivi de son cycle) ;
- l'échange s'est terminé sereinement (elle a remercié, dit que c'est réglé ou qu'elle reviendra) ;
- elle a demandé qu'on ne lui écrive plus, ou s'est montrée agacée ;
- il est question de violence, d'idées de se faire du mal, de mettre fin à une grossesse, ou d'une urgence ;
- elle attend déjà un appel ou la vérification d'un paiement.`

const SCHEMA = {
  type: 'object',
  properties: {
    relancer: { type: 'boolean' },
    message: { type: 'string' },
  },
  required: ['relancer', 'message'],
  additionalProperties: false,
}

function texte(m: Message): string {
  if (typeof m.content === 'string') return m.content
  return m.content.filter(b => b.type === 'text' && b.text).map(b => b.text).join(' ')
}

function urgenceSignalee(messages: Message[]): boolean {
  return messages.some(m => Array.isArray(m.content) && m.content.some(b => b.type === 'tool_use' && b.name === 'signaler_urgence'))
}

async function ecrireRelance(messages: Message[]): Promise<string | null> {
  const lignes = messages
    .map(m => ({ role: m.role, t: texte(m).replace(/\s+/g, ' ').trim() }))
    .filter(l => l.t && !l.t.startsWith('[Contexte'))
    .slice(-20)
  const motsPatiente = lignes.filter(l => l.role === 'user').map(l => l.t).join(' ')
  if (motsPatiente.length < 20) return null // « Bonjour » seul : rien à relancer

  const response = await anthropic.messages.create({
    model: 'claude-sonnet-5',
    max_tokens: 300,
    thinking: { type: 'disabled' },
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    system: CONSIGNES,
    messages: [{
      role: 'user',
      content: lignes.map(l => `${l.role === 'user' ? 'Elle' : 'Amanii'} : ${l.t}`).join('\n'),
    }],
  })
  const bloc = response.content.find((b): b is Anthropic.TextBlock => b.type === 'text')
  if (response.stop_reason !== 'end_turn' || !bloc) return null
  const { relancer, message } = JSON.parse(bloc.text) as { relancer: boolean; message: string }
  const propre = message.trim()
  if (!relancer || !propre) return null
  // Filet de sécurité : jamais de prix, de lien ni de paiement dans une relance.
  if (/https?:\/\/|wave|momo|\b\d[\d\s.]*\s?F\b|gratuit|pay/i.test(propre)) return null
  return propre
}

// Un lien de paiement (Wave ou numéro MoMo) fait partie des 3 derniers messages du bot, et le
// bot a parlé en dernier (2026-11-08, ••40 : « Ok » → « je t'attends 💜 » après le lien, la
// relance n'était pas partie car le lien n'était plus le tout dernier message).
export function lienPaiementEnAttente(messages: Message[]): boolean {
  const visibles = messages.filter(m => texte(m).trim() !== '')
  if (visibles[visibles.length - 1]?.role !== 'assistant') return false
  return visibles.filter(m => m.role === 'assistant').slice(-3).some(m => /pay\.wave\.com|momo/i.test(texte(m)))
}

// Même ton que la relance douce : des nouvelles d'abord, jamais de prix, de lien ni de paiement.
// Si elle a dit ne pas avoir l'argent ou vouloir réfléchir : seulement des nouvelles.
export function relanceApresLien(messages: Message[]): string {
  const sesMots = messages.filter(m => m.role === 'user').map(texte).join(' ')
  const hesite = /pas (d'|l'|de l')?argent|pas les moyens|r[ée]fl[ée]chir|plus tard|demain|pas maintenant/i.test(sesMots)
  return hesite
    ? 'Coucou 💜 Alors, tu vas mieux depuis tout à l\'heure ?'
    : 'Coucou 💜 Alors, tu vas mieux depuis tout à l\'heure ? Une de nos sages-femmes est là pour toi si tu le souhaites.'
}

export async function envoyerRelancesDouces(): Promise<void> {
  const maintenant = Date.now()
  const heure = new Date(maintenant).getUTCHours()
  if (heure < 7 || heure >= 21) return

  const { data, error } = await supabaseAdmin
    .from('whatsapp_conversations')
    .select('tel, messages, demande_id, statut, updated_at, relance_douce_at')
    .eq('statut', 'bot')
    .lte('updated_at', new Date(maintenant - DELAI_MIN_MS).toISOString())
    .gte('updated_at', new Date(maintenant - DELAI_MAX_MS).toISOString())
    .limit(50)
  if (error || !data) {
    if (error) console.error('[relanceDouce] lecture des conversations impossible', error)
    return
  }

  const candidates = (data as ConvRow[]).filter(c => {
    if (c.relance_douce_at && c.relance_douce_at >= c.updated_at) return false // déjà relancée depuis son dernier message
    const visibles = c.messages.filter(m => texte(m).trim() !== '')
    const dernier = visibles[visibles.length - 1]
    // Le bot doit avoir répondu en dernier (sinon c'est la reprise des messages sans réponse).
    return dernier?.role === 'assistant' && !urgenceSignalee(c.messages)
  })
  if (candidates.length === 0) return

  const tels = candidates.map(c => c.tel)
  const demandeIds = candidates.map(c => c.demande_id).filter((id): id is string => !!id)
  const [{ data: aVerifier }, { data: demandes }] = await Promise.all([
    supabaseAdmin.from('paiements_patientes').select('tel').eq('statut', 'a_verifier').in('tel', tels),
    demandeIds.length
      ? supabaseAdmin.from('demandes').select('id, statut').in('id', demandeIds)
      : Promise.resolve({ data: [] as { id: string; statut: string }[] }),
  ])
  const paiementAVerifier = new Set((aVerifier ?? []).map(p => p.tel as string))
  const demandeOuverte = new Set(
    ((demandes ?? []) as { id: string; statut: string }[])
      .filter(d => STATUTS_DEMANDE_OUVERTE.includes(d.statut))
      .map(d => d.id),
  )

  for (const conv of candidates) {
    if (paiementAVerifier.has(conv.tel) || (conv.demande_id && demandeOuverte.has(conv.demande_id))) continue

    // Marque d'abord (UPDATE conditionnel) : une seule relance même si deux crons se chevauchent.
    const { data: marque } = await supabaseAdmin
      .from('whatsapp_conversations')
      .update({ relance_douce_at: new Date().toISOString() })
      .eq('tel', conv.tel)
      .eq('updated_at', conv.updated_at)
      .or(`relance_douce_at.is.null,relance_douce_at.lt.${conv.updated_at}`)
      .select('tel')
    if (!marque || marque.length === 0) continue

    try {
      // Lien de paiement envoyé puis silence (Sophietall, 2026-11-07 : « je ne vois toujours pas
      // les relances quand le lien de paiement a été partagé ») : relance fixe, sans passer par
      // Claude, qui refusait systématiquement de relancer dans ce cas (25 sur 25 du 4 au 7 nov.).
      const message = lienPaiementEnAttente(conv.messages)
        ? relanceApresLien(conv.messages)
        : await ecrireRelance(conv.messages)
      if (!message) continue
      await sendWhatsappMessage(conv.tel, message)
      // Ajouté à l'historique sans toucher à updated_at : sa réponse sera lue dans ce contexte.
      await supabaseAdmin
        .from('whatsapp_conversations')
        .update({ messages: [...conv.messages, { role: 'assistant', content: message }] })
        .eq('tel', conv.tel)
        .eq('updated_at', conv.updated_at)
      console.log('[relanceDouce] relance envoyée', { fin: conv.tel.slice(-4) })
    } catch (err) {
      console.error('[relanceDouce] échec relance', { fin: conv.tel.slice(-4) }, err)
    }
  }
}
