import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SagesFemmesPage } from './SagesFemmesPage'
import { getStatutSF } from '../types'
import type { SageFemme } from '../types'

// ── Mocks hooks ───────────────────────────────────────────────────────────────

vi.mock('../hooks/useSagesFemmes', () => ({
  useSagesFemmes:    vi.fn(() => ({ data: [], isLoading: false })),
  useCreateSf:       vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useUpdateSf:       vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useDeactivateSf:   vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useReactivateSf:   vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useDeleteSf:       vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useSfFormations:   vi.fn(() => ({ data: [], isLoading: false })),
  useSfGains:        vi.fn(() => ({ data: [], isLoading: false })),
  useSfDispoSemaine: vi.fn(() => ({ data: [] })),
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
        <button onClick={onConfirm}>{confirmLabel ?? 'Confirmer'}</button>
        <button onClick={onClose}>{cancelLabel ?? 'Annuler'}</button>
      </div>
    )
  },
  toast: { success: vi.fn(), error: vi.fn() },
}))

// ── Imports après mocks ────────────────────────────────────────────────────────

import {
  useSagesFemmes,
  useDeactivateSf,
  useReactivateSf,
} from '../hooks/useSagesFemmes'

// ── Fixtures ───────────────────────────────────────────────────────────────────

function makeSf(overrides: Partial<SageFemme> = {}): SageFemme {
  return {
    id: 'sf-1',
    nom: 'Koffi',
    prenom: 'Aïcha',
    diplome: 'Sage-femme diplômée',
    contact: null,
    langues: null,
    actif: true,
    indisponible: false,
    created_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

// ── Tests composant ────────────────────────────────────────────────────────────

describe('SagesFemmesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useSagesFemmes).mockReturnValue({ data: [], isLoading: false } as ReturnType<typeof useSagesFemmes>)
  })

  it('AC-1 — rendu basique : data-testid présent', () => {
    render(<SagesFemmesPage />)
    expect(screen.getByTestId('sages-femmes-page')).toBeInTheDocument()
  })

  it('AC-1 — filtre "Actives" : seules les SF actives visibles', async () => {
    const user = userEvent.setup()
    const active = makeSf({ id: 'sf-1', prenom: 'Aïcha', actif: true })
    const inactive = makeSf({ id: 'sf-2', prenom: 'Fatou', actif: false })
    vi.mocked(useSagesFemmes).mockReturnValue({ data: [active, inactive], isLoading: false } as ReturnType<typeof useSagesFemmes>)

    render(<SagesFemmesPage />)
    const select = screen.getByRole('combobox', { name: /filtrer par statut/i })
    await user.selectOptions(select, 'actives')

    expect(screen.getByText(/Aïcha/)).toBeInTheDocument()
    expect(screen.queryByText(/Fatou/)).not.toBeInTheDocument()
  })

  it('AC-1 — filtre "Inactives" : seules les SF inactives visibles', async () => {
    const user = userEvent.setup()
    const active = makeSf({ id: 'sf-1', prenom: 'Aïcha', actif: true })
    const inactive = makeSf({ id: 'sf-2', prenom: 'Fatou', actif: false })
    vi.mocked(useSagesFemmes).mockReturnValue({ data: [active, inactive], isLoading: false } as ReturnType<typeof useSagesFemmes>)

    render(<SagesFemmesPage />)
    const select = screen.getByRole('combobox', { name: /filtrer par statut/i })
    await user.selectOptions(select, 'inactives')

    expect(screen.queryByText(/Aïcha/)).not.toBeInTheDocument()
    expect(screen.getByText(/Fatou/)).toBeInTheDocument()
  })

  it('AC-1 — barre de recherche filtre par nom (case-insensitive)', async () => {
    const user = userEvent.setup()
    const sf1 = makeSf({ id: 'sf-1', prenom: 'Aïcha', nom: 'Koffi' })
    const sf2 = makeSf({ id: 'sf-2', prenom: 'Marie', nom: 'Diallo' })
    vi.mocked(useSagesFemmes).mockReturnValue({ data: [sf1, sf2], isLoading: false } as ReturnType<typeof useSagesFemmes>)

    render(<SagesFemmesPage />)
    const input = screen.getByRole('textbox', { name: /rechercher une sage-femme/i })
    await user.type(input, 'diallo')

    expect(screen.queryByText(/Aïcha/)).not.toBeInTheDocument()
    expect(screen.getByText(/Marie/)).toBeInTheDocument()
  })

  it('AC-1 — SF actives affichées avant SF inactives', () => {
    const inactive = makeSf({ id: 'sf-1', prenom: 'AAA', nom: 'Premier', actif: false })
    const active = makeSf({ id: 'sf-2', prenom: 'ZZZ', nom: 'Dernier', actif: true })
    vi.mocked(useSagesFemmes).mockReturnValue({ data: [inactive, active], isLoading: false } as ReturnType<typeof useSagesFemmes>)

    render(<SagesFemmesPage />)
    const buttons = screen.getAllByRole('button').filter((b) =>
      b.className?.includes('text-left'),
    )
    // La SF active (ZZZ) doit apparaître avant l'inactive (AAA)
    expect(buttons[0]).toHaveTextContent('ZZZ')
    expect(buttons[1]).toHaveTextContent('AAA')
  })

  it('AC-5 — SF inactive : badge "Inactif" visible dans la liste', () => {
    const inactive = makeSf({ actif: false })
    vi.mocked(useSagesFemmes).mockReturnValue({ data: [inactive], isLoading: false } as ReturnType<typeof useSagesFemmes>)

    render(<SagesFemmesPage />)
    expect(screen.getByText('Inactif')).toBeInTheDocument()
  })

  it('AC-8 — EmptyState affiché quand liste vide après filtre', async () => {
    const user = userEvent.setup()
    const sf = makeSf({ actif: true })
    vi.mocked(useSagesFemmes).mockReturnValue({ data: [sf], isLoading: false } as ReturnType<typeof useSagesFemmes>)

    render(<SagesFemmesPage />)
    const select = screen.getByRole('combobox', { name: /filtrer par statut/i })
    await user.selectOptions(select, 'inactives')

    expect(screen.getByTestId('empty-state')).toBeInTheDocument()
  })
})

