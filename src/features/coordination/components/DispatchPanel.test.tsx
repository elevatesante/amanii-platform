import { render, screen, fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactElement } from 'react'
import { DispatchPanel } from './DispatchPanel'
import type { Demande, SfDisponible } from '../types'

vi.mock('../hooks/useDispatcherSf', () => ({
  useDispatcherSf: () => ({
    mutate: vi.fn(),
    isPending: false,
  }),
}))

vi.mock('../hooks/useReattributionAuto', () => ({
  useArreterDispatch: () => ({
    mutate: vi.fn(),
    isPending: false,
  }),
}))

vi.mock('../hooks/useUpdateStatutDemande', () => ({
  useUpdateStatutDemande: () => ({
    mutate: vi.fn(),
    isPending: false,
  }),
}))

function renderPanel(ui: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: 0 }, mutations: { retry: 0 } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

const baseDemande: Demande = {
  id: 'demande-001',
  identifiant_unique: 'CONS-2026-0001',
  tel: '+22507000000', // @sensitive
  type: 'nouvelle_demande',
  canal: 'whatsapp',
  heure_arrivee_patiente: '2026-06-21T09:00:00Z',
  heure_saisie_systeme: '2026-06-21T09:05:00Z',
  message_patiente: 'Bonjour, j\'ai une question.',
  statut: 'a_faire',
  notes: null,
  created_at: '2026-06-21T09:05:00Z',
  sf_assignee: null,
  service_type: null,
  urgence: false,
}

const sfDisponible: SfDisponible = {
  id: 'sf-001',
  nom: 'Koné',
  prenom: 'Aïssatou',
  contact: null,
  indisponible: false,
  creneaux_today: ['matin', 'soir'],
}

const sfIndisponible: SfDisponible = {
  id: 'sf-002',
  nom: 'Diallo',
  prenom: 'Fatoumata',
  contact: null,
  indisponible: true,
  creneaux_today: [],
}

describe('DispatchPanel — état fermé', () => {
  it('est translaté hors écran si demande=null', () => {
    renderPanel(<DispatchPanel demande={null} onClose={() => {}} sfAll={[]} />)
    const panel = screen.getByTestId('dispatch-panel')
    expect(panel.className).toContain('translate-x-full')
    expect(panel.className).not.toContain('translate-x-0')
  })

  it("n'affiche pas l'overlay si demande=null", () => {
    renderPanel(<DispatchPanel demande={null} onClose={() => {}} sfAll={[]} />)
    expect(screen.queryByTestId('dispatch-panel-overlay')).not.toBeInTheDocument()
  })
})

describe('DispatchPanel — état ouvert', () => {
  it('est visible si demande est fournie', () => {
    renderPanel(<DispatchPanel demande={baseDemande} onClose={() => {}} sfAll={[]} />)
    const panel = screen.getByTestId('dispatch-panel')
    expect(panel.className).toContain('translate-x-0')
    expect(panel.className).not.toContain('translate-x-full')
  })

  it("affiche l'identifiant de la demande", () => {
    renderPanel(
      <DispatchPanel demande={baseDemande} onClose={() => {}} sfAll={[sfDisponible]} />,
    )
    expect(screen.getByText('CONS-2026-0001')).toBeInTheDocument()
  })

  it('affiche le message patiente si présent', () => {
    renderPanel(
      <DispatchPanel demande={baseDemande} onClose={() => {}} sfAll={[sfDisponible]} />,
    )
    expect(screen.getByText("Bonjour, j'ai une question.")).toBeInTheDocument()
  })

  it('affiche les SF disponibles avec leurs créneaux', () => {
    renderPanel(
      <DispatchPanel demande={baseDemande} onClose={() => {}} sfAll={[sfDisponible]} />,
    )
    expect(screen.getByText('Aïssatou Koné')).toBeInTheDocument()
    expect(screen.getByText('Matin')).toBeInTheDocument()
    expect(screen.getByText('Soir')).toBeInTheDocument()
    expect(screen.getByText('Disponible')).toBeInTheDocument()
  })

  it("n'affiche pas les SF indisponibles", () => {
    renderPanel(
      <DispatchPanel
        demande={baseDemande}
        onClose={() => {}}
        sfAll={[sfDisponible, sfIndisponible]}
      />,
    )
    expect(screen.getByText('Aïssatou Koné')).toBeInTheDocument()
    expect(screen.queryByText('Fatoumata Diallo')).not.toBeInTheDocument()
  })

  it('affiche "Aucune sage-femme disponible" si sfAll vide', () => {
    renderPanel(<DispatchPanel demande={baseDemande} onClose={() => {}} sfAll={[]} />)
    expect(screen.getByText('Aucune sage-femme disponible.')).toBeInTheDocument()
  })

  it('appelle onClose au clic sur le bouton X', () => {
    const handleClose = vi.fn()
    renderPanel(
      <DispatchPanel demande={baseDemande} onClose={handleClose} sfAll={[sfDisponible]} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /fermer le panel/i }))
    expect(handleClose).toHaveBeenCalledOnce()
  })
})

describe('DispatchPanel — sélection et dispatch', () => {
  it('ouvre la modal de confirmation au clic sur Dispatcher après sélection SF', () => {
    renderPanel(
      <DispatchPanel demande={baseDemande} onClose={() => {}} sfAll={[sfDisponible]} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /aïssatou koné/i }))
    fireEvent.click(screen.getByRole('button', { name: /dispatcher/i }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText(/assigner ce téléconseil à aïssatou koné/i)).toBeInTheDocument()
  })

  it('le bouton Dispatcher est désactivé si aucune SF sélectionnée', () => {
    renderPanel(
      <DispatchPanel demande={baseDemande} onClose={() => {}} sfAll={[sfDisponible]} />,
    )
    expect(screen.getByRole('button', { name: /dispatcher/i })).toBeDisabled()
  })
})
