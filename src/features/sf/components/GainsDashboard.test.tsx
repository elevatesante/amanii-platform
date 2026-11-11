import { render, screen, fireEvent, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { GainsDashboard } from './GainsDashboard'
import type { GainsData, MoisGains } from '@/features/sf/hooks/useGains'

vi.mock('@/features/sf/hooks/useGains', () => ({
  useGains: vi.fn(),
}))

import { useGains } from '@/features/sf/hooks/useGains'

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>
}

const mockMoisCourant: MoisGains = {
  mois: '2026-06-01',
  montant_total_du: 25000,
  nb_teleconseils: 2,
  verse: 15000,
  en_attente: 5000,
  derniere_date_paiement: null,
}

const mockHistoriqueEntry: MoisGains = {
  mois: '2026-05-01',
  montant_total_du: 20000,
  nb_teleconseils: 1,
  verse: 20000,
  en_attente: 0,
  derniere_date_paiement: '2026-05-28',
}

describe('GainsDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('affiche le mois en cours avec les montants formatés FCFA', () => {
    vi.mocked(useGains).mockReturnValue({
      data: { mois_courant: mockMoisCourant, historique: [] },
      isLoading: false,
    } as ReturnType<typeof useGains>)

    render(<GainsDashboard />, { wrapper })

    expect(screen.getByText('Mois en cours')).toBeInTheDocument()
    expect(screen.getByText('25 000 FCFA')).toBeInTheDocument()
    expect(screen.getByText(/Versé : 15 000 FCFA/)).toBeInTheDocument()
    expect(screen.getByText(/En attente : 5 000 FCFA/)).toBeInTheDocument()
  })

  it('affiche 0 FCFA quand tous les montants sont à zéro', () => {
    const zeroed: MoisGains = {
      ...mockMoisCourant,
      montant_total_du: 0,
      verse: 0,
      en_attente: 0,
    }
    vi.mocked(useGains).mockReturnValue({
      data: { mois_courant: zeroed, historique: [] },
      isLoading: false,
    } as ReturnType<typeof useGains>)

    render(<GainsDashboard />, { wrapper })

    // Montant principal + versé + en attente = 3 fois "0 FCFA"
    const zeroes = screen.getAllByText(/0 FCFA/)
    expect(zeroes.length).toBeGreaterThanOrEqual(3)
  })

  it('affiche le mois précédent replié par défaut (contenu caché)', () => {
    vi.mocked(useGains).mockReturnValue({
      data: { mois_courant: mockMoisCourant, historique: [mockHistoriqueEntry] },
      isLoading: false,
    } as ReturnType<typeof useGains>)

    render(<GainsDashboard />, { wrapper })

    // Le label du mois est visible
    expect(screen.getByRole('button', { name: /mai 2026/i })).toBeInTheDocument()
    // Le contenu déplié ne doit pas être visible
    expect(screen.queryByText(/28 mai 2026/)).not.toBeInTheDocument()
    expect(screen.queryByText(/1 téléconseil/)).not.toBeInTheDocument()
  })

  it('déplie le mois précédent au clic et affiche date + nb téléconseils + montant reçu', () => {
    vi.mocked(useGains).mockReturnValue({
      data: { mois_courant: mockMoisCourant, historique: [mockHistoriqueEntry] },
      isLoading: false,
    } as ReturnType<typeof useGains>)

    render(<GainsDashboard />, { wrapper })

    fireEvent.click(screen.getByRole('button', { name: /mai 2026/i }))

    expect(screen.getByText(/28 mai 2026/)).toBeInTheDocument()
    expect(screen.getByText(/1 téléconseil réalisé/)).toBeInTheDocument()
    expect(screen.getByText(/Reçu : 20 000 FCFA/)).toBeInTheDocument()
  })

  it('referme le mois précédent si cliqué une seconde fois', () => {
    vi.mocked(useGains).mockReturnValue({
      data: { mois_courant: mockMoisCourant, historique: [mockHistoriqueEntry] },
      isLoading: false,
    } as ReturnType<typeof useGains>)

    render(<GainsDashboard />, { wrapper })

    const btn = screen.getByRole('button', { name: /mai 2026/i })
    fireEvent.click(btn)
    expect(screen.getByText(/28 mai 2026/)).toBeInTheDocument()

    fireEvent.click(btn)
    expect(screen.queryByText(/28 mai 2026/)).not.toBeInTheDocument()
  })

  it('affiche EmptyState quand aucun gain', () => {
    vi.mocked(useGains).mockReturnValue({
      data: { mois_courant: null, historique: [] } as GainsData,
      isLoading: false,
    } as ReturnType<typeof useGains>)

    render(<GainsDashboard />, { wrapper })

    expect(screen.getByText('Aucun gain pour le moment')).toBeInTheDocument()
    expect(
      screen.getByText(/Vos gains s'afficheront dès votre premier téléconseil réalisé/),
    ).toBeInTheDocument()
  })

  it('affiche le skeleton après 300ms de chargement', async () => {
    vi.useFakeTimers()
    vi.mocked(useGains).mockReturnValue({
      data: undefined,
      isLoading: true,
    } as ReturnType<typeof useGains>)

    render(<GainsDashboard />, { wrapper })

    // Avant 300ms : aucun skeleton visible
    expect(document.querySelector('.animate-shimmer')).not.toBeInTheDocument()

    // 1er act : gate GainsDashboard (300ms) → Skeleton monte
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

  it("affiche 'Aucun paiement enregistré' quand derniere_date_paiement est null", () => {
    const entryNoPaiement: MoisGains = {
      ...mockHistoriqueEntry,
      derniere_date_paiement: null,
    }
    vi.mocked(useGains).mockReturnValue({
      data: { mois_courant: null, historique: [entryNoPaiement] },
      isLoading: false,
    } as ReturnType<typeof useGains>)

    render(<GainsDashboard />, { wrapper })

    fireEvent.click(screen.getByRole('button', { name: /mai 2026/i }))

    expect(screen.getByText('Aucun paiement enregistré')).toBeInTheDocument()
  })
})
