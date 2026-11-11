import Anthropic from '@anthropic-ai/sdk'
import { supabaseAdmin } from './supabaseAdmin'

// Journal des étapes du parcours, pour le tunnel de conversion (Sophietall, 2026-11-01,
// migration 088). Ni numéro ni contenu de message n'y sont gardés : la fonction SQL
// enregistrer_etape remplace le numéro par un code anonyme. Les étapes lien / paiement /
// consultation sont notées par des triggers SQL ; ici, seulement ce que le bot voit passer.

export type EtapeParcours = 'conversation' | 'besoin' | 'proposition' | 'frein'

export const CATEGORIES_BESOIN = [
  'regles', 'contraception', 'fertilite', 'gynecologie', 'ist_sexualite', 'ecoute_bien_etre', 'autre',
] as const
export const FREINS = ['pas_argent', 'reflechir', 'refus', 'prefere_ecrire', 'gratuit'] as const

type CategorieBesoin = (typeof CATEGORIES_BESOIN)[number]
type Frein = (typeof FREINS)[number]

// Ne lève jamais : une statistique manquée ne doit pas gêner la conversation.
export async function enregistrerEtape(tel: string, etape: EtapeParcours, valeur: string | null = null): Promise<void> {
  const { error } = await supabaseAdmin.rpc('enregistrer_etape', { p_tel: tel, p_etape: etape, p_valeur: valeur })
  if (error) console.error('[parcours] échec enregistrement étape', { etape, error })
}

// La séance est proposée quand le bot annonce un tarif avec Wave dans le même message
// (« Tu paies 1 000 F par Wave… »). Tarifs possibles : 500, 1 000, 2 000 F (Carte Jeune comprise).
const TARIF_RE = /\b(?:500|1[\s.]?000|2[\s.]?000)\s?F(?:CFA)?\b/i
const WAVE_RE = /\b(?:wave|momo)\b/i

// Depuis le 2026-11-08, le bot propose d'abord une de nos sages-femmes SANS prix
// (« Tu veux qu'elle t'appelle ? 💜 »), puis donne le prix seulement si elle est intéressée.
// La proposition compte donc dès cette question, avec ou sans prix (l'accueil, qui dit
// « peut t'appeler » sans poser la question, ne compte pas).
export const PROPOSITION_SF_RE = /tu veux qu(?:'|’)(?:elle|une de nos sages-femmes|une sage-femme)[^?\n]{0,40}t(?:'|’)appel/i

export function annonceUnePrestation(texte: string): boolean {
  return (TARIF_RE.test(texte) && WAVE_RE.test(texte)) || PROPOSITION_SF_RE.test(texte)
}

const anthropic = new Anthropic()

const CONSIGNES_CLASSEMENT = `Tu lis une conversation WhatsApp entre une jeune personne et Amanii (assistant santé sexuelle et reproductive en Côte d'Ivoire, qui propose ensuite un échange payant avec une sage-femme). Tu remplis une fiche statistique anonyme.

besoin — le sujet principal de la personne, seulement si elle l'a clairement exprimé (sinon "aucun") :
- regles : règles, cycle, retard, douleurs de règles, saignements entre les règles
- contraception : pilule, pilule du lendemain, préservatif, implant, méthodes
- fertilite : désir d'enfant, ovulation, difficulté à concevoir
- gynecologie : pertes, démangeaisons, douleurs au bas-ventre, seins, grossesse et suivi de grossesse
- ist_sexualite : IST, rapports, sexualité, dépistage
- ecoute_bien_etre : moral, stress, relation, besoin de parler
- autre : autre sujet de santé

freins — ce que la personne a elle-même exprimé face à l'échange payant avec la sage-femme (liste vide si rien) :
- pas_argent : pas d'argent, pas de Wave, trop cher
- reflechir : « je vais réfléchir », « plus tard », « je reviens »
- refus : refuse clairement l'échange avec la sage-femme
- prefere_ecrire : veut écrire plutôt qu'être appelée, ne peut pas parler au téléphone
- gratuit : demande si c'est gratuit ou s'étonne que ce soit payant`

const SCHEMA_CLASSEMENT = {
  type: 'object',
  properties: {
    besoin: { type: 'string', enum: [...CATEGORIES_BESOIN, 'aucun'] },
    freins: { type: 'array', items: { type: 'string', enum: [...FREINS] } },
  },
  required: ['besoin', 'freins'],
  additionalProperties: false,
}

function texteDe(m: Anthropic.MessageParam): string {
  if (typeof m.content === 'string') return m.content
  return m.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join(' ')
}

// Classe la conversation (besoin + freins) après l'envoi de la réponse, hors du temps d'attente
// de la patiente. Les doublons sont filtrés côté SQL (même étape, même valeur, moins de 12 h).
export async function classerEtEnregistrerParcours(tel: string, messages: Anthropic.MessageParam[]): Promise<void> {
  const lignes = messages
    .slice(-16)
    .map(m => ({ role: m.role, texte: texteDe(m).replace(/\s+/g, ' ').trim() }))
    .filter(l => l.texte && !l.texte.startsWith('[Contexte'))
  const motsPatiente = lignes.filter(l => l.role === 'user').map(l => l.texte).join(' ')
  if (motsPatiente.length < 20) return // « Bonjour » seul : rien à classer

  try {
    const response = await anthropic.messages.create({
      // Même modèle que le bot (webhook) ; appel court, sans les consignes du bot.
      model: 'claude-sonnet-5',
      max_tokens: 200,
      thinking: { type: 'disabled' },
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA_CLASSEMENT } },
      system: CONSIGNES_CLASSEMENT,
      messages: [{
        role: 'user',
        content: lignes.map(l => `${l.role === 'user' ? 'Personne' : 'Amanii'} : ${l.texte}`).join('\n'),
      }],
    })
    const bloc = response.content.find((b): b is Anthropic.TextBlock => b.type === 'text')
    if (response.stop_reason !== 'end_turn' || !bloc) return
    const fiche = JSON.parse(bloc.text) as { besoin: CategorieBesoin | 'aucun'; freins: Frein[] }
    const etapes: Promise<void>[] = []
    if (fiche.besoin !== 'aucun') etapes.push(enregistrerEtape(tel, 'besoin', fiche.besoin))
    for (const frein of new Set(fiche.freins)) etapes.push(enregistrerEtape(tel, 'frein', frein))
    await Promise.all(etapes)
  } catch (err) {
    console.error('[parcours] échec classement de la conversation', err)
  }
}
