import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PatientesPage } from './PatientesPage'
import { useAdminPatientes } from '@/features/admin/hooks/useAdminPatientes'
import type { AdminPatiente } from '@/features/admin/types'

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock('@/features/admin/hooks/useAdminPatientes', () => ({
  useAdminPatientes: vi.fn(() => ({ data: [], isLoading: false })),
}))

vi.mock('@/components/ui', () => ({
  toast: { error: vi.fn() },
}))

const mockUseAdminPatientes = vi.mocked(useAdminPatientes)

// ── Fixtures ───────────────────────────────────────────────────────────────

function makePatiente(overrides: Partial<AdminPatiente> = {}): AdminPatiente {
  return {
    demandeId: 'dem-001',
    tel: '+2250700000001', // @sensitive
    heureArriveePatiente: '2026-06-15T09:30:00.000Z',
    sfNom: 'Koné',
    sfPrenom: 'Aminata',
    ...overrides,
  }
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe('PatientesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('affiche le titre de la page', () => {
    render(<PatientesPage />)
    expect(screen.getByText(/Patientes/i)).toBeInTheDocument()
  })

  it('affiche le sélecteur de période avec "Tout le temps" par défaut', () => {
    render(<PatientesPage />)
    const select = screen.getByRole('combobox', { name: /Filtrer par période/i })
    expect(select).toBeInTheDocument()
    expect((select as HTMLSelectElement).value).toBe('tout')
  })

  it('affiche la barre de recherche numéro patient', () => {
    render(<PatientesPage />)
    expect(
      screen.getByRole('textbox', { name: /Rechercher un numéro patient/i }),
    ).toBeInTheDocument()
  })

  it('affiche le message vide quand aucune consultation', () => {
    mockUseAdminPatientes.mockReturnValue({ data: [], isLoading: false } as ReturnType<typeof useAdminPatientes>)
    render(<PatientesPage />)
    expect(screen.getByText(/Aucune consultation trouvée/i)).toBeInTheDocument()
  })

  it('affiche les 3 colonnes du tableau', () => {
    render(<PatientesPage />)
    expect(screen.getByText('N° patient')).toBeInTheDocument()
    expect(screen.getByText('Date de consultation')).toBeInTheDocument()
    expect(screen.getByText('Sage-femme')).toBeInTheDocument()
  })

  it('affiche les lignes de consultations', () => {
    mockUseAdminPatientes.mockReturnValue({
      data: [
        makePatiente({ tel: '+2250700000001', sfNom: 'Koné', sfPrenom: 'Aminata' }),
        makePatiente({ demandeId: 'dem-002', tel: '+2250700000002', sfNom: 'Diallo', sfPrenom: 'Fatou' }),
      ],
      isLoading: false,
    } as ReturnType<typeof useAdminPatientes>)
    render(<PatientesPage />)
    expect(screen.getByText('+2250700000001')).toBeInTheDocument()
    expect(screen.getByText('+2250700000002')).toBeInTheDocument()
    expect(screen.getByText(/Aminata Koné/i)).toBeInTheDocument()
    expect(screen.getByText(/Fatou Diallo/i)).toBeInTheDocument()
  })

  it('formate la date de consultation correctement', () => {
    mockUseAdminPatientes.mockReturnValue({
      data: [makePatiente({ heureArriveePatiente: '2026-06-15T09:30:00.000Z' })],
      isLoading: false,
    } as ReturnType<typeof useAdminPatientes>)
    render(<PatientesPage />)
    expect(screen.getByText('15/06/2026 09:30')).toBeInTheDocument()
  })

  it('filtre les patientes par numéro patient (recherche partielle)', async () => {
    const user = userEvent.setup()
    mockUseAdminPatientes.mockReturnValue({
      data: [
        makePatiente({ demandeId: 'dem-001', tel: '+2250700000001' }),
        makePatiente({ demandeId: 'dem-002', tel: '+2250700000002' }),
      ],
      isLoading: false,
    } as ReturnType<typeof useAdminPatientes>)
    render(<PatientesPage />)
    const input = screen.getByRole('textbox', { name: /Rechercher un numéro patient/i })
    await user.type(input, '0001')
    expect(screen.getByText('+2250700000001')).toBeInTheDocument()
    expect(screen.queryByText('+2250700000002')).not.toBeInTheDocument()
  })

  it('filtre insensible à la casse et aux espaces', async () => {
    const user = userEvent.setup()
    mockUseAdminPatientes.mockReturnValue({
      data: [makePatiente({ tel: '+225 07 00 00 0001' })],
      isLoading: false,
    } as ReturnType<typeof useAdminPatientes>)
    render(<PatientesPage />)
    const input = screen.getByRole('textbox', { name: /Rechercher un numéro patient/i })
    await user.type(input, '0700000001')
    expect(screen.getByText('+225 07 00 00 0001')).toBeInTheDocument()
  })

  it('affiche les inputs date uniquement en mode personnalisée', async () => {
    const user = userEvent.setup()
    render(<PatientesPage />)
    // Avant sélection : les inputs date ne doivent pas être présents
    expect(screen.queryByLabelText(/Date de début/i)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/Date de fin/i)).not.toBeInTheDocument()

    const select = screen.getByRole('combobox', { name: /Filtrer par période/i })
    await user.selectOptions(select, 'personnalisee')
    // Après sélection : les inputs date doivent apparaître (type="date", queryByLabelText)
    expect(screen.getByLabelText(/Date de début/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/Date de fin/i)).toBeInTheDocument()
  })

  it('réinitialise les dates perso au changement de période', async () => {
    const user = userEvent.setup()
    render(<PatientesPage />)
    const select = screen.getByRole('combobox', { name: /Filtrer par période/i })
    await user.selectOptions(select, 'personnalisee')
    const inputDebut = screen.getByLabelText(/Date de début/i) as HTMLInputElement
    await user.type(inputDebut, '2026-06-01')
    await user.selectOptions(select, 'mois')
    await user.selectOptions(select, 'personnalisee')
    expect((screen.getByLabelText(/Date de début/i) as HTMLInputElement).value).toBe('')
  })

  it('appelle le hook avec start/end null par défaut (tout le temps)', () => {
    render(<PatientesPage />)
    expect(mockUseAdminPatientes).toHaveBeenCalledWith({ dateDebut: null, dateFin: null })
  })

  it('affiche 8 lignes skeleton si showSkeleton est actif', async () => {
    vi.useFakeTimers()
    mockUseAdminPatientes.mockReturnValue({ data: undefined, isLoading: true } as ReturnType<typeof useAdminPatientes>)
    render(<PatientesPage />)
    // Avancer de 300ms pour déclencher le skeleton
    vi.advanceTimersByTime(300)
    // Force re-render via act
    const { act } = await import('react')
    await act(async () => { vi.runAllTimers() })
    const skeletonCells = document.querySelectorAll('.animate-pulse')
    expect(skeletonCells.length).toBeGreaterThanOrEqual(8)
    vi.useRealTimers()
  })
})
