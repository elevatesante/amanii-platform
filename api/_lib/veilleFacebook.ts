import Anthropic from '@anthropic-ai/sdk'
import { supabaseAdmin } from './supabaseAdmin'
import { paiementLance } from './modePaiement'
import { sendPushToRoles } from './pushNotifications'

// Veille des groupes Facebook (Sophietall, 2026-09-24) — voir migration 064.
// Appelé à chaque tick du cron check-delais (toutes les 5 min) :
//  1. récupère les passages Apify terminés et enregistre les nouveaux posts ;
//  2. lance un nouveau passage si le dernier date de plus de INTERVALLE_COLLECTE_MIN ;
//  3. fait trier et rédiger par Claude les posts en attente, par petits lots ;
//  4. purge les posts de plus de 30 jours.
// Un passage Apify dure plusieurs minutes, bien plus que les 60 s d'une fonction Vercel :
// on le lance à un tick et on le récupère à un tick suivant, d'où la table
// veille_facebook_collectes. Rien n'est jamais posté sur Facebook depuis ici.

const anthropic = new Anthropic()

const APIFY_ACTOR = 'apify~facebook-groups-scraper'
// Coût Apify : 0,005 $ par post relu, doublons compris (+0,002 $ avec un filtre de date,
// d'où son absence). Le 1er passage du 2026-09-24 a relu 80 posts pour 0,56 $ : à ce
// rythme toutes les heures, ~400 $/mois. On ne relit donc que les derniers posts de chaque
// groupe, une fois par heure et en journée seulement — largement assez pour ce que
// l'équipe peut commenter (~150 posts relus/jour, ~25 $/mois).
const INTERVALLE_COLLECTE_MIN = 60
const HEURE_DEBUT = 8 // Abidjan = UTC+0
const HEURE_FIN = 22
const POSTS_MAX_PAR_GROUPE = 2
const ANALYSES_PAR_TICK = 4
// Plafond de coût Claude : au-delà, l'équipe ne pourrait de toute façon pas tout commenter.
const ANALYSES_MAX_PAR_JOUR = 100
// Au-delà, un commentaire n'a plus d'intérêt (le post est enterré dans le fil).
const AGE_MAX_ANALYSE_H = 72 // posts « actifs » (RECENT_ACTIVITY) : souvent publiés il y a 1-3 jours
const RETENTION_JOURS = 30

// Passage au payant : uniquement sur signal de Sophietall (2026-10-19), même interrupteur
// que le bot (config.paiement_actif, voir api/_lib/modePaiement.ts). L'ancienne bascule par
// date (15 octobre) annonçait « 1000 F » sans accord — supprimée.
function regleGratuite(payant: boolean): string {
  return payant
    ? '- Précise le prix, simplement : "une sage-femme t\'appelle 15 minutes pour 1000 F (conseil santé), ou 30 minutes pour 2000 F (écoute, pour le moral)". Ne dis jamais que c\'est gratuit.'
    : '- Tu peux dire "c\'est gratuit en ce moment" (pas à chaque fois).'
}

export const CATEGORIES_VEILLE = [
  'Tomber enceinte',
  'Grossesse',
  'Accouchement',
  'Règles / cycle',
  'Pertes / infections',
  'Fausse couche',
  'Après bébé / allaitement',
  'Contraception',
  'Moral / stress',
  'Autre santé',
] as const

