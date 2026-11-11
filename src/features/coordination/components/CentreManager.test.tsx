import { render, screen, fireEvent, act } from '@testing-library/react'
import { CentreManager } from './CentreManager'
import type { CentreSante } from '../types'

vi.mock('../hooks/useCentresSante', () => ({
  useCentresSante: vi.fn(),
  useCreateCentre: vi.fn(),
  useUpdateCentre: vi.fn(),
  useDeleteCentre: vi.fn(),
}))

import {
  useCentresSante,
  useCreateCentre,
  useUpdateCentre,
  useDeleteCentre,
} from '../hooks/useCentresSante'

const mockMutation = { mutate: vi.fn(), isPending: false }

beforeEach(() => {
  vi.clearAllMocks()
})

function makeCentre(overrides?: Partial<CentreSante>): CentreSante {
  return {
    id: 'centre-001',
    nom: 'CHU Cocody',
    ville: 'Abidjan',
    localite: 'Cocody',
    telephone: '+22522441234',
    actif: true,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

function setupMocks(override?: {
  data?: CentreSante[]
  isLoading?: boolean
  isError?: boolean
}) {
  vi.mocked(useCentresSante).mockReturnValue({
    data: override?.data ?? [],
    isLoading: override?.isLoading ?? false,
    isError: override?.isError ?? false,
  } as ReturnType<typeof useCentresSante>)
  vi.mocked(useCreateCentre).mockReturnValue(mockMutation as ReturnType<typeof useCreateCentre>)
  vi.mocked(useUpdateCentre).mockReturnValue(mockMutation as ReturnType<typeof useUpdateCentre>)
  vi.mocked(useDeleteCentre).mockReturnValue(mockMutation as ReturnType<typeof useDeleteCentre>)
}

// ── AC-1 — Rendu basique ──────────────────────────────────────────────────────

describe('CentreManager — rendu basique (AC-1)', () => {
  it('affiche data-testid="centre-manager"', () => {
    setupMocks({ data: [] })
    render(<CentreManager />)
    expect(screen.getByTestId('centre-manager')).toBeInTheDocument()
  })

  it('affiche la liste des centres quand des données sont disponibles', () => {
    const centres = [
      makeCentre({ id: 'c1', nom: 'CHU Cocody', ville: 'Abidjan' }),
      makeCentre({ id: 'c2', nom: 'Centre de Santé Abobo', ville: 'Abidjan', localite: 'Abobo' }),
    ]
    setupMocks({ data: centres })
    render(<CentreManager />)
    expect(screen.getByText('CHU Cocody')).toBeInTheDocument()
    expect(screen.getByText('Centre de Santé Abobo')).toBeInTheDocument()
  })

  it(`filtre par ville : taper "Abidjan" n'affiche pas les centres d'autres villes`, () => {
    const centres = [
      makeCentre({ id: 'c1', nom: 'CHU Cocody', ville: 'Abidjan' }),
      makeCentre({ id: 'c2', nom: 'Centre Bouaké', ville: 'Bouaké', localite: null, telephone: null }),
    ]
    setupMocks({ data: centres })
    render(<CentreManager />)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Abidjan' } })
    expect(screen.getByText('CHU Cocody')).toBeInTheDocument()
    expect(screen.queryByText('Centre Bouaké')).not.toBeInTheDocument()
  })
})

// ── AC-5 — États de chargement et vide ───────────────────────────────────────

describe('CentreManager — états vide et chargement (AC-5)', () => {
  it('affiche EmptyState quand la liste est vide (aucun centre)', () => {
    setupMocks({ data: [] })
    render(<CentreManager />)
    expect(screen.getByText(/aucun centre dans l'annuaire/i)).toBeInTheDocument()
  })

  it('affiche les skeletons après 300ms si isLoading=true', async () => {
    vi.useFakeTimers()
    setupMocks({ isLoading: true, data: undefined })
    render(<CentreManager />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    await act(async () => { vi.advanceTimersByTime(300) })
    await act(async () => { vi.advanceTimersByTime(300) })
    const skeletons = document.querySelectorAll('.h-16.rounded-lg')
    expect(skeletons.length).toBe(3)
    vi.useRealTimers()
  })
})

// ── AC-2 — Ajout d'un centre ─────────────────────────────────────────────────

describe('CentreManager — ajout (AC-2)', () => {
  it('ouvre la modal avec champs vides au clic sur "Ajouter un centre"', () => {
    setupMocks({ data: [] })
    render(<CentreManager />)
    fireEvent.click(screen.getByRole('button', { name: /ajouter un centre/i }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Ajouter un centre' })).toBeInTheDocument()
    const nomInput = screen.getByLabelText(/nom du centre/i) as HTMLInputElement
    expect(nomInput.value).toBe('')
  })
})

// ── AC-3 — Modification d'un centre ──────────────────────────────────────────

describe('CentreManager — modification (AC-3)', () => {
  it('ouvre la modal avec champs pré-remplis au clic sur "Modifier"', () => {
    const centre = makeCentre({ nom: 'CHU Cocody', ville: 'Abidjan', localite: 'Cocody', telephone: '+225' })
    setupMocks({ data: [centre] })
    render(<CentreManager />)
    fireEvent.click(screen.getByLabelText(`Modifier ${centre.nom}`))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('Modifier le centre')).toBeInTheDocument()
    const nomInput = screen.getByLabelText(/nom du centre/i) as HTMLInputElement
    expect(nomInput.value).toBe('CHU Cocody')
  })
})

// ── AC-4 — Suppression d'un centre ───────────────────────────────────────────

describe('CentreManager — suppression (AC-4)', () => {
  it('affiche la modal de confirmation avec le nom du centre au clic sur "Supprimer"', () => {
    const centre = makeCentre({ nom: 'CHU Cocody' })
    setupMocks({ data: [centre] })
    render(<CentreManager />)
    fireEvent.click(screen.getByLabelText(`Supprimer ${centre.nom}`))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText(/supprimer CHU Cocody/i)).toBeInTheDocument()
    expect(screen.getByText(/irréversible/i)).toBeInTheDocument()
  })

  it(`appelle deleteCentre.mutate avec l'id après confirmation`, () => {
    const deleteMutate = vi.fn()
    const centre = makeCentre()
    setupMocks({ data: [centre] })
    vi.mocked(useDeleteCentre).mockReturnValue({ mutate: deleteMutate, isPending: false } as ReturnType<typeof useDeleteCentre>)
    render(<CentreManager />)
    fireEvent.click(screen.getByLabelText(`Supprimer ${centre.nom}`))
    fireEvent.click(screen.getByRole('button', { name: /^supprimer$/i }))
    expect(deleteMutate).toHaveBeenCalledWith(
      centre.id,
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    )
  })
})

// ── Validation formulaire ─────────────────────────────────────────────────────

describe('CentreManager — validation formulaire', () => {
  it('bouton Enregistrer désactivé si nom ou ville vide', () => {
    setupMocks({ data: [] })
    render(<CentreManager />)
    fireEvent.click(screen.getByRole('button', { name: /ajouter un centre/i }))
    expect(screen.getByRole('button', { name: /enregistrer/i })).toBeDisabled()
    fireEvent.change(screen.getByLabelText(/nom du centre/i), { target: { value: 'CHU Test' } })
    expect(screen.getByRole('button', { name: /enregistrer/i })).toBeDisabled()
    fireEvent.change(screen.getByLabelText(/^ville$/i), { target: { value: 'Bouaké' } })
    expect(screen.getByRole('button', { name: /enregistrer/i })).not.toBeDisabled()
  })

  it('appelle createCentre.mutate avec nom et ville après validation', () => {
    const createMutate = vi.fn()
    setupMocks({ data: [] })
    vi.mocked(useCreateCentre).mockReturnValue({ mutate: createMutate, isPending: false } as ReturnType<typeof useCreateCentre>)
    render(<CentreManager />)
    fireEvent.click(screen.getByRole('button', { name: /ajouter un centre/i }))
    fireEvent.change(screen.getByLabelText(/nom du centre/i), { target: { value: 'CHU Test' } })
    fireEvent.change(screen.getByLabelText(/^ville$/i), { target: { value: 'Bouaké' } })
    fireEvent.click(screen.getByRole('button', { name: /enregistrer/i }))
    expect(createMutate).toHaveBeenCalledWith(
      expect.objectContaining({ nom: 'CHU Test', ville: 'Bouaké' }),
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    )
  })
})
