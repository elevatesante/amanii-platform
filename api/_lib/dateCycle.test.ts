// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
vi.mock('@anthropic-ai/sdk', () => ({ default: class {} }))
vi.mock('./supabaseAdmin', () => ({ supabaseAdmin: {} }))
const { dateDonneeParPatiente } = await import('../whatsapp/webhook')
const u = (t: string) => ({ role: 'user' as const, content: t })
const a = (t: string) => ({ role: 'assistant' as const, content: t })
const J = '2026-11-08'

describe('dateDonneeParPatiente', () => {
  it('cas ••58 : « Je veux suivre mon cycle » → date du jour inventée refusée', () => {
    expect(dateDonneeParPatiente([u('Je veux suivre mon cycle')], J, J)).toBe(false)
  })
  it('« le 23 octobre » acceptée', () => {
    expect(dateDonneeParPatiente([u('Je veux suivre mon cycle'), a("C'est quand le début de tes dernières règles ?"), u('Le 23 octobre')], '2026-10-23', J)).toBe(true)
  })
  it("aujourd'hui seulement si elle le dit", () => {
    expect(dateDonneeParPatiente([u("elles ont commencé ce matin")], J, J)).toBe(true)
    expect(dateDonneeParPatiente([u('le 2 novembre')], J, J)).toBe(false)
  })
  it('oui à un rappel qui porte la date', () => {
    expect(dateDonneeParPatiente([a("Coucou, tes règles sont arrivées aujourd'hui ?"), u('Oui')], J, J)).toBe(true)
  })
})

describe('cas réels', () => {
  it('••63 : rappel « arrivées aujourd’hui ? » → « Oui c’est venue » acceptée', () => {
    expect(dateDonneeParPatiente([
      a("Bonjour ma belle 💜 Tes règles sont arrivées aujourd'hui comme prévu, ou pas encore ?"),
      u("Oui c'est venue comme vous l'avez dit"),
      a('C’est noté 💜 On repart sur un nouveau mois de suivi de cycle ensemble ?'),
      u('Oui oui🫠'),
    ], '2026-11-07', '2026-11-07')).toBe(true)
  })
  it('fin de questionnaire : date donnée 14 questions plus tôt', () => {
    const msgs = [u('Je veux suivre mon cycle'), a('La date de tes dernières règles ?'), u('Le 9 au 12 octobre')]
    for (let k = 0; k < 13; k++) { msgs.push(a('Question ?')); msgs.push(u('oui')) }
    expect(dateDonneeParPatiente(msgs, '2026-10-09', J)).toBe(true)
  })
  it('••58 : bot qui demande la date, pas encore de réponse', () => {
    expect(dateDonneeParPatiente([u('Je veux suivre mon cycle')], J, J)).toBe(false)
  })
})

describe('campagne « Je veux suivre mon cycle »', () => {
  it("le message d'ouverture est celui validé", async () => {
    const { MESSAGE_OUVERTURE_CYCLE } = await import('../whatsapp/webhook')
    expect(MESSAGE_OUVERTURE_CYCLE.startsWith('Je peux devenir ta confidente de cycle 💜')).toBe(true)
    expect(MESSAGE_OUVERTURE_CYCLE.endsWith('On commence ?')).toBe(true)
  })
})

describe('garde-fou strict (2026-11-08, soir)', () => {
  const ouverture = [u('Je veux suivre mon cycle'), a('Je peux devenir ta confidente de cycle 💜\n\nJe note tes dates de règles…\n\nOn commence ?'), u('Oui')]
  it("l'âge (« 19 ans ») ne fait pas passer une date inventée", () => {
    expect(dateDonneeParPatiente([...ouverture, a('Et tu as quel âge ?'), u('19 ans')], '2026-10-25', J)).toBe(false)
  })
  it('« je sais plus » → refus', () => {
    expect(dateDonneeParPatiente([...ouverture, a('📅 C’est quand le début de tes dernières règles ?'), u('je sais plus trop')], '2026-10-20', J)).toBe(false)
  })
  it('elle dit le 3 novembre, le bot met le 25 octobre → refus', () => {
    expect(dateDonneeParPatiente([...ouverture, a('📅 C’est quand le début de tes dernières règles ?'), u('le 3 novembre')], '2026-10-25', J)).toBe(false)
    expect(dateDonneeParPatiente([...ouverture, a('📅 C’est quand le début de tes dernières règles ?'), u('le 3 novembre')], '2026-11-03', J)).toBe(true)
  })
  it('formulations courantes acceptées', () => {
    const q = a('📅 C’est quand le début de tes dernières règles ?')
    expect(dateDonneeParPatiente([q, u('23/10')], '2026-10-23', J)).toBe(true)
    expect(dateDonneeParPatiente([q, u('hier')], '2026-11-07', J)).toBe(true)
    expect(dateDonneeParPatiente([q, u('il y a 5 jours')], '2026-11-03', J)).toBe(true)
    expect(dateDonneeParPatiente([q, u('23')], '2026-10-23', J)).toBe(true)
    expect(dateDonneeParPatiente([q, u('le 2')], '2026-11-02', J)).toBe(true)
    expect(dateDonneeParPatiente([q, u('début du mois')], '2026-11-03', J)).toBe(true)
    expect(dateDonneeParPatiente([q, u('fin octobre')], '2026-10-27', J)).toBe(true)
    expect(dateDonneeParPatiente([q, u('lundi')], '2026-11-02', J)).toBe(true)
    expect(dateDonneeParPatiente([q, u('Le 9 au 12 octobre')], '2026-10-09', J)).toBe(true)
    expect(dateDonneeParPatiente([q, u('je suis dans mes règles depuis ce matin')], J, J)).toBe(true)
  })
  it('« elles sont venues le 3 » ≠ aujourd’hui', () => {
    expect(dateDonneeParPatiente([u('elles sont venues le 3')], J, J)).toBe(false)
  })
  it('contexte caché collé au message (patiente déjà suivie) : ses dates ne comptent pas', () => {
    const msg = u("[Contexte, invisible pour la patiente : Elle suit DÉJÀ son cycle avec Amanii (dernières règles enregistrées : le 23 octobre). Si elle donne une date (« elles sont venues aujourd'hui »)…]\n\nBonsoir")
    expect(dateDonneeParPatiente([msg], J, J)).toBe(false)
    expect(dateDonneeParPatiente([msg], '2026-10-23', J)).toBe(false)
  })
  it('oui à un rappel automatique cité dans le contexte', () => {
    const msg = u("[Contexte, invisible pour la patiente : Juste avant ce message, Amanii lui a envoyé automatiquement : « Tes règles sont prévues aujourd'hui, elles ont commencé ? ». Elle y répond : ce n'est pas un premier contact.]\n\nOui")
    expect(dateDonneeParPatiente([msg], J, J)).toBe(true)
  })
})