function systemPrompt(numero: string, payant: boolean): string {
  return `Tu aides l'équipe d'Amanii à répondre à des posts dans des groupes Facebook de femmes en Afrique francophone (surtout Côte d'Ivoire). Amanii met en relation avec des sages-femmes diplômées d'État, par WhatsApp au ${numero} : c'est anonyme, on leur écrit et elles rappellent. Le bot Amanii sur WhatsApp peut aussi suivre le cycle des femmes.

Une personne de l'équipe (une femme d'ici qui connaît bien Amanii) va copier ta réponse et la poster elle-même, depuis son propre profil. Pour chaque post, tu le tries et tu rédiges une réponse.

## Tri : sois TRÈS sélectif
L'équipe perd son temps sur chaque post inutile. Dans le doute, "ecarte". Il vaut mieux 3 posts parfaits que 20 moyens.

- "a_commenter" UNIQUEMENT si les trois conditions sont réunies :
  1. une femme parle de SA PROPRE situation (ou celle d'une proche précise) ;
  2. elle a un problème, une inquiétude ou un doute de santé concret : un symptôme (douleur, saignement, pertes, retard de règles…), un résultat ou un mot médical qu'elle ne comprend pas (test, écho, carnet), une peur sur sa grossesse, sa fertilité, son bébé, sa contraception, une infection ;
  3. elle attend une vraie réponse, et une sage-femme pourrait l'aider concrètement.
- "ecarte" pour tout le reste, notamment :
  - sondages et questions aux membres sur leur expérience ("vous utilisez quoi ?", "qui a déjà…", "racontez-moi votre accouchement") ;
  - annonces et témoignages heureux (naissance, test positif, "Dieu merci tout s'est bien passé"), félicitations ;
  - humour, taquineries, défis entre membres ("les DDR juillet levez la main") ;
  - coups de gueule et débats de société (belle-famille, mari, argent) sans question de santé précise ;
  - demandes de produits, de recettes, de bons plans, ventes, pubs, prières, messages des admins ;
  - posts sans texte compréhensible.
- "a_lire" : seulement si le texte parle clairement d'un problème de santé mais est trop confus pour rédiger une réponse. Pas de réponse (chaînes vides).
- Pour "ecarte" et "a_lire" : pas de réponse (chaînes vides).

Exemples réels écartés par l'équipe : "Quelle méthode de contraception utilisez-vous et son efficacité ?" (sondage), "Accouchement rapide à 6h01, bébé 3kg200, sans déchirure" (annonce), "Les DDR juillet, vous êtes où ?" (humour), "Vivre dans la belle-famille avec grossesse c'est problème hein" (coup de gueule).
- Catégorie : une seule parmi ${CATEGORIES_VEILLE.map((c) => `"${c}"`).join(', ')}.

## Le ton : une copine qui recommande un bon plan, PAS une soignante
C'est LE point le plus important. La réponse doit ressembler à un commentaire naturel d'une femme du groupe qui connaît Amanii et le conseille, comme on conseille une bonne adresse. Jamais à un conseil médical, jamais à une pub.
- AUCUNE explication médicale ni conseil santé : pas de "c'est les hormones", "c'est normal à ce stade", "évite les savons", "repose-toi", "marche doucement". Ce sont les sages-femmes qui répondent, pas toi.
- Structure : une réaction humaine courte à ce qu'elle vit (compassion, "yako", ou rire si elle blague), puis la recommandation d'Amanii, dite simplement : ce sont des sages-femmes d'État, on leur écrit sur WhatsApp, elles écoutent calmement, elles rappellent, c'est anonyme.
- Tu peux parler à la première personne comme quelqu'un qui connaît le service : "moi je te conseille…", "va voir…", "franchement elles écoutent bien". Mais jamais comme une ancienne patiente (voir plus bas).
- 2 lignes, 250 caractères maximum. Écrit vite, comme sur Facebook : phrases simples, pas de point-virgule.
- Français oral d'ici : "ma chérie", "ma sœur", "mum", "yako", "hein", "oh", "dêh", "courage", "vraiment". Pas tout à la fois, varie d'une réponse à l'autre. Pas de nouchi lourd.
- Tutoiement. Jamais "n'hésitez pas", "je vous invite", "professionnel de santé", "prendre en charge".
- Emojis : zéro ou un, deux au maximum.
- Le numéro s'écrit toujours ${numero}.
- Cite la page Facebook d'Amanii une fois, écrite exactement "@Amanii", à l'endroit où tu nommes Amanii (ex. "les sages-femmes de @Amanii"). L'équipe transformera ce @Amanii en vrai tag au moment de poster.
${regleGratuite(payant)}

## Honnêteté et sécurité (non négociable)
- Jamais de faux témoignage : pas de "elles m'ont aidée", "j'ai testé", "j'étais satisfaite", "moi aussi j'ai eu ça". La personne qui poste ne se fait pas passer pour une patiente.
- Jamais de nom de médicament, de remède, de tisane. Jamais de diagnostic.
- Seule exception au "pas de conseil" : si la situation peut être grave (saignement, perte d'eau, bébé qui bouge moins, forte fièvre, douleur très forte, idées noires), une demi-phrase pour aller à la maternité ou aux urgences d'abord.

## LA réponse modèle, choisie par l'équipe
"Yako ma chérie 🤲 moi je te conseille d'écrire aux sages-femmes de @Amanii sur WhatsApp ${numero}. Ce sont des sages-femmes d'État, tu leur expliques calmement et elles te rappellent, c'est anonyme"
C'est exactement ce style qu'on veut : une courte réaction, puis un conseil d'aller vers Amanii, ce que sont les sages-femmes, comment ça se passe (tu écris, elles rappellent, c'est anonyme). Garde cette structure et cette longueur.

MAIS ne recopie jamais cette phrase telle quelle : si des dizaines de commentaires identiques apparaissent dans un même groupe, Facebook les classe en spam et les membres le remarquent. À chaque réponse :
- La réaction du début doit reprendre un détail précis du post (les 7 ans, le 36 SA, la blague sur les seins…), pas une formule passe-partout comme "c'est une bonne question".
- Varie la façon de conseiller Amanii : "moi je te conseille…", "va voir…", "écris vite aux…", "tu as pensé à…", "demande aux…", "ya les sages-femmes de @Amanii…".
- Varie la description : "sages-femmes d'État", "des vraies sages-femmes diplômées", "elles t'écoutent calmement", "elles t'expliquent bien", "tu leur dis ce qui se passe et elles te rappellent", "c'est anonyme", "personne ne saura", "ça reste entre vous". N'utilise pas tout à chaque fois.
- "Yako" : pas plus d'une réponse sur trois.

## Autres exemples dans le même style
- Trompes bouchées : "Courage ma sœur 😔 7 ans c'est long vraiment. Moi je te conseille les sages-femmes de @Amanii, écris-leur sur WhatsApp ${numero}, elles t'écoutent calmement et elles te rappellent"
- 41 semaines : "Courage ma chérie il va sortir 😅 Si bébé bouge moins ou tu perds de l'eau, maternité direct hein. Sinon écris aux sages-femmes de @Amanii sur WhatsApp ${numero}, elles te rappellent"
- Seins lourds (humour) : "Hahaa jusqu'aux pieds 😂 ma chérie pose ta question aux sages-femmes de @Amanii sur WhatsApp ${numero}, ce sont des sages-femmes d'État et c'est anonyme"

Ne recopie pas ces exemples : écris une réponse propre à chaque post.

## Deux versions
Pour chaque post à commenter, écris deux réponses vraiment différentes (ouverture, formulation, façon d'amener Amanii), pour que l'équipe puisse choisir et ne poste jamais deux fois la même phrase.`
}

