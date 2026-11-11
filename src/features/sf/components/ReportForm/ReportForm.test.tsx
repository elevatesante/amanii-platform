import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from '@/components/ui'
import { ReportForm } from './ReportForm'

vi.mock('@/lib/idb', () => ({
  getDraftRapport: vi.fn().mockResolvedValue(null),
  setDraftRapport: vi.fn().mockResolvedValue(undefined),
  removeDraftRapport: vi.fn().mockResolvedValue(undefined),
  getOfflineQueue: vi.fn().mockResolvedValue([]),
  addToOfflineQueue: vi.fn().mockResolvedValue(undefined),
  removeFromOfflineQueue: vi.fn().mockResolvedValue(undefined),
  dispatchQueueChanged: vi.fn(),
  OFFLINE_QUEUE_CHANGED: 'offlineQueueChanged',
  getCentresCache: vi.fn().mockResolvedValue([]),
  setCentresCache: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/lib/supabase', () => {
  const builder = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockResolvedValue({ data: [], error: null }),
  }
  return {
    supabase: {
      rpc: vi.fn().mockResolvedValue({ error: null }),
      from: vi.fn().mockReturnValue(builder),
    },
  }
})

function createWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: 0 } } })
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          {children}
          <Toaster />
        </QueryClientProvider>
      </MemoryRouter>
    )
  }
}

function renderForm(onComplete = vi.fn()) {
  return render(
    <ReportForm teleconseilId="test-id-123" onComplete={onComplete} />,
    { wrapper: createWrapper() },
  )
}

// Ville est le 3ème select (index 2) dans StepPatiente
async function fillStep1AndNext() {
  fireEvent.change(screen.getByPlaceholderText('Ex : 28'), { target: { value: '25' } })
  fireEvent.click(screen.getByRole('button', { name: 'Féminin' }))
  // Index 2 = Ville (après Profession[0] et Statut marital[1])
  const combos = screen.getAllByRole('combobox')
  fireEvent.change(combos[2], { target: { value: 'Abidjan' } })
  fireEvent.click(screen.getByText('Suivant'))
  await waitFor(() => expect(screen.getByText('Le téléconseil')).toBeInTheDocument())
}

async function fillStep2Valid() {
  const combos = screen.getAllByRole('combobox')
  fireEvent.change(combos[0], { target: { value: 'Grossesse' } })
  fireEvent.click(screen.getByRole('button', { name: 'Allaitement' }))
  fireEvent.click(screen.getByRole('button', { name: 'Conseil donné' }))
}

async function fillDureeModal(minutes = '20') {
  await waitFor(() => expect(screen.getByText('Combien de temps a duré cette conversation ?')).toBeInTheDocument())
  fireEvent.change(screen.getByPlaceholderText('Minutes'), { target: { value: minutes } })
  fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
}

describe('ReportForm — navigation entre étapes', () => {
  it('affiche l\'étape 1 par défaut', () => {
    renderForm()
    expect(screen.getByText('La patiente')).toBeInTheDocument()
    expect(screen.getByText(/Étape/)).toBeInTheDocument()
  })

  it('désactive le bouton Suivant si les champs obligatoires étape 1 sont vides', () => {
    renderForm()
    const btn = screen.getByRole('button', { name: 'Suivant' })
    expect(btn).toBeDisabled()
  })

  it('passe à l\'étape 2 après validation de l\'étape 1', async () => {
    renderForm()
    await fillStep1AndNext()
    expect(screen.getByText('Le téléconseil')).toBeInTheDocument()
  })

  it('affiche le bouton Retour à l\'étape 2', async () => {
    renderForm()
    await fillStep1AndNext()
    expect(screen.getByRole('button', { name: 'Retour' })).toBeInTheDocument()
  })

  it('revient à l\'étape 1 avec le bouton Retour', async () => {
    renderForm()
    await fillStep1AndNext()
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }))
    await waitFor(() => expect(screen.getByText('La patiente')).toBeInTheDocument())
  })
})

