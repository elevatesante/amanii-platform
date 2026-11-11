// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
vi.mock('./supabaseAdmin', () => ({ supabaseAdmin: {} }))
import { reparerHistorique } from '../whatsapp/webhook'

describe('reparerHistorique', () => {
  it('retire un appel d’outil sans résultat', () => {
    const h = reparerHistorique([
      { role: 'user', content: 'bonjour' },
      { role: 'assistant', content: [{ type: 'text', text: 'ok' }, { type: 'tool_use', id: 't1', name: 'x', input: {} }] },
      { role: 'user', content: 'tu es là ?' },
    ])
    expect(h[1].content).toEqual([{ type: 'text', text: 'ok' }])
    expect(h).toHaveLength(3)
  })
  it('garde un appel suivi de son résultat', () => {
    const m = [
      { role: 'user', content: 'a' },
      { role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'x', input: {} }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'r' }] },
      { role: 'assistant', content: 'fin' },
    ] as never
    expect(reparerHistorique(m)).toEqual(m)
  })
  it('supprime un message devenu vide', () => {
    const h = reparerHistorique([
      { role: 'user', content: 'a' },
      { role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'x', input: {} }] },
      { role: 'user', content: 'b' },
    ])
    expect(h.map((m) => m.role)).toEqual(['user', 'user'])
  })
})
