// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
vi.mock('@anthropic-ai/sdk', () => ({ default: class {} }))
vi.mock('./supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('./pushNotifications', () => ({ sendPushToRoles: vi.fn() }))
const { debutDeSemaine, texteReleve } = await import('./releveHebdo')
const { annonceUnePrestation } = await import('./parcours')

describe('relevé du lundi', () => {
  it('trouve le lundi de la semaine', () => {
    expect(debutDeSemaine(new Date('2026-11-09T08:03:00Z')).toISOString()).toBe('2026-11-09T00:00:00.000Z')
    expect(debutDeSemaine(new Date('2026-11-08T23:00:00Z')).toISOString()).toBe('2026-11-02T00:00:00.000Z')
  })
  it('écrit le texte', () => {
    const t = texteReleve(
      { personnes: 50, proposees: 30, oui: 12, payees: 4, consultations: 3, freinPrincipal: "pas d'argent (6)", avisNegatifs: 1 },
      { personnes: 40, proposees: 20, oui: 6, payees: 1, consultations: 1, freinPrincipal: null, avisNegatifs: 0 },
    )
    expect(t).toContain('Oui : 12 (40 %, avant 30 %)')
    expect(t).toContain('Payé : 4 (33 % des liens, avant 17 %)')
  })
})

describe('proposition de sage-femme', () => {
  it('compte la question sans prix', () => {
    expect(annonceUnePrestation("Une de nos sages-femmes peut t'appeler, elle est très douce. Tu veux qu'elle t'appelle ? 💜")).toBe(true)
    expect(annonceUnePrestation('Ça coûte 1 000 F par Wave. Je t’envoie le lien ? 💜')).toBe(true)
  })
  it("ne compte pas l'accueil", () => {
    expect(annonceUnePrestation("Une de nos sages-femmes Amanii peut t'appeler. Elle est à ton écoute : tu lui poses toutes tes questions.\n\nOn est là pour toi 💜 Tu veux parler de quoi ?")).toBe(false)
  })
})
