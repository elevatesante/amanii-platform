import { render, screen, fireEvent, act, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { FormationsView } from './FormationsView'
import type { FormationAvecStatut } from '@/features/sf/hooks/useFormations'

vi.mock('@/features/sf/hooks/useFormations', () => ({
  useFormations: vi.fn(),
  useMarquerFormationComplete: vi.fn(),
}))

import { useFormations, useMarquerFormationComplete } from '@/features/sf/hooks/useFormations'

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>
}

const mockMutate = vi.fn()
const defaultMutation = {
  mutate: mockMutate,
  isPending: false,
} as unknown as ReturnType<typeof useMarquerFormationComplete>

const mockFormationAFaire: FormationAvecStatut = {
  id: 'f1',
  intitule: 'Formation premiers secours',
  description: null,
  date_formation: '2026-07-15',
  completee: false,
  completed_at: null,
}

const mockFormationCompletee: FormationAvecStatut = {
  id: 'f2',
  intitule: 'Formation communication patiente',
  description: null,
  date_formation: '2026-06-01',
  completee: true,
  completed_at: '2026-06-10T10:00:00Z',
}

describe('FormationsView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useMarquerFormationComplete).mockReturnValue(defaultMutation)
  })

  it('affiche EmptyState quand aucune formation', () => {
    vi.mocked(useFormations).mockReturnValue({
      data: [],
      isLoading: false,
    } as ReturnType<typeof useFormations>)

    render(<FormationsView />, { wrapper })

    expect(screen.getByText('Aucune formation disponible pour le moment.')).toBeInTheDocument()
  })

  it('affiche la liste des formations avec intitulé, date et badge statut', () => {
    vi.mocked(useFormations).mockReturnValue({
      data: [mockFormationAFaire, mockFormationCompletee],
      isLoading: false,
    } as ReturnType<typeof useFormations>)

    render(<FormationsView />, { wrapper })

    expect(screen.getByText('Formation premiers secours')).toBeInTheDocument()
    expect(screen.getByText('15 juillet 2026')).toBeInTheDocument()
    expect(screen.getByText('Formation communication patiente')).toBeInTheDocument()
    expect(screen.getByText('1 juin 2026')).toBeInTheDocument()
    expect(screen.getByText('À faire')).toBeInTheDocument()
    expect(screen.getByText('Complétée')).toBeInTheDocument()
  })

  it('affiche les formations À faire avant les Complétées', () => {
    vi.mocked(useFormations).mockReturnValue({
      data: [mockFormationAFaire, mockFormationCompletee],
      isLoading: false,
    } as ReturnType<typeof useFormations>)

    render(<FormationsView />, { wrapper })

    const titres = screen.getAllByRole('paragraph').map(el => el.textContent)
    const idxAFaire = titres.findIndex(t => t?.includes('premiers secours'))
    const idxCompletee = titres.findIndex(t => t?.includes('communication patiente'))
    expect(idxAFaire).toBeLessThan(idxCompletee)
  })

  it('affiche le bouton Marquer sur les formations À faire, absent sur Complétées', () => {
    vi.mocked(useFormations).mockReturnValue({
      data: [mockFormationAFaire, mockFormationCompletee],
      isLoading: false,
    } as ReturnType<typeof useFormations>)

    render(<FormationsView />, { wrapper })

    const boutons = screen.getAllByRole('button', { name: /Marquer comme complétée/ })
    expect(boutons).toHaveLength(1)
  })

  it('clic sur le bouton ouvre la modal de confirmation', () => {
    vi.mocked(useFormations).mockReturnValue({
      data: [mockFormationAFaire],
      isLoading: false,
    } as ReturnType<typeof useFormations>)

    render(<FormationsView />, { wrapper })

    fireEvent.click(screen.getByRole('button', { name: /Marquer comme complétée/ }))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('Confirmer la complétion')).toBeInTheDocument()
  })

  it('clic Annuler ferme la modal sans appeler la mutation', () => {
    vi.mocked(useFormations).mockReturnValue({
      data: [mockFormationAFaire],
      isLoading: false,
    } as ReturnType<typeof useFormations>)

    render(<FormationsView />, { wrapper })

    fireEvent.click(screen.getByRole('button', { name: /Marquer comme complétée/ }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(mockMutate).not.toHaveBeenCalled()
  })

  it('clic Confirmer dans la modal appelle la mutation avec le bon id', () => {
    vi.mocked(useFormations).mockReturnValue({
      data: [mockFormationAFaire],
      isLoading: false,
    } as ReturnType<typeof useFormations>)

    render(<FormationsView />, { wrapper })

    fireEvent.click(screen.getByRole('button', { name: /Marquer comme complétée/ }))

    const dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: /Marquer comme complétée/ }))

    expect(mockMutate).toHaveBeenCalledWith('f1', expect.any(Object))
  })

  it('affiche le skeleton après 300ms si isLoading=true', async () => {
    vi.useFakeTimers()

    vi.mocked(useFormations).mockReturnValue({
      data: [],
      isLoading: true,
    } as ReturnType<typeof useFormations>)

    render(<FormationsView />, { wrapper })

    expect(document.querySelector('.animate-shimmer')).not.toBeInTheDocument()

    // 1er act : gate FormationsView (300ms) → Skeleton monte
    await act(async () => {
      vi.advanceTimersByTime(350)
    })
    // 2e act : timer interne Skeleton (300ms) → shimmer visible
    await act(async () => {
      vi.advanceTimersByTime(350)
    })

    expect(document.querySelector('.animate-shimmer')).toBeInTheDocument()

    vi.useRealTimers()
  })

  it('n\'affiche pas la date si date_formation est null', () => {
    const formationSansDate: FormationAvecStatut = {
      ...mockFormationAFaire,
      date_formation: null,
    }

    vi.mocked(useFormations).mockReturnValue({
      data: [formationSansDate],
      isLoading: false,
    } as ReturnType<typeof useFormations>)

    render(<FormationsView />, { wrapper })

    expect(screen.getByText('Formation premiers secours')).toBeInTheDocument()
    expect(screen.queryByText(/juillet/)).not.toBeInTheDocument()
  })
})