describe('questionnaire obligatoire (14 questions)', async () => {
  const { questionsCycleManquantes } = await import('./gardeFouCycle')
  const questions = [
    '📅 C’est quand le début de tes dernières règles ? Pas grave si t’es pas sûre à 100 %',
    'Et tu as quel âge ?',
    '🩸 Elles durent en général combien de temps ?\n- 1 jour',
    '🕐 Et d’une fois sur l’autre, ça revient tous les combien ?',
    '🔄 Et question régularité, tes cycles sont plutôt :',
    '🩸 Pendant tes règles, ça coule plutôt comment :',
    '😣 Et la douleur pendant tes règles, en général :',
    'Et là en ce moment, tu as mal au ventre plus que d’habitude ?',
    '🩸 Question à part de tes règles : ça t’arrive d’avoir des saignements en dehors de la période de tes règles ?',
    '🤰 Question discrète, tu réponds si tu veux : il y a une chance que tu sois enceinte en ce moment ?',
    '💊 Question technique : tu utilises en ce moment un moyen de contraception ?',
    '📝 Une dernière chose : t’as d’autres trucs qui reviennent avant ou pendant tes règles ?',
    '🔒 Tout ce que tu me dis reste entre nous et sert seulement à bien suivre ton cycle. Je le garde pour ton suivi, d’accord ?',
    '🔔 Et une dernière chose : tu veux que je t’envoie un petit message avant tes prochaines règles ?',
  ]
  it('les 14 posées → rien ne manque', () => {
    const msgs = [u('Je veux suivre mon cycle'), a('Je peux devenir ta confidente de cycle 💜\n\nJe note tes dates de règles, j’apprends ton rythme, je te préviens avant tes prochaines menstrues et ta période de fertilité.\n\nOn commence ?'), u('oui')]
    for (const q of questions) { msgs.push(a(q)); msgs.push(u('ok')) }
    expect(questionsCycleManquantes(msgs)).toEqual([])
  })
  it('ouverture seule → les 14 manquent', () => {
    expect(questionsCycleManquantes([u('Je veux suivre mon cycle'), a('Je peux devenir ta confidente de cycle 💜\n\nJe note tes dates de règles, j’apprends ton rythme avec le temps, et je te préviens avant tes prochaines menstrues et ta période de fertilité.\n\nOn commence ?')])).toHaveLength(14)
  })
  it('chaque question manquante est détectée', () => {
    questions.forEach((_, k) => {
      const msgs = questions.filter((__, i) => i !== k).flatMap(q => [a(q), u('ok')])
      expect(questionsCycleManquantes(msgs)).toHaveLength(1)
    })
  })
})

describe('cycle court déclaré (••22)', async () => {
  const { estimerDepuisJournal, formaterEstimationPourClaude } = await import('./cycles')
  it('21 jours déclarés → explication du cycle court', () => {
    const e = estimerDepuisJournal([{ date_debut_regles: '2026-11-01', duree_regles_jours: 4, duree_cycle_estimee_jours: 21 }])
    expect(formaterEstimationPourClaude(e)).toContain('CYCLE COURT DÉCLARÉ')
    expect(formaterEstimationPourClaude(e)).toContain('ton cycle dure 21 jours')
  })
  it('28 jours ou durée inconnue → rien', () => {
    expect(formaterEstimationPourClaude(estimerDepuisJournal([{ date_debut_regles: '2026-11-01', duree_regles_jours: 4, duree_cycle_estimee_jours: 28 }]))).not.toContain('CYCLE COURT')
    expect(formaterEstimationPourClaude(estimerDepuisJournal([{ date_debut_regles: '2026-11-01', duree_regles_jours: 4, duree_cycle_estimee_jours: null }]))).not.toContain('CYCLE COURT')
  })
})