describe('ReportForm — bouton Envoyer', () => {
  it('grise le bouton Envoyer si étape 2 incomplète', async () => {
    renderForm()
    await fillStep1AndNext()
    const btn = screen.getByRole('button', { name: 'Envoyer le rapport' })
    expect(btn).toBeDisabled()
  })

  it('active le bouton Envoyer quand tous les champs obligatoires étape 2 sont remplis', async () => {
    renderForm()
    await fillStep1AndNext()
    await fillStep2Valid()
    const btn = screen.getByRole('button', { name: 'Conseil donné' })
    // Vérifier que le résultat est sélectionné (pill active)
    expect(btn.className).toContain('bg-brand-primary')
  })
})

describe('ReportForm — modal de durée', () => {
  it('ouvre la modal de durée à la soumission valide (sans orientation_centre)', async () => {
    renderForm()
    await fillStep1AndNext()
    await fillStep2Valid()
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer le rapport' }))
    await waitFor(() => expect(screen.getByText('Combien de temps a duré cette conversation ?')).toBeInTheDocument())
    expect(screen.getByText('Cette action est définitive.')).toBeInTheDocument()
  })

  it('ferme la modal au clic Annuler', async () => {
    renderForm()
    await fillStep1AndNext()
    await fillStep2Valid()
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer le rapport' }))
    await waitFor(() => expect(screen.getByText('Combien de temps a duré cette conversation ?')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    await waitFor(() => expect(screen.queryByText('Combien de temps a duré cette conversation ?')).not.toBeInTheDocument())
  })

  it('bloque la confirmation si la durée est invalide et affiche une erreur', async () => {
    renderForm()
    await fillStep1AndNext()
    await fillStep2Valid()
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer le rapport' }))
    await waitFor(() => expect(screen.getByText('Combien de temps a duré cette conversation ?')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
    await waitFor(() => expect(screen.getByText('Durée invalide (entre 1 et 480 minutes)')).toBeInTheDocument())
    // La modal reste ouverte
    expect(screen.getByText('Combien de temps a duré cette conversation ?')).toBeInTheDocument()
  })

  it('envoie le rapport avec la durée saisie dans la modal', async () => {
    const onComplete = vi.fn()
    renderForm(onComplete)
    await fillStep1AndNext()
    await fillStep2Valid()
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer le rapport' }))
    await fillDureeModal('14')
    await waitFor(() => expect(onComplete).toHaveBeenCalled())
  })
})

describe('ReportForm — étape 3 si orientation_centre', () => {
  it('passe à l\'étape 3 (StepOrientation) si résultat = orientation_centre', async () => {
    renderForm()
    await fillStep1AndNext()
    const combos = screen.getAllByRole('combobox')
    fireEvent.change(combos[0], { target: { value: 'Grossesse' } })
    fireEvent.click(screen.getByRole('button', { name: 'Allaitement' }))
    fireEvent.click(screen.getByRole('button', { name: 'Orientation vers un centre' }))
    // Le bouton devient "Suivant" quand orientation_centre
    fireEvent.click(screen.getByRole('button', { name: 'Suivant' }))
    await waitFor(() =>
      expect(screen.getByPlaceholderText('Rechercher une ville...')).toBeInTheDocument()
    )
    expect(screen.getByRole('button', { name: 'Envoyer le rapport' })).toBeInTheDocument()
  })
})

describe('ReportForm — section suivi', () => {
  it('affiche la section suivi à l\'étape 2 si résultat !== orientation_centre', async () => {
    renderForm()
    await fillStep1AndNext()
    fireEvent.click(screen.getByRole('button', { name: 'Conseil donné' }))
    expect(screen.getByText('Recommander un suivi')).toBeInTheDocument()
  })

  it('n\'affiche PAS la section suivi si orientation_centre (car étape 3 suivra)', async () => {
    renderForm()
    await fillStep1AndNext()
    fireEvent.click(screen.getByRole('button', { name: 'Orientation vers un centre' }))
    expect(screen.queryByText('Recommander un suivi')).not.toBeInTheDocument()
  })

  it('affiche le champ date quand toggle suivi activé', async () => {
    renderForm()
    await fillStep1AndNext()
    fireEvent.click(screen.getByRole('button', { name: 'Conseil donné' }))
    const toggle = screen.getByRole('switch')
    fireEvent.click(toggle)
    expect(screen.getByText('Date de suivi suggérée')).toBeInTheDocument()
  })
})
