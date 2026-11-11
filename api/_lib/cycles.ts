import { supabaseAdmin } from './supabaseAdmin'

// Suivi du cycle (phase septembre 2026, gratuit — voir mémoire projet
// projet_pivot_suivi_cycle_sept2026 et amanii-contenu-medical-v1.md section F).
// Méthode calendaire : source OMS / Johns Hopkins — Family Planning Global Handbook,
// chapitre "Méthodes basées sur la connaissance de la fécondité" (déjà citée pour le
// calcul d'ovulation ponctuel existant dans systemPrompt.ts § Étape 1). Cette même
// source précise que la méthode calendaire est peu fiable pour les cycles irréguliers —
// d'où le champ `fiabilite` ci-dessous et le rappel systématique dans
// formaterEstimationPourClaude, jamais une date annoncée comme une certitude.

const DUREE_CYCLE_DEFAUT_JOURS = 28
const DUREE_REGLES_DEFAUT_JOURS = 5
// Durée de la phase lutéale (entre ovulation et règles suivantes) — la phase la plus
// stable du cycle, contrairement à la phase folliculaire qui varie le plus d'une femme
// à l'autre. C'est elle qui sert de base au calcul, pas une division en deux du cycle.
const DUREE_PHASE_LUTEALE_JOURS = 14
// Fenêtre de fertilité présentée : 5 jours avant l'ovulation estimée + le jour même,
// reflétant la durée de survie des spermatozoïdes et de l'ovule.
const FENETRE_FERTILITE_JOURS = 6

export interface CycleJournalRow {
  date_debut_regles: string // 'YYYY-MM-DD'
  duree_regles_jours: number | null
  duree_cycle_estimee_jours: number | null
}

export interface EstimationCycle {
  dernierDebutRegles: string
  nombreCyclesEnregistres: number
  dureeCycleMoyenneJours: number
  // Vrai quand la durée de cycle vient de ce qu'elle a déclaré à l'accueil (pas encore d'écart
  // mesuré entre deux règles enregistrées) : sert à expliquer un cycle court déclaré.
  dureeCycleDeclaree?: boolean
  dureeReglesMoyenneJours: number
  fiabilite: 'faible' | 'moyenne' | 'bonne'
  prochaineDateEstimee: string
  fenetreFertiliteDebut: string
  fenetreFertiliteFin: string
  // Nombre de jours entre la date de prochaines règles estimée et aujourd'hui — positif
  // si cette date est déjà passée (retard par rapport à l'estimation), négatif si encore
  // à venir. Trouvé en test réel (2026-08-24, Sophietall) : sans ce champ, le bot présentait
  // une estimation déjà passée de plusieurs semaines comme une prévision future normale,
  // sans jamais remarquer qu'un tel écart signale une absence de règles prolongée.
  ecartAujourdhuiJours: number
  aujourdHui: string
  // Phase du cycle où tombe la date du jour, estimée à partir des mêmes données —
  // null quand on est en dehors du cycle en cours estimé (retard, pas assez de repères).
  phaseActuelle: 'regles' | 'folliculaire' | 'fenetre_fertilite' | 'luteale' | null
}

