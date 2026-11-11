import { describe, expect, it, vi } from 'vitest'

vi.mock('./supabaseAdmin', () => ({ supabaseAdmin: {} }))
const { estimerDepuisJournal } = await import('./cycles')

const ligne = (date: string, duree_cycle_estimee_jours: number | null = null) => ({
  date_debut_regles: date,
  duree_regles_jours: null,
  duree_cycle_estimee_jours,
})

describe('estimerDepuisJournal', () => {
  it('une date enregistrée deux fois ne donne pas un cycle de 0 ou 15 jours', () => {
    const e = estimerDepuisJournal([ligne('2026-10-18'), ligne('2026-10-18'), ligne('2026-09-19')], new Date('2026-10-22T12:00:00Z'))!
    expect(e.dureeCycleMoyenneJours).toBe(29)
    expect(e.prochaineDateEstimee).toBe('2026-11-16')
    expect(e.fenetreFertiliteDebut).toBe('2026-10-28')
  })

  it('le 10 puis le 15 octobre = même épisode, on garde le 10 (cas du 2026-10-19)', () => {
    const e = estimerDepuisJournal([ligne('2026-10-10'), ligne('2026-10-15')], new Date('2026-10-19T12:00:00Z'))!
    expect(e.dernierDebutRegles).toBe('2026-10-10')
    expect(e.dureeCycleMoyenneJours).toBe(28)
    expect(e.prochaineDateEstimee).toBe('2026-11-07')
  })

  it('ignore un écart impossible et garde la durée déclarée', () => {
    const e = estimerDepuisJournal([ligne('2026-10-01', 30), ligne('2026-06-01')], new Date('2026-10-05T12:00:00Z'))!
    expect(e.dureeCycleMoyenneJours).toBe(30)
  })
})
