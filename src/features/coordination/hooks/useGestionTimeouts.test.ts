import { renderHook, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { useGestionTimeouts } from './useGestionTimeouts'

// ── Mocks ──────────────────────────────────────────────────────────────────

const mockReattribuer = vi.fn()

vi.mock('./useReattributionAuto', () => ({
  useReattributionAuto: () => ({ mutate: mockReattribuer }),
}))

// Supabase mock — ne pas référencer des variables dans la factory (hoisting vitest)
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: vi.fn(),
    channel: vi.fn(() => ({
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn().mockReturnThis(),
    })),
    removeChannel: vi.fn(),
  },
}))

vi.mock('@/lib/errorMessages', () => ({
  mapErrorToFrench: (e: unknown) => String(e),
}))

vi.mock('@/components/ui', () => ({
  toast: { error: vi.fn() },
}))

// ── Import supabase après les mocks ──────────────────────────────────────────

import { supabase } from '@/lib/supabase'

// ── Helpers ────────────────────────────────────────────────────────────────

function createWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: 0 }, mutations: { retry: 0 } } })
  return ({ children }: { children: React.ReactNode }) =>
    createElement(QueryClientProvider, { client: qc }, children)
}

function mockExpiredQuery(expiredData: unknown[], refusesData: unknown[] = []) {
  ;(supabase.from as ReturnType<typeof vi.fn>).mockReturnValue({
    select: vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        lt: vi.fn().mockResolvedValue({ data: expiredData, error: null }),
        eq: vi.fn().mockResolvedValue({ data: refusesData, error: null }),
      }),
    }),
  })
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe('useGestionTimeouts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ;(supabase.channel as ReturnType<typeof vi.fn>).mockReturnValue({
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn().mockReturnThis(),
    })
  })

  it("ne déclenche aucune mutation si aucun teleconseil n'est expiré", async () => {
    mockExpiredQuery([])

    await act(async () => {
      renderHook(() => useGestionTimeouts({ tick: Date.now() }), { wrapper: createWrapper() })
    })

    expect(mockReattribuer).not.toHaveBeenCalled()
  })

  it('déclenche la mutation une fois si un teleconseil est expiré', async () => {
    mockExpiredQuery([{ id: 'tc-expired', demande_id: 'demande-1' }])

    await act(async () => {
      renderHook(() => useGestionTimeouts({ tick: Date.now() }), { wrapper: createWrapper() })
    })

    expect(mockReattribuer).toHaveBeenCalledTimes(1)
    expect(mockReattribuer).toHaveBeenCalledWith(
      expect.objectContaining({ demandeId: 'demande-1' }),
      expect.any(Object),
    )
  })

  it('ne traite pas deux fois le même teleconseil sur un double-tick (protection processingIds)', async () => {
    mockExpiredQuery([{ id: 'tc-expired', demande_id: 'demande-1' }])

    // La mutation ne call pas onSettled → l'ID reste dans processingIds
    mockReattribuer.mockImplementation(() => {
      // Délibérément ne pas appeler onSettled
    })

    await act(async () => {
      const { rerender } = renderHook(
        ({ tick }) => useGestionTimeouts({ tick }),
        { wrapper: createWrapper(), initialProps: { tick: 1 } },
      )
      rerender({ tick: 2 })
    })

    expect(mockReattribuer).toHaveBeenCalledTimes(1)
  })

  it('déclenche la mutation pour un refus SF non encore remis en file (demande toujours en_attente_sf)', async () => {
    mockExpiredQuery([], [
      {
        id: 'tc-refused',
        sf_id: 'sf-1',
        demande_id: 'demande-2',
        demande: { statut: 'en_attente_sf', sf_assignee_id: 'sf-1' },
      },
    ])

    await act(async () => {
      renderHook(() => useGestionTimeouts({ tick: Date.now() }), { wrapper: createWrapper() })
    })

    expect(mockReattribuer).toHaveBeenCalledTimes(1)
    expect(mockReattribuer).toHaveBeenCalledWith(
      expect.objectContaining({ demandeId: 'demande-2' }),
      expect.any(Object),
    )
  })

  it('ignore un refus déjà remis en file à une autre SF (sf_assignee_id différent)', async () => {
    mockExpiredQuery([], [
      {
        id: 'tc-refused-old',
        sf_id: 'sf-1',
        demande_id: 'demande-3',
        demande: { statut: 'en_attente_sf', sf_assignee_id: 'sf-2' },
      },
    ])

    await act(async () => {
      renderHook(() => useGestionTimeouts({ tick: Date.now() }), { wrapper: createWrapper() })
    })

    expect(mockReattribuer).not.toHaveBeenCalled()
  })
})
