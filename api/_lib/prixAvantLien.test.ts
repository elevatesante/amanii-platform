// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
vi.mock('@anthropic-ai/sdk', () => ({ default: class {} }))
vi.mock('./supabaseAdmin', () => ({ supabaseAdmin: {} }))
const { prixAnnonceAvantLien } = await import('../whatsapp/webhook')

describe('lien de paiement seulement après le prix', () => {
  it('refuse si le prix n’a pas été dit (••40)', () => {
    expect(prixAnnonceAvantLien([
      { role: 'assistant', content: "Tu veux qu'une sage-femme t'appelle pour faire le point ?" },
      { role: 'user', content: 'Ok avc les petits furogue au mon ventre' },
    ])).toBe(false)
  })
  it('accepte si le prix vient d’être dit', () => {
    expect(prixAnnonceAvantLien([
      { role: 'assistant', content: "C'est 1 000 F par Wave. Tu veux qu'elle t'appelle ? 💜" },
      { role: 'user', content: 'Oui' },
    ])).toBe(true)
  })
})
