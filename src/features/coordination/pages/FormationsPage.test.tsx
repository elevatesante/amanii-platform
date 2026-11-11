import { render, screen, act, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FormationsPage } from './FormationsPage'
import type { FormationAvecStats } from '../types'

// ── Mocks hooks ───────────────────────────────────────────────────────────────

vi.mock('../hooks/useFormations', () => ({
  useFormationsCatalogue: vi.fn(() => ({ data: [], isLoading: false, isError: false })),
  useFormationDetail:     vi.fn(() => ({ data: [], isLoading: false })),
  useCreateFormation:     vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useDeleteFormation:     vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useReorderFormation:    vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
}))

vi.mock('@/components/ui', () => ({
  Button: ({
    children,
    onClick,
    disabled,
    loading,
    variant,
    fullWidth,
    ...rest
  }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
    children: React.ReactNode
    loading?: boolean
    variant?: string
    fullWidth?: boolean
  }) => (
    <button onClick={onClick} disabled={disabled ?? loading} data-variant={variant} {...rest}>
      {children}
    </button>
  ),
  EmptyState: ({ title, description }: { title: string; description?: string }) => (
    <div data-testid="empty-state">
      <p>{title}</p>
      {description && <p>{description}</p>}
    </div>
  ),
  Skeleton: ({ className }: { className?: string }) => (
    <div data-testid="skeleton" className={className} />
  ),
  Modal: ({
    isOpen,
    title,
    children,
    onConfirm,
    onClose,
    confirmLabel,
    cancelLabel,
  }: {
    isOpen: boolean
    title: string
    children?: React.ReactNode
    onConfirm?: () => void
    onClose: () => void
    confirmLabel?: string
    cancelLabel?: string
  }) => {
    if (!isOpen) return null
    return (
      <div data-testid="modal">
        <p>{title}</p>
        <div>{children}</div>
        {onConfirm && <button onClick={onConfirm}>{confirmLabel ?? 'Confirmer'}</button>}
        <button onClick={onClose}>{cancelLabel ?? 'Annuler'}</button>
      </div>
    )
  },
  toast: { success: vi.fn(), error: vi.fn() },
}))

// ── Imports après mocks ────────────────────────────────────────────────────────

import {
  useFormationsCatalogue,
  useCreateFormation,
  useDeleteFormation,
} from '../hooks/useFormations'

// ── Fixtures ───────────────────────────────────────────────────────────────────

function makeFormation(overrides: Partial<FormationAvecStats> = {}): FormationAvecStats {
  return {
    id: 'f-1',
    intitule: 'Formation test',
    description: null,
    date_formation: '2026-06-01',
    created_at: '2026-06-01T00:00:00Z',
    created_by: null,
    lien_drive: null,
    ordre: 1,
    nbCompletes: 2,
    tauxCompletion: 50,
    ...overrides,
  }
}

// ── Tests composant ────────────────────────────────────────────────────────────

