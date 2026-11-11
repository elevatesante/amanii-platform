import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const etat = vi.hoisted(() => ({ jour: [] as { creneau: string; verrouille: boolean }[], supprimes: null as string[] | null }))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => {
      const q: Record<string, unknown> = {}
      Object.assign(q, {
        select: () => q,
        delete: () => q,
        eq: () => q,
        in: (_c: string, v: string[]) => { etat.supprimes = v; return Promise.resolve({ error: null }) },
        then: (ok: (r: unknown) => void) => ok({ data: etat.jour, error: null }),
      })
      return q
    },
  },
}))

import { ConfirmationDispo, resumerJournee } from './ConfirmationDispo'

function afficher(props: Partial<React.ComponentProps<typeof ConfirmationDispo>> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ConfirmationDispo sfId="sf1" confirmer="jour" dejaOui={false} onFermer={() => {}} {...props} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  etat.jour = [{ creneau: 'soir', verrouille: false }, { creneau: 'matin', verrouille: false }]
  etat.supprimes = null
})

describe('ConfirmationDispo', () => {
  it('résume la journée', () => {
    expect(resumerJournee(['soir', 'matin'])).toBe('le matin et le soir')
  })

  it('demande de confirmer les créneaux du jour', async () => {
    afficher()
    expect(await screen.findByText('le matin et le soir')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ce matin seulement' })).toBeInTheDocument()
  })

  it('« Ce matin seulement » retire les autres créneaux', async () => {
    afficher()
    fireEvent.click(await screen.findByRole('button', { name: 'Ce matin seulement' }))
    await waitFor(() => expect(screen.getByText(/dispo ce matin seulement/)).toBeInTheDocument())
    expect(etat.supprimes).toEqual(['soir'])
  })

  it("ne retire pas un créneau où une patiente est déjà attribuée", async () => {
    etat.jour = [{ creneau: 'matin', verrouille: true }, { creneau: 'soir', verrouille: false }]
    afficher()
    fireEvent.click(await screen.findByRole('button', { name: "Pas dispo aujourd'hui" }))
    await waitFor(() => expect(screen.getByText(/Une patiente t'est déjà attribuée le matin/)).toBeInTheDocument())
    expect(etat.supprimes).toEqual(['soir'])
  })

  it('remercie directement quand elle a dit oui depuis la notification', async () => {
    afficher({ dejaOui: true })
    expect(await screen.findByText(/C'est noté : tu es dispo le matin et le soir/)).toBeInTheDocument()
  })
})
