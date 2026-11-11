import { render, screen, fireEvent } from '@testing-library/react'
import { ConsultCard } from './ConsultCard'
import type { Teleconseil } from '@/features/sf/hooks/useTeleconseils'

const baseConseil: Teleconseil = {
  id: 'abc-123',
  statut: 'accepte',
  heure_dispatch: '2026-06-19T10:00:00Z',
  heure_expiration: null,
  action_sf: null,
  message_patiente: null,
  rapports_conseil: { service: 'Maternité', motifs: ['Douleur'] },
}

describe('ConsultCard — statut standard', () => {
  it('affiche service, motif et badge de statut', () => {
    render(<ConsultCard teleconseil={baseConseil} onTap={() => {}} />)
    expect(screen.getByText('Maternité')).toBeInTheDocument()
    expect(screen.getByText('Douleur')).toBeInTheDocument()
    expect(screen.getByText('Confirmé')).toBeInTheDocument()
  })

  it('affiche "—" si pas de rapport conseil', () => {
    const conseil: Teleconseil = { ...baseConseil, rapports_conseil: null }
    render(<ConsultCard teleconseil={conseil} onTap={() => {}} />)
    expect(screen.getAllByText('—')).toHaveLength(2) // service + motif
  })

  it('appelle onTap au clic sur la carte', () => {
    const handleTap = vi.fn()
    render(<ConsultCard teleconseil={baseConseil} onTap={handleTap} />)
    fireEvent.click(screen.getByText('Maternité'))
    expect(handleTap).toHaveBeenCalledOnce()
  })

  it('n\'affiche pas les boutons Accepter/Refuser pour les statuts non en_attente_sf', () => {
    render(<ConsultCard teleconseil={baseConseil} onTap={() => {}} />)
    expect(screen.queryByText('Accepter')).not.toBeInTheDocument()
    expect(screen.queryByText('Refuser')).not.toBeInTheDocument()
  })
})

describe('ConsultCard — statut en_attente_sf avec heure_expiration future', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-06-19T10:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const pendingConseil: Teleconseil = {
    ...baseConseil,
    statut: 'en_attente_sf',
    heure_expiration: '2026-06-19T10:15:00Z', // 15 min dans le futur
  }

  it('affiche les boutons Accepter et Refuser', () => {
    render(<ConsultCard teleconseil={pendingConseil} onTap={() => {}} />)
    expect(screen.getByText('Accepter')).toBeInTheDocument()
    expect(screen.getByText('Refuser')).toBeInTheDocument()
  })

  it('affiche le compte à rebours au format mm:ss', () => {
    render(<ConsultCard teleconseil={pendingConseil} onTap={() => {}} />)
    expect(screen.getByText(/⏱ 15:00/)).toBeInTheDocument()
  })

  it('appelle onAccept sans déclencher onTap (stopPropagation)', () => {
    const handleTap = vi.fn()
    const handleAccept = vi.fn()
    render(<ConsultCard teleconseil={pendingConseil} onTap={handleTap} onAccept={handleAccept} />)
    fireEvent.click(screen.getByText('Accepter'))
    expect(handleAccept).toHaveBeenCalledOnce()
    expect(handleTap).not.toHaveBeenCalled()
  })

  it('appelle onRefuse sans déclencher onTap (stopPropagation)', () => {
    const handleTap = vi.fn()
    const handleRefuse = vi.fn()
    render(<ConsultCard teleconseil={pendingConseil} onTap={handleTap} onRefuse={handleRefuse} />)
    fireEvent.click(screen.getByText('Refuser'))
    expect(handleRefuse).toHaveBeenCalledOnce()
    expect(handleTap).not.toHaveBeenCalled()
  })
})

describe('ConsultCard — statut en_attente_sf expiré', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-06-19T11:00:00Z')) // après expiration
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const expiredConseil: Teleconseil = {
    ...baseConseil,
    statut: 'en_attente_sf',
    heure_expiration: '2026-06-19T10:15:00Z', // dans le passé
  }

  it('masque les boutons Accepter et Refuser', () => {
    render(<ConsultCard teleconseil={expiredConseil} onTap={() => {}} />)
    expect(screen.queryByText('Accepter')).not.toBeInTheDocument()
    expect(screen.queryByText('Refuser')).not.toBeInTheDocument()
  })

  it('affiche 00:00', () => {
    render(<ConsultCard teleconseil={expiredConseil} onTap={() => {}} />)
    expect(screen.getByText(/⏱ 00:00/)).toBeInTheDocument()
  })

  it('ne déclenche pas onTap au clic (carte grisée)', () => {
    const handleTap = vi.fn()
    const { container } = render(<ConsultCard teleconseil={expiredConseil} onTap={handleTap} />)
    const card = container.firstChild as HTMLElement
    fireEvent.click(card)
    expect(handleTap).not.toHaveBeenCalled()
  })
})

describe('ConsultCard — en_attente_sf sans heure_expiration (null)', () => {
  it('affiche les boutons sans afficher de timer', () => {
    const conseil: Teleconseil = {
      ...baseConseil,
      statut: 'en_attente_sf',
      heure_expiration: null,
    }
    render(<ConsultCard teleconseil={conseil} onTap={() => {}} onAccept={() => {}} onRefuse={() => {}} />)
    expect(screen.getByText('Accepter')).toBeInTheDocument()
    expect(screen.getByText('Refuser')).toBeInTheDocument()
    expect(screen.queryByText(/⏱/)).not.toBeInTheDocument()
  })
})