// ── Tests fonction pure getStatutSF ────────────────────────────────────────────

describe('getStatutSF', () => {
  it('SF actif et disponible → "actif"', () => {
    expect(getStatutSF(makeSf({ actif: true, indisponible: false }))).toBe('actif')
  })

  it('SF actif et indisponible → "indisponible"', () => {
    expect(getStatutSF(makeSf({ actif: true, indisponible: true }))).toBe('indisponible')
  })

  it('SF inactif → "inactif"', () => {
    expect(getStatutSF(makeSf({ actif: false, indisponible: false }))).toBe('inactif')
  })
})

// ── Tests mutations (vérification des appels Supabase) ─────────────────────────

describe('useCreateSf mutation (via hook mock)', () => {
  it('6.11 — mutate est appelé avec les bons paramètres', async () => {
    const mutateMock = vi.fn()
    const { useCreateSf } = await import('../hooks/useSagesFemmes')
    vi.mocked(useCreateSf).mockReturnValue({ mutate: mutateMock, isPending: false } as ReturnType<typeof useCreateSf>)

    const user = userEvent.setup()
    render(<SagesFemmesPage />)

    // Ouvrir la modal création
    const createBtn = screen.getByRole('button', { name: /créer un profil SF/i })
    await user.click(createBtn)

    // Remplir les champs
    await user.type(screen.getByRole('textbox', { name: /^Nom$/i }), 'Koffi')
    await user.type(screen.getByRole('textbox', { name: /^Prénom$/i }), 'Aïcha')
    await user.click(screen.getByRole('button', { name: /générer les identifiants/i }))

    expect(mutateMock).toHaveBeenCalledWith(
      expect.objectContaining({ nom: 'Koffi', prenom: 'Aïcha' }),
      expect.any(Object),
    )
  })
})

describe('useDeactivateSf mutation (via hook mock)', () => {
  it('6.12 — mutate est appelé avec le bon sfId', async () => {
    const deactivateMutateMock = vi.fn()
    vi.mocked(useDeactivateSf).mockReturnValue({ mutate: deactivateMutateMock, isPending: false } as ReturnType<typeof useDeactivateSf>)
    vi.mocked(useReactivateSf).mockReturnValue({ mutate: vi.fn(), isPending: false } as ReturnType<typeof useReactivateSf>)

    const sf = makeSf({ id: 'sf-target', prenom: 'Test', nom: 'Désactiver', actif: true })
    vi.mocked(useSagesFemmes).mockReturnValue({ data: [sf], isLoading: false } as ReturnType<typeof useSagesFemmes>)

    const user = userEvent.setup()
    render(<SagesFemmesPage />)

    // Cliquer sur la card pour ouvrir le panneau
    await user.click(screen.getByRole('button', { name: /Test Désactiver/i }))

    // Cliquer sur "Désactiver" dans le panneau (premier bouton avec ce nom)
    const [deactivateBtn] = screen.getAllByRole('button', { name: /^Désactiver$/i })
    await user.click(deactivateBtn)

    // La modal s'ouvre — confirmer via le bouton dans la modal (data-testid="modal")
    const modal = screen.getByTestId('modal')
    const confirmBtn = modal.querySelector('button:first-of-type') as HTMLButtonElement
    await user.click(confirmBtn)

    expect(deactivateMutateMock).toHaveBeenCalledWith(
      'sf-target',
      expect.any(Object),
    )
  })
})
