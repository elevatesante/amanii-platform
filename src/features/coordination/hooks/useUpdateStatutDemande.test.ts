import { renderHook, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { useUpdateStatutDemande } from './useUpdateStatutDemande'

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: vi.fn(),
  },
}))

vi.mock('@/lib/errorMessages', () => ({
  mapErrorToFrench: (e: unknown) => String(e),
}))

vi.mock('@/components/ui', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

import { supabase } from '@/lib/supabase'
import { toast } from '@/components/ui'

function createWrapper() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: 0 }, mutations: { retry: 0 } },
  })
  return ({ children }: { children: React.ReactNode }) =>
    createElement(QueryClientProvider, { client: qc }, children)
}

function mockUpdate(returnValue: { error: null | object }) {
  ;(supabase.from as ReturnType<typeof vi.fn>).mockReturnValue({
    update: vi.fn().mockReturnValue({
      eq: vi.fn().mockResolvedValue(returnValue),
    }),
  })
}

describe('useUpdateStatutDemande', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('appelle UPDATE avec statut=realise et les bons champs', async () => {
    mockUpdate({ error: null })

    const { result } = renderHook(() => useUpdateStatutDemande(), {
      wrapper: createWrapper(),
    })

    await act(async () => {
      result.current.mutate({
        demandeId: 'demande-1',
        statut: 'realise',
        notes: 'RAS',
        motifAnnulation: null,
        motifAnnulationAutre: null,
        justificatifDepassement: null,
        justificatifDepassementAutre: null,
      })
    })

    const fromMock = supabase.from as ReturnType<typeof vi.fn>
    expect(fromMock).toHaveBeenCalledWith('demandes')
    const updateCall = fromMock.mock.results[0].value.update
    expect(updateCall).toHaveBeenCalledWith(
      expect.objectContaining({
        statut: 'realise',
        notes: 'RAS',
        motif_annulation: null,
      }),
    )
    expect(toast.success).toHaveBeenCalledWith('Statut mis à jour.')
  })

  it('transmet motif_annulation=doublon lors du passage au statut annule', async () => {
    mockUpdate({ error: null })

    const { result } = renderHook(() => useUpdateStatutDemande(), {
      wrapper: createWrapper(),
    })

    await act(async () => {
      result.current.mutate({
        demandeId: 'demande-2',
        statut: 'annule',
        notes: null,
        motifAnnulation: 'doublon',
        motifAnnulationAutre: null,
        justificatifDepassement: null,
        justificatifDepassementAutre: null,
      })
    })

    const updateCall = (supabase.from as ReturnType<typeof vi.fn>).mock.results[0].value.update
    expect(updateCall).toHaveBeenCalledWith(
      expect.objectContaining({
        statut: 'annule',
        motif_annulation: 'doublon',
      }),
    )
  })

  it('appelle toast.error sur erreur Supabase', async () => {
    ;(supabase.from as ReturnType<typeof vi.fn>).mockReturnValue({
      update: vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: new Error('DB error') }),
      }),
    })

    const { result } = renderHook(() => useUpdateStatutDemande(), {
      wrapper: createWrapper(),
    })

    await act(async () => {
      result.current.mutate({
        demandeId: 'demande-3',
        statut: 'non_realise',
        notes: null,
        motifAnnulation: null,
        motifAnnulationAutre: null,
        justificatifDepassement: null,
        justificatifDepassementAutre: null,
      })
    })

    expect(toast.error).toHaveBeenCalled()
  })
})