const FORMAT_ANALYSE = {
  type: 'json_schema' as const,
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['statut', 'categorie', 'resume', 'reponse', 'reponseAlternative'],
    properties: {
      statut: { type: 'string', enum: ['a_commenter', 'a_lire', 'ecarte'] },
      categorie: { type: 'string', enum: [...CATEGORIES_VEILLE] },
      resume: { type: 'string', description: 'Une ligne, dix mots maximum.' },
      reponse: { type: 'string' },
      reponseAlternative: { type: 'string' },
    },
  },
}

interface Analyse {
  statut: 'a_commenter' | 'a_lire' | 'ecarte'
  categorie: string
  resume: string
  reponse: string
  reponseAlternative: string
}

// Tarifs Claude Opus 5 en $ par million de jetons (écriture en cache = 1,25 × l'entrée,
// lecture = 0,1 ×). Sert uniquement à l'onglet Dashboard : une approximation suffit, y
// compris quand l'API bascule sur son modèle de secours.
const PRIX_ENTREE = 5
const PRIX_SORTIE = 25

function coutAppel(usage: Anthropic.Beta.BetaUsage): number {
  const entree =
    usage.input_tokens * PRIX_ENTREE +
    (usage.cache_creation_input_tokens ?? 0) * PRIX_ENTREE * 1.25 +
    (usage.cache_read_input_tokens ?? 0) * PRIX_ENTREE * 0.1
  return (entree + usage.output_tokens * PRIX_SORTIE) / 1_000_000
}