describe('FormationsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useFormationsCatalogue).mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
    } as ReturnType<typeof useFormationsCatalogue>)
  })

  it('AC-1 — rendu basique : data-testid présent', () => {
    render(<FormationsPage />)
    expect(screen.getByTestId('formations-page')).toBeInTheDocument()
  })

  it('AC-1 — liste de formations affichée quand données disponibles', () => {
    const f1 = makeFormation({ id: 'f-1', intitule: 'Formation Alpha' })
    const f2 = makeFormation({ id: 'f-2', intitule: 'Formation Beta' })
    vi.mocked(useFormationsCatalogue).mockReturnValue({
      data: [f1, f2],
      isLoading: false,
      isError: false,
    } as ReturnType<typeof useFormationsCatalogue>)

    render(<FormationsPage />)
    expect(screen.getByText('Formation Alpha')).toBeInTheDocument()
    expect(screen.getByText('Formation Beta')).toBeInTheDocument()
  })

  it('AC-4 — bouton "Les plus complétées" → tri par nbCompletes décroissant', async () => {
    const user = userEvent.setup()
    const f1 = makeFormation({ id: 'f-1', intitule: 'Peu complétée', nbCompletes: 1 })
    const f2 = makeFormation({ id: 'f-2', intitule: 'Très complétée', nbCompletes: 10 })
    vi.mocked(useFormationsCatalogue).mockReturnValue({
      data: [f1, f2],
      isLoading: false,
      isError: false,
    } as ReturnType<typeof useFormationsCatalogue>)

    render(<FormationsPage />)
    const triBtn = screen.getByRole('button', { name: /les plus complétées/i })
    await user.click(triBtn)

    const cards = screen.getAllByRole('button', { name: /supprimer la formation/i })
    expect(cards[0]).toHaveAttribute('aria-label', 'Supprimer la formation Très complétée')
    expect(cards[1]).toHaveAttribute('aria-label', 'Supprimer la formation Peu complétée')
  })

  it('AC-6 — EmptyState affiché quand catalogue vide', () => {
    vi.mocked(useFormationsCatalogue).mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
    } as ReturnType<typeof useFormationsCatalogue>)

    render(<FormationsPage />)
    expect(screen.getByTestId('empty-state')).toBeInTheDocument()
    expect(screen.getByText(/aucune formation dans le catalogue/i)).toBeInTheDocument()
  })

  it('AC-6 — Skeleton affiché si isLoading = true (après 300ms)', async () => {
    vi.useFakeTimers()
    vi.mocked(useFormationsCatalogue).mockReturnValue({
      data: [],
      isLoading: true,
      isError: false,
    } as ReturnType<typeof useFormationsCatalogue>)

    render(<FormationsPage />)
    expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument()

    await act(async () => {
      vi.advanceTimersByTime(300)
    })

    expect(screen.getAllByTestId('skeleton').length).toBeGreaterThan(0)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('AC-3 — clic "Supprimer" → modal de confirmation visible', async () => {
    const user = userEvent.setup()
    const f = makeFormation({ intitule: 'Formation à supprimer' })
    vi.mocked(useFormationsCatalogue).mockReturnValue({
      data: [f],
      isLoading: false,
      isError: false,
    } as ReturnType<typeof useFormationsCatalogue>)

    render(<FormationsPage />)
    const supprimerBtn = screen.getByRole('button', { name: /supprimer la formation Formation à supprimer/i })
    await user.click(supprimerBtn)

    const modal = screen.getByTestId('modal')
    expect(modal).toBeInTheDocument()
    expect(within(modal).getByText(/formation à supprimer/i)).toBeInTheDocument()
    expect(within(modal).getByText(/irréversible/i)).toBeInTheDocument()
  })
})

// ── Tests mutations ────────────────────────────────────────────────────────────

describe('useCreateFormation mutation (via hook mock)', () => {
  it('5.10 — mutate appelé avec les bons paramètres', async () => {
    const mutateMock = vi.fn()
    vi.mocked(useCreateFormation).mockReturnValue({
      mutate: mutateMock,
      isPending: false,
    } as ReturnType<typeof useCreateFormation>)
    vi.mocked(useFormationsCatalogue).mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
    } as ReturnType<typeof useFormationsCatalogue>)

    const user = userEvent.setup()
    render(<FormationsPage />)

    await user.click(screen.getByRole('button', { name: /ajouter une formation/i }))

    const intituleInput = screen.getByRole('textbox', { name: /intitulé de la formation/i })
    await user.type(intituleInput, 'Ma formation')

    await user.click(screen.getByRole('button', { name: /^ajouter$/i }))

    expect(mutateMock).toHaveBeenCalledWith(
      expect.objectContaining({ intitule: 'Ma formation' }),
      expect.any(Object),
    )
  })
})

describe('useDeleteFormation mutation (via hook mock)', () => {
  it('5.11 — mutate appelé avec le bon formationId', async () => {
    const mutateMock = vi.fn()
    vi.mocked(useDeleteFormation).mockReturnValue({
      mutate: mutateMock,
      isPending: false,
    } as ReturnType<typeof useDeleteFormation>)
    const f = makeFormation({ id: 'f-target', intitule: 'Formation cible' })
    vi.mocked(useFormationsCatalogue).mockReturnValue({
      data: [f],
      isLoading: false,
      isError: false,
    } as ReturnType<typeof useFormationsCatalogue>)

    const user = userEvent.setup()
    render(<FormationsPage />)

    await user.click(screen.getByRole('button', { name: /supprimer la formation Formation cible/i }))

    const modal = screen.getByTestId('modal')
    const confirmBtn = within(modal).getByRole('button', { name: /supprimer/i })
    await user.click(confirmBtn)

    expect(mutateMock).toHaveBeenCalledWith(
      'f-target',
      expect.any(Object),
    )
  })
})