function addJours(dateIso: string, jours: number): string {
  const d = new Date(`${dateIso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + jours)
  return d.toISOString().slice(0, 10)
}

function joursEntre(a: string, b: string): number {
  const da = new Date(`${a}T00:00:00Z`).getTime()
  const db = new Date(`${b}T00:00:00Z`).getTime()
  return Math.round((db - da) / (24 * 60 * 60 * 1000))
}

// Calcule l'estimation à la volée à partir de l'historique — jamais stockée séparément,
// pour ne jamais risquer une incohérence entre une valeur enregistrée et l'historique réel
// (voir la spec produit, section 11). Retourne null si la patiente n'a encore rien loggé.
export async function obtenirEstimationCycle(
  tel: string,
  maintenant: Date = new Date(),
): Promise<EstimationCycle | null> {
  const { data, error } = await supabaseAdmin
    .from('cycles_journal')
    .select('date_debut_regles, duree_regles_jours, duree_cycle_estimee_jours')
    .eq('tel', tel)
    .order('date_debut_regles', { ascending: false })
    .limit(12) // largement assez pour une moyenne mobile, évite de charger tout l'historique

  if (error) {
    console.error('[cycles] échec lecture cycles_journal', error)
    return null
  }
  if (!data || data.length === 0) return null

  return estimerDepuisJournal(data as unknown as CycleJournalRow[], maintenant)
}

// Deux débuts de règles déclarés à moins de 15 jours d'écart sont le même épisode
// (correction de date, petit saignement, ou outil appelé deux fois) : 2026-10-22, une date
// enregistrée deux fois donnait un « cycle de 15 jours », et le 10 puis le 15 octobre un
// « cycle de 5 jours ». On garde la date la plus ancienne de l'épisode (vrai début), et on
// n'utilise pour la moyenne que les écarts plausibles (21 à 45 jours).
const ECART_MEME_EPISODE_JOURS = 15
const ECART_CYCLE_MIN_JOURS = 21
const ECART_CYCLE_MAX_JOURS = 45

// Calcul pur, sans base (testable, et réutilisé pour un calcul ponctuel sans suivi).
// `rows` : du plus récent au plus ancien.
export function estimerDepuisJournal(
  rows: CycleJournalRow[],
  maintenant: Date = new Date(),
): EstimationCycle | null {
  if (rows.length === 0) return null
  const tries = [...rows].sort((a, b) => b.date_debut_regles.localeCompare(a.date_debut_regles))
  const episodes: CycleJournalRow[] = []
  for (const row of tries) {
    const precedent = episodes[episodes.length - 1]
    if (precedent && joursEntre(row.date_debut_regles, precedent.date_debut_regles) < ECART_MEME_EPISODE_JOURS) {
      // Même épisode : on recule au début le plus ancien, en gardant les infos connues.
      episodes[episodes.length - 1] = {
        date_debut_regles: row.date_debut_regles,
        duree_regles_jours: precedent.duree_regles_jours ?? row.duree_regles_jours,
        duree_cycle_estimee_jours: precedent.duree_cycle_estimee_jours ?? row.duree_cycle_estimee_jours,
      }
    } else {
      episodes.push(row)
    }
  }
  const dernierDebutRegles = episodes[0].date_debut_regles

  // Écarts entre débuts de règles consécutifs, hors valeurs impossibles.
  const ecarts: number[] = []
  for (let i = 0; i < episodes.length - 1; i++) {
    const ecart = joursEntre(episodes[i + 1].date_debut_regles, episodes[i].date_debut_regles)
    if (ecart >= ECART_CYCLE_MIN_JOURS && ecart <= ECART_CYCLE_MAX_JOURS) ecarts.push(ecart)
  }
  // Tant qu'il n'y a pas encore de vrai écart mesuré, on préfère la durée de cycle que la
  // patiente a elle-même donnée à l'accueil (question dédiée, voir systemPrompt.ts § Étape
  // 1ter) plutôt que de retomber systématiquement sur 28 jours par défaut.
  const dureeDeclaree = episodes.find(r => r.duree_cycle_estimee_jours != null)?.duree_cycle_estimee_jours ?? null
  const dureeCycleMoyenneJours =
    ecarts.length > 0
      ? Math.round(ecarts.reduce((a, b) => a + b, 0) / ecarts.length)
      : dureeDeclaree != null && dureeDeclaree >= ECART_CYCLE_MIN_JOURS && dureeDeclaree <= ECART_CYCLE_MAX_JOURS
        ? dureeDeclaree
        : DUREE_CYCLE_DEFAUT_JOURS

  const dureesReglesConnues = episodes
    .map(r => r.duree_regles_jours)
    .filter((d): d is number => d != null)
  const dureeReglesMoyenneJours =
    dureesReglesConnues.length > 0
      ? Math.round(dureesReglesConnues.reduce((a, b) => a + b, 0) / dureesReglesConnues.length)
      : DUREE_REGLES_DEFAUT_JOURS

  const fiabilite: EstimationCycle['fiabilite'] =
    ecarts.length >= 3 ? 'bonne' : ecarts.length >= 1 ? 'moyenne' : 'faible'

  const prochaineDateEstimee = addJours(dernierDebutRegles, dureeCycleMoyenneJours)
  const ovulationEstimee = addJours(prochaineDateEstimee, -DUREE_PHASE_LUTEALE_JOURS)
  const fenetreFertiliteDebut = addJours(ovulationEstimee, -(FENETRE_FERTILITE_JOURS - 1))
  const fenetreFertiliteFin = ovulationEstimee

  const aujourdHui = maintenant.toISOString().slice(0, 10)
  const ecartAujourdhuiJours = joursEntre(prochaineDateEstimee, aujourdHui)

  // Phase actuelle (Sophietall, 2026-08-25) — calcul à la volée, aucun stockage
  // supplémentaire nécessaire. Seulement estimée quand aujourd'hui tombe dans le cycle en
  // cours (0 <= jours écoulés < durée du cycle) — au-delà, la situation est déjà couverte
  // par ecartAujourdhuiJours (retard), pas la peine de deviner une phase.
  const joursDepuisRegles = joursEntre(dernierDebutRegles, aujourdHui)
  let phaseActuelle: EstimationCycle['phaseActuelle'] = null
  if (joursDepuisRegles >= 0 && joursDepuisRegles < dureeCycleMoyenneJours) {
    if (joursDepuisRegles < dureeReglesMoyenneJours) {
      phaseActuelle = 'regles'
    } else if (aujourdHui >= fenetreFertiliteDebut && aujourdHui <= fenetreFertiliteFin) {
      phaseActuelle = 'fenetre_fertilite'
    } else if (aujourdHui < fenetreFertiliteDebut) {
      phaseActuelle = 'folliculaire'
    } else {
      phaseActuelle = 'luteale'
    }
  }

  return {
    dernierDebutRegles,
    nombreCyclesEnregistres: episodes.length,
    dureeCycleMoyenneJours,
    dureeCycleDeclaree: ecarts.length === 0 && dureeCycleMoyenneJours === dureeDeclaree,
    dureeReglesMoyenneJours,
    fiabilite,
    prochaineDateEstimee,
    fenetreFertiliteDebut,
    fenetreFertiliteFin,
    ecartAujourdhuiJours,
    aujourdHui,
    phaseActuelle,
  }
}

// Snapshot des réponses du questionnaire d'accueil (§ Étape 1ter du systemPrompt) —
// une ligne par patiente, upsert. Séparé de cycles_journal (qui est un journal
// append-only de dates de règles) : ici c'est un profil qui se met à jour si la
// patiente relance un accueil. Sert aux statistiques agrégées, jamais affiché
// patiente par patiente. Voir migration 053, et migration 063 pour les 4 derniers champs
// (saignementHorsRegles, grossessePossible, contraception, consentementDonnees) ajoutés
// suite aux deux relectures de validation (sage-femme référente + OMS/CI, 2026-09-19).
export interface ProfilAccueilCycle {
  age?: number | null
  regularite?: 'reguliers' | 'irreguliers' | 'inconnu' | null
  flux?: 'leger' | 'normal' | 'abondant' | null
  douleur?: 'aucune' | 'legere' | 'moyenne' | 'forte' | null
  autresSymptomes?: string[] | null
  saignementHorsRegles?: 'oui' | 'non' | 'ne_sait_pas' | null
  grossessePossible?: 'oui' | 'non' | 'ne_sait_pas' | 'prefere_ne_pas_dire' | null
  contraception?: 'aucune' | 'pilule_ou_hormonal' | 'diu' | 'autre' | 'prefere_ne_pas_dire' | null
  consentementDonnees?: boolean | null
}

export async function enregistrerProfilAccueil(
  tel: string,
  profil: ProfilAccueilCycle,
): Promise<void> {
  const { error } = await supabaseAdmin.from('cycles_profil').upsert(
    {
      tel,
      age: profil.age ?? null,
      regularite: profil.regularite ?? null,
      flux: profil.flux ?? null,
      douleur: profil.douleur ?? null,
      autres_symptomes:
        profil.autresSymptomes && profil.autresSymptomes.length > 0
          ? profil.autresSymptomes
          : null,
      saignement_hors_regles: profil.saignementHorsRegles ?? null,
      grossesse_possible: profil.grossessePossible ?? null,
      contraception: profil.contraception ?? null,
      consentement_donnees: profil.consentementDonnees ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'tel' },
  )
  if (error) throw new Error(error.message)
}

export async function enregistrerCycle(
  tel: string,
  dateDebutRegles: string,
  dureeReglesJours: number | null,
  dureeCycleEstimeeJours: number | null,
  rappelsActives: boolean | null,
  source: 'declare' | 'rappel' = 'declare',
): Promise<void> {
  // Même date déjà enregistrée (outil rappelé à la fin du questionnaire, 2026-10-22) : on
  // complète la ligne existante au lieu d'en créer une deuxième.
  const { data: existante } = await supabaseAdmin
    .from('cycles_journal')
    .select('id')
    .eq('tel', tel)
    .eq('date_debut_regles', dateDebutRegles)
    .limit(1)
    .maybeSingle()
  if (existante) {
    const maj: Record<string, unknown> = {}
    if (dureeReglesJours != null) maj.duree_regles_jours = dureeReglesJours
    if (dureeCycleEstimeeJours != null) maj.duree_cycle_estimee_jours = dureeCycleEstimeeJours
    if (rappelsActives != null) maj.rappels_actives = rappelsActives
    if (Object.keys(maj).length > 0) {
      const { error } = await supabaseAdmin.from('cycles_journal').update(maj).eq('id', (existante as { id: string }).id)
      if (error) throw new Error(error.message)
    }
    return
  }
  const { error } = await supabaseAdmin.from('cycles_journal').insert({
    tel,
    date_debut_regles: dateDebutRegles,
    duree_regles_jours: dureeReglesJours,
    duree_cycle_estimee_jours: dureeCycleEstimeeJours,
    rappels_actives: rappelsActives,
    source,
  })
  if (error) throw new Error(error.message)
}

// Permet d'arrêter ou réactiver les rappels proactifs à tout moment de la relation, pas
// seulement à l'accueil (mécanique STOP demandée par les deux relectures de validation,
// 2026-09-19) — met à jour toutes les lignes existantes de la patiente plutôt qu'une seule,
// pour que la lecture "valeur la plus récente non nulle" (admin, cron) retombe toujours
// juste quel que soit l'ordre de tri utilisé côté lecture.
export async function mettreAJourConsentementRappels(
  tel: string,
  souhaiteRappels: boolean,
): Promise<void> {
  const { error } = await supabaseAdmin
    .from('cycles_journal')
    .update({ rappels_actives: souhaiteRappels })
    .eq('tel', tel)
  if (error) throw new Error(error.message)
}

// Fournit à Claude des faits neutres à reformuler avec le ton habituel — jamais de texte
// définitif ici, le prompt (§ Étape 1ter) porte la responsabilité de la prudence de
// formulation (toujours "estimé", jamais une certitude, cf. amanii-contenu-medical-v1.md
// section F0) et de la réaction à avoir face à un retard important (voir ecartAujourdhuiJours).
export function formaterEstimationPourClaude(estimation: EstimationCycle | null): string {
  if (!estimation) {
    return "Aucune règle encore enregistrée pour cette patiente — pas d'estimation possible tant qu'elle n'a pas donné au moins une date."
  }
  const {
    prochaineDateEstimee,
    fenetreFertiliteDebut,
    fenetreFertiliteFin,
    dureeCycleMoyenneJours,
    dureeCycleDeclaree,
    nombreCyclesEnregistres,
    fiabilite,
    ecartAujourdhuiJours,
    aujourdHui,
    phaseActuelle,
  } = estimation

  const PHASE_LABELS: Record<NonNullable<EstimationCycle['phaseActuelle']>, string> = {
    regles: 'en ce moment, elle serait dans ses règles',
    folliculaire: "en ce moment, elle serait entre ses règles et sa période de fertilité",
    fenetre_fertilite: 'en ce moment, elle serait dans sa période de fertilité estimée',
    luteale: 'en ce moment, elle serait après sa période de fertilité, avant ses prochaines règles',
  }

  const lignes = [
    `Date du jour : ${aujourdHui}.`,
    `Prochaines règles estimées autour du ${prochaineDateEstimee}.`,
    `Fenêtre de fertilité estimée : du ${fenetreFertiliteDebut} au ${fenetreFertiliteFin}.`,
    `Durée moyenne de cycle utilisée pour ce calcul : ${dureeCycleMoyenneJours} jours, sur ${nombreCyclesEnregistres} cycle(s) enregistré(s) (fiabilité ${fiabilite}).`,
  ]

  // Cycle court déclaré (Sophietall, 2026-11-08, ••22 : elle a dit 21 jours et ses prochaines
  // règles tombaient très tôt sans aucune explication).
  if (dureeCycleDeclaree && dureeCycleMoyenneJours <= 23) {
    lignes.push(
      `CYCLE COURT DÉCLARÉ : ce calcul utilise la durée de ${dureeCycleMoyenneJours} jours qu'elle t'a donnée, c'est un cycle court, d'où des prochaines règles assez proches. Juste après les trois lignes 🩸🌸🔔, explique-le-lui simplement, sans lui faire peur, à peu près ainsi : « Tes prochaines règles arrivent assez vite parce que tu m'as dit que ton cycle dure ${dureeCycleMoyenneJours} jours : c'est un cycle court. On va vérifier ensemble si c'est vraiment ta durée, mois après mois, en notant tes dates. Comme ça tu vas connaître la vraie durée de ton cycle et tu seras beaucoup plus à l'aise 💜 » Si elle demande pourquoi ses règles arrivent si tôt, c'est cette explication qu'il faut lui donner.`,
    )
  }

  if (phaseActuelle) {
    lignes.push(`Phase actuelle estimée : ${PHASE_LABELS[phaseActuelle]} — mentionne-le seulement si ça a un sens dans ta réponse, pas besoin de le caser à tout prix.`)
  }

  if (ecartAujourdhuiJours >= 7) {
    lignes.push(
      `ATTENTION : cette date estimée (${prochaineDateEstimee}) est déjà passée depuis ${ecartAujourdhuiJours} jours par rapport à aujourd'hui — NE LA PRÉSENTE PAS comme une prévision future. Demande directement si elle a eu ses règles depuis sa dernière date enregistrée. Si le retard dépasse deux à trois semaines, ou si elle mentionne un symptôme qui t'inquiète (douleur, saignement inhabituel, malaise...) même avant ce seuil, rappelle qu'une absence de règles prolongée mérite d'en parler à une sage-femme (grossesse possible, ou autre raison) et propose explicitement la mise en relation.`,
    )
  } else if (ecartAujourdhuiJours >= 1) {
    lignes.push(
      `Cette date estimée est légèrement passée (${ecartAujourdhuiJours} jour(s)) — reste dans une variation normale, mais vérifie simplement si ses règles sont arrivées entre-temps plutôt que de répéter cette date comme si elle était encore à venir.`,
    )
  } else {
    lignes.push(
      "Ce sont des estimations par la méthode du calendrier, pas des certitudes — à présenter comme telles, surtout si la fiabilité est faible ou moyenne.",
    )
  }

  return lignes.join(' ')
}