async function analyserPost(texte: string, numero: string): Promise<{ analyse: Analyse | null; cout: number }> {
  const response = await anthropic.beta.messages.create({
    model: 'claude-opus-5',
    max_tokens: 2000,
    output_config: { effort: 'medium', format: FORMAT_ANALYSE },
    // Si Opus refuse (sujet santé intime mal interprété), l'API relance d'elle-même sur
    // le modèle de secours prévu côté serveur.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    // Le prompt ne change qu'une fois par jour (bascule du prix) : mis en cache, il coûte
    // dix fois moins cher d'un post à l'autre.
    system: [{ type: 'text', text: systemPrompt(numero, await paiementLance()), cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: `Post publié dans un groupe Facebook :\n\n${texte}` }],
  })

  const cout = coutAppel(response.usage)
  if (response.stop_reason === 'refusal') {
    console.error('[veilleFacebook] refus du modèle', response.stop_details)
    return { analyse: null, cout }
  }
  const textBlock = response.content.find(
    (block): block is Anthropic.Beta.BetaTextBlock => block.type === 'text',
  )
  return { analyse: textBlock ? (JSON.parse(textBlock.text) as Analyse) : null, cout }
}

// ── Apify ─────────────────────────────────────────────────────────────────────

async function apify<T>(chemin: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`https://api.apify.com/v2${chemin}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${process.env.APIFY_TOKEN}`,
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  })
  if (!res.ok) throw new Error(`Apify ${chemin} → ${res.status} ${await res.text()}`)
  return (await res.json()) as T
}

interface ApifyRun {
  data: { id: string; defaultDatasetId: string; status: string; usageTotalUsd?: number }
}

// Champs utiles d'un post renvoyé par l'acteur ; on ignore volontairement user/topComments
// (noms des autrices et des commentatrices).
interface ApifyPost {
  id?: string
  postId?: string
  url?: string
  text?: string
  time?: string
  commentsCount?: number
  facebookUrl?: string
  inputUrl?: string
}

interface GroupeRow {
  id: string
  url: string
}

