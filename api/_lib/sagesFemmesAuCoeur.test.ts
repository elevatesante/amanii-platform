// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
vi.mock('@anthropic-ai/sdk', () => ({ default: class {} }))
vi.mock('./supabaseAdmin', () => ({ supabaseAdmin: {} }))
const { sagesFemmesAuCoeur } = await import('../whatsapp/webhook')

describe('sagesFemmesAuCoeur', () => {
  it('cas ••84 : « une de nos sages-femmes » et pas de prix dans la proposition', () => {
    const avant = "Je comprends, la fatigue et te sentir lourde, c'est fréquent pendant la grossesse. Mais comme tu as aussi ces gouttes de sang, c'est important qu'une sage-femme regarde ça avec toi pour être rassurée.\n\nTu veux qu'elle t'appelle ? C'est 1 000 F par Wave."
    expect(sagesFemmesAuCoeur(avant)).toBe("Je comprends, la fatigue et te sentir lourde, c'est fréquent pendant la grossesse. Mais comme tu as aussi ces gouttes de sang, c'est important qu'une de nos sages-femmes regarde ça avec toi pour être rassurée.\n\nTu veux qu'elle t'appelle ?")
  })
  it('prix avant la question', () => {
    expect(sagesFemmesAuCoeur("Une sage-femme peut faire le point avec toi.\n\nC'est 1 000 F par Wave. Tu veux qu'elle t'appelle ?"))
      .toBe("Une de nos sages-femmes peut faire le point avec toi.\n\nTu veux qu'elle t'appelle ?")
  })
  it('garde le prix quand elle a dit oui (pas de question de proposition)', () => {
    const t = "Ça coûte 1 000 F par Wave, et c'est anonyme. Je t'envoie le lien ? 💜"
    expect(sagesFemmesAuCoeur(t)).toBe(t)
  })
  it('ne touche pas une sage-femme de centre', () => {
    const t = 'Tu peux voir une sage-femme au centre de santé de ta commune.'
    expect(sagesFemmesAuCoeur(t)).toBe(t)
  })
  it('déjà juste', () => {
    const t = "Une de nos sages-femmes peut t'appeler, elle est très douce. Tu veux qu'elle t'appelle ? 💜"
    expect(sagesFemmesAuCoeur(t)).toBe(t)
  })
})
