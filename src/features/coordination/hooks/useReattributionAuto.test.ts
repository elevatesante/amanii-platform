import { renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { useReattributionAuto } from './useReattributionAuto'

// ── Mocks ──────────────────────────────────────────────────────────────────

const mockFrom = vi.fn()

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => mockFrom(table),
  },
}))

vi.mock('@/lib/errorMessages', () => ({
  mapErrorToFrench: (e: unknown) => String(e),
}))

vi.mock('@/components/ui', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}))

// ── Helpers ────────────────────────────────────────────────────────────────

function createWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: 0 }, mutations: { retry: 0 } } })
  return ({ children }: { children: React.ReactNode }) =>
    createElement(QueryClientProvider, { client: qc }, children)
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe('useReattributionAuto', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('remet toujours la demande à a_faire, sans réattribuer à une autre SF', async () => {
    const inFlight = [{ id: 'tc-1' }]

    const updateTeleconseilEq2 = vi.fn().mockResolvedValue({ data: null, error: null })
    const updateTeleconseilEq1 = vi.fn().mockReturnValue({ eq: updateTeleconseilEq2 })
    const updateTeleconseil = vi.fn().mockReturnValue({ eq: updateTeleconseilEq1 })

    const teleconseilsChain = {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: inFlight, error: null }),
        }),
      }),
      update: updateTeleconseil,
    }

    const updateDemandeEq = vi.fn().mockResolvedValue({ data: null, error: null })
    const demandesChain = { update: vi.fn().mockReturnValue({ eq: updateDemandeEq }) }

    mockFrom.mockImplementation((table: string) =>
      table === 'teleconseils' ? teleconseilsChain : demandesChain,
    )

    const { result } = renderHook(() => useReattributionAuto(), { wrapper: createWrapper() })

    await result.current.mutateAsync({ demandeId: 'demande-1' })

    expect(updateTeleconseil).toHaveBeenCalledWith(
      expect.objectContaining({ statut: 'timeout_sf', action_sf: 'timeout' }),
    )
    expect(demandesChain.update).toHaveBeenCalledWith(
      expect.objectContaining({ sf_assignee_id: null, statut: 'a_faire' }),
    )
  })

  it("ne tente pas de marquer un teleconseil en timeout s'il n'y en a aucun en_attente_sf", async () => {
    const updateTeleconseil = vi.fn()
    const teleconseilsChain = {
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: [], error: null }),
        }),
      }),
      update: updateTeleconseil,
    }

    const updateDemandeEq = vi.fn().mockResolvedValue({ data: null, error: null })
    const demandesChain = { update: vi.fn().mockReturnValue({ eq: updateDemandeEq }) }

    mockFrom.mockImplementation((table: string) =>
      table === 'teleconseils' ? teleconseilsChain : demandesChain,
    )

    const { result } = renderHook(() => useReattributionAuto(), { wrapper: createWrapper() })

    await result.current.mutateAsync({ demandeId: 'demande-1' })

    expect(updateTeleconseil).not.toHaveBeenCalled()
    expect(demandesChain.update).toHaveBeenCalledWith(
      expect.objectContaining({ sf_assignee_id: null, statut: 'a_faire' }),
    )
  })
})