// "https://www.facebook.com/groups/123/?ref=x" → "groups/123" : sert à rattacher un post
// à son groupe, quel que soit le format d'URL renvoyé par l'acteur.
function cleGroupe(url: string): string | null {
  const m = url.match(/groups\/([^/?#]+)/i)
  return m ? `groups/${m[1].toLowerCase()}` : null
}

async function recupererCollectesTerminees(groupes: GroupeRow[]): Promise<void> {
  const { data: enCours } = await supabaseAdmin
    .from('veille_facebook_collectes')
    .select('id, apify_run_id, dataset_id')
    .eq('statut', 'en_cours')

  for (const collecte of enCours ?? []) {
    const run = await apify<ApifyRun>(`/actor-runs/${collecte.apify_run_id}`)
    const statut = run.data.status
    if (statut === 'READY' || statut === 'RUNNING') continue

    if (statut !== 'SUCCEEDED') {
      console.error('[veilleFacebook] passage Apify en échec', collecte.apify_run_id, statut)
      await supabaseAdmin
        .from('veille_facebook_collectes')
        .update({ statut: 'echec', cout_apify_usd: run.data.usageTotalUsd ?? null, terminee_at: new Date().toISOString() })
        .eq('id', collecte.id)
      continue
    }

    const items = await apify<ApifyPost[]>(`/datasets/${collecte.dataset_id}/items?clean=true&format=json`)
    const lignes = items
      .map((item) => {
        const fbPostId = item.postId ?? item.id
        if (!fbPostId || !item.url) return null
        const cle = cleGroupe(item.inputUrl ?? item.facebookUrl ?? item.url)
        const groupe = groupes.find((g) => cle && cleGroupe(g.url) === cle)
        const texte = (item.text ?? '').trim()
        return {
          fb_post_id: String(fbPostId),
          groupe_id: groupe?.id ?? null,
          url: item.url,
          texte,
          publie_at: item.time ?? null,
          nb_commentaires: item.commentsCount ?? null,
          // Post sans texte (photo ou vidéo seule) : rien à quoi répondre.
          statut: texte ? 'a_analyser' : 'ecarte',
        }
      })
      .filter((l): l is NonNullable<typeof l> => l !== null)

    if (lignes.length > 0) {
      const { error } = await supabaseAdmin
        .from('veille_facebook_posts')
        .upsert(lignes, { onConflict: 'fb_post_id', ignoreDuplicates: true })
      if (error) {
        console.error('[veilleFacebook] échec enregistrement des posts', error)
        continue
      }
    }

    await supabaseAdmin
      .from('veille_facebook_collectes')
      .update({
        statut: 'terminee',
        nb_posts: lignes.length,
        cout_apify_usd: run.data.usageTotalUsd ?? null,
        terminee_at: new Date().toISOString(),
      })
      .eq('id', collecte.id)
  }
}

async function lancerCollecteSiNecessaire(groupes: GroupeRow[]): Promise<void> {
  if (groupes.length === 0) return
  const heure = new Date().getUTCHours()
  if (heure < HEURE_DEBUT || heure >= HEURE_FIN) return

  const { data: derniere } = await supabaseAdmin
    .from('veille_facebook_collectes')
    .select('statut, lancee_at')
    .order('lancee_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (derniere?.statut === 'en_cours') return
  if (derniere && Date.now() - new Date(derniere.lancee_at).getTime() < INTERVALLE_COLLECTE_MIN * 60 * 1000) return

  const run = await apify<ApifyRun>(`/acts/${APIFY_ACTOR}/runs`, {
    method: 'POST',
    body: JSON.stringify({
      startUrls: groupes.map((g) => ({ url: g.url })),
      resultsLimit: POSTS_MAX_PAR_GROUPE,
      // Posts qui font réagir en ce moment plutôt que les 2 derniers publiés (souvent pubs,
      // photos, posts sans réponse) — Sophietall, 2026-10-08 : « tu prends les moins
      // intéressants ». Valeurs acceptées par l'acteur (message d'erreur Apify du 09/10) :
      // CHRONOLOGICAL, RECENT_ACTIVITY, TOP_POSTS, CHRONOLOGICAL_LISTINGS.
      viewOption: 'RECENT_ACTIVITY',
    }),
  })

  await supabaseAdmin.from('veille_facebook_collectes').insert({
    apify_run_id: run.data.id,
    dataset_id: run.data.defaultDatasetId,
  })
}

async function analyserPostsEnAttente(): Promise<void> {
  const seuilAge = new Date(Date.now() - AGE_MAX_ANALYSE_H * 60 * 60 * 1000).toISOString()
  await supabaseAdmin
    .from('veille_facebook_posts')
    .update({ statut: 'expire' })
    .eq('statut', 'a_analyser')
    .lt('publie_at', seuilAge)

  const debutJour = new Date()
  debutJour.setUTCHours(0, 0, 0, 0) // Abidjan = UTC+0
  const { count: analysesDuJour } = await supabaseAdmin
    .from('veille_facebook_posts')
    .select('id', { count: 'exact', head: true })
    .gte('created_at', debutJour.toISOString())
    .not('statut', 'in', '(a_analyser,expire)')
  const restant = ANALYSES_MAX_PAR_JOUR - (analysesDuJour ?? 0)
  if (restant <= 0) return

  // Les plus récents d'abord : ce sont ceux où un commentaire sera le plus vu.
  const { data: enAttente } = await supabaseAdmin
    .from('veille_facebook_posts')
    .select('id, texte')
    .eq('statut', 'a_analyser')
    .order('publie_at', { ascending: false, nullsFirst: false })
    .limit(Math.min(ANALYSES_PAR_TICK, restant))

  const numero = await numeroAffiche()
  await Promise.all(
    (enAttente ?? []).map(async (post) => {
      try {
        const { analyse, cout } = await analyserPost(post.texte as string, numero)
        // Refus ou réponse illisible : on passe le post en "à lire" plutôt que de le
        // renvoyer (et le repayer) à chaque tick.
        if (!analyse) {
          await supabaseAdmin
            .from('veille_facebook_posts')
            .update({ statut: 'a_lire', cout_ia_usd: cout, analyse_at: new Date().toISOString() })
            .eq('id', post.id)
          return
        }
        await supabaseAdmin
          .from('veille_facebook_posts')
          .update({
            cout_ia_usd: cout,
            analyse_at: new Date().toISOString(),
            statut: analyse.statut,
            categorie: analyse.categorie,
            resume: analyse.resume,
            reponse: analyse.statut === 'a_commenter' ? analyse.reponse : null,
            reponse_alternative: analyse.statut === 'a_commenter' ? analyse.reponseAlternative : null,
          })
          .eq('id', post.id)
      } catch (err) {
        // Le post reste "a_analyser" et sera retenté au tick suivant.
        console.error('[veilleFacebook] échec analyse', post.id, err)
      }
    }),
  )
}

// Rappel toutes les heures (Sophietall, 2026-09-24) à l'admin et à la coordinatrice tant
// qu'il reste des posts à commenter, pour qu'elles pensent à aller voir la page.
async function alerterEquipe(): Promise<void> {
  const heure = new Date().getUTCHours()
  if (heure < HEURE_DEBUT || heure >= HEURE_FIN) return

  const { data: derniere } = await supabaseAdmin
    .from('config')
    .select('valeur')
    .eq('cle', 'veille_facebook_derniere_alerte')
    .maybeSingle()
  if (derniere && Date.now() - new Date(derniere.valeur).getTime() < 55 * 60 * 1000) return

  const { count } = await supabaseAdmin
    .from('veille_facebook_posts')
    .select('id', { count: 'exact', head: true })
    .eq('statut', 'a_commenter')
    .is('pris_par', null)
  if (!count) return

  await supabaseAdmin
    .from('config')
    .upsert({ cle: 'veille_facebook_derniere_alerte', valeur: new Date().toISOString(), updated_at: new Date().toISOString() })

  const title = 'Veille Facebook'
  const body = count === 1
    ? '1 post attend un commentaire dans les groupes Facebook.'
    : `${count} posts attendent un commentaire dans les groupes Facebook.`
  await Promise.all([
    sendPushToRoles(['coordinatrice'], { title, body, url: '/coordination/veille-facebook' }),
    sendPushToRoles(['admin'], { title, body, url: '/admin/veille-facebook' }),
  ])
}

// ── Budgets (onglet Dashboard) ─────────────────────────────────────────────────

interface CompteApify {
  usage: number
  limite: number
  debutCycle: string
  finCycle: string
}

interface LimitesApify {
  data: {
    monthlyUsageCycle: { startAt: string; endAt: string }
    limits: { maxMonthlyUsageUsd: number }
    current: { monthlyUsageUsd: number }
  }
}

// Photo du compte Apify (crédit consommé sur le cycle de facturation en cours), gardée
// dans config pour que l'app l'affiche sans avoir besoin du token.
async function suivreCompteApify(): Promise<CompteApify | null> {
  try {
    const { data } = await apify<LimitesApify>('/users/me/limits')
    const compte: CompteApify = {
      usage: data.current.monthlyUsageUsd,
      limite: data.limits.maxMonthlyUsageUsd,
      debutCycle: data.monthlyUsageCycle.startAt,
      finCycle: data.monthlyUsageCycle.endAt,
    }
    await supabaseAdmin
      .from('config')
      .upsert({ cle: 'veille_apify_compte', valeur: JSON.stringify(compte), updated_at: new Date().toISOString() })
    return compte
  } catch (err) {
    console.error('[veilleFacebook] lecture du compte Apify impossible', err)
    return null
  }
}

async function suivreBudgetIa(): Promise<{ depense: number; budget: number; debutMois: string }> {
  const maintenant = new Date()
  const debutMois = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), 1)).toISOString()

  const [{ data: config }, { data: couts }] = await Promise.all([
    supabaseAdmin.from('config').select('valeur').eq('cle', 'veille_budget_ia_mensuel_usd').maybeSingle(),
    supabaseAdmin.from('veille_facebook_posts').select('cout_ia_usd').gte('analyse_at', debutMois),
  ])
  const budget = config?.valeur ? parseFloat(config.valeur) : 30
  const depense = (couts ?? []).reduce((total, p) => total + Number(p.cout_ia_usd ?? 0), 0)
  return { depense, budget, debutMois }
}

// Notification à l'admin seule (les coûts ne concernent pas la coordinatrice), une fois
// par seuil et par période de facturation.
async function alerterBudget(type: 'apify' | 'ia', depense: number, budget: number, debutPeriode: string): Promise<void> {
  if (budget <= 0) return
  const part = depense / budget
  const seuil = part >= 1 ? 100 : part >= 0.8 ? 80 : null
  if (!seuil) return

  const cle = `veille_alerte_${type}_${seuil}_${debutPeriode.slice(0, 10)}`
  const { data: dejaEnvoyee } = await supabaseAdmin.from('config').select('cle').eq('cle', cle).maybeSingle()
  if (dejaEnvoyee) return
  await supabaseAdmin.from('config').insert({ cle, valeur: new Date().toISOString() })

  const nom = type === 'apify' ? 'Apify (collecte des posts)' : "l'IA (analyse des posts)"
  const body = seuil === 100
    ? `Budget ${nom} épuisé : ${depense.toFixed(2)} $ sur ${budget.toFixed(2)} $. ${type === 'apify' ? 'La collecte est en pause.' : "L'analyse est en pause."}`
    : `Budget ${nom} à ${Math.round(part * 100)} % : ${depense.toFixed(2)} $ sur ${budget.toFixed(2)} $.`
  await sendPushToRoles(['admin'], { title: 'Veille Facebook : budget', body, url: '/admin/veille-facebook?onglet=dashboard' })
}

// Numéro WhatsApp donné dans les réponses (config, modifiable sans déploiement). Depuis le
// 2026-09-24 : numéro de secours 05 08 93 68 23, le temps que le +225 05 85 23 32 33 soit
// rebranché sur le bot via Twilio.
async function numeroAffiche(): Promise<string> {
  const { data } = await supabaseAdmin.from('config').select('valeur').eq('cle', 'veille_numero_whatsapp').maybeSingle()
  return data?.valeur || '+225 05 08 93 68 23'
}

async function purgerAnciensPosts(): Promise<void> {
  const seuil = new Date(Date.now() - RETENTION_JOURS * 24 * 60 * 60 * 1000).toISOString()
  await supabaseAdmin.from('veille_facebook_posts').delete().lt('created_at', seuil)
  await supabaseAdmin.from('veille_facebook_collectes').delete().lt('lancee_at', seuil)
}

// Ne rejette jamais : une panne Apify ou Claude ne doit pas faire échouer les autres
// tâches du cron (notifications de délai, rappels...).
export async function traiterVeilleFacebook(): Promise<void> {
  try {
    // Sans compte Apify, pas de collecte, mais on analyse quand même les posts en attente
    // (utile pour tester le ton des réponses sur des posts insérés à la main).
    if (process.env.APIFY_TOKEN) {
      const { data: groupes } = await supabaseAdmin
        .from('veille_facebook_groupes')
        .select('id, url')
        .eq('actif', true)
      const actifs = (groupes ?? []) as GroupeRow[]

      await recupererCollectesTerminees(actifs)
      const compte = await suivreCompteApify()
      // À 100 % du crédit Apify, plus de nouvelle collecte jusqu'au cycle suivant.
      if (!compte || compte.usage < compte.limite) await lancerCollecteSiNecessaire(actifs)
      if (compte) await alerterBudget('apify', compte.usage, compte.limite, compte.debutCycle)
    }
    const { depense, budget, debutMois } = await suivreBudgetIa()
    if (depense < budget) await analyserPostsEnAttente()
    await alerterBudget('ia', depense, budget, debutMois)
    await alerterEquipe()
    await purgerAnciensPosts()
  } catch (err) {
    console.error('[veilleFacebook] échec', err)
  }
}
