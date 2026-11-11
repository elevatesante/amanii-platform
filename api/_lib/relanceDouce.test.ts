// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
vi.mock('./supabaseAdmin', () => ({ supabaseAdmin: {} }))
vi.mock('@anthropic-ai/sdk', () => ({ default: class {} }))
vi.mock('./whatsapp', () => ({ sendWhatsappMessage: vi.fn() }))
const { lienPaiementEnAttente, relanceApresLien } = await import('./relanceDouce')

const lien = { role: 'assistant' as const, content: [{ type: 'text', text: 'Voici le lien pour payer avec Wave 💜 https://pay.wave.com/m/M_ci/c/ci/?amount=2000' }] }

describe('relance après lien de paiement', () => {
  it('repère un lien resté sans réponse', () => {
    expect(lienPaiementEnAttente([{ role: 'user', content: "j'ai mal au ventre" }, lien])).toBe(true)
    expect(lienPaiementEnAttente([lien, { role: 'user', content: 'ok' }])).toBe(false)
    // ••40 : « Ok » puis « je t'attends » après le lien
    expect(lienPaiementEnAttente([lien, { role: 'user', content: 'Ok' }, { role: 'assistant', content: "D'accord, je t'attends 💜" }])).toBe(true)
  })
  it('propose la sage-femme, sans prix ni lien', () => {
    const m = relanceApresLien([{ role: 'user', content: "j'ai des pertes" }, lien])
    expect(m).toContain('sages-femmes est là pour toi')
    expect(m).not.toMatch(/https?:|wave|F\b|pay/i)
  })
  it("seulement des nouvelles si elle n'a pas l'argent", () => {
    expect(relanceApresLien([{ role: 'user', content: "j'ai pas l'argent maintenant" }, lien])).not.toContain('sage-femme')
  })
})
