import { render, screen } from '@testing-library/react'
import { DemandeCard, isDemandeEnTimeout } from './DemandeCard'
import type { Demande } from '../types'

const baseDemande: Demande = {
  id: 'uuid-001',
  identifiant_unique: 'CONS-2026-0001',
  tel: '+22507607042', // @sensitive
  type: 'nouvelle_demande',
  canal: 'whatsapp',
  heure_arrivee_patiente: '2026-06-20T09:00:00Z',
  heure_saisie_systeme: '2026-06-20T09:05:00Z',
  message_patiente: null,
  statut: 'a_faire',
  notes: null,
  created_at: '2026-06-20T09:05:00Z',
  sf_assignee: null,
  service_type: null,
  urgence: false,
}

describe('DemandeCard — affichage de base', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    // Moins de 15 min après heure_saisie_systeme
    vi.setSystemTime(new Date('2026-06-20T09:10:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('affiche identifiant_unique, canal formaté et badge de statut', () => {
    render(<DemandeCard demande={baseDemande} />)
    expect(screen.getByText('CONS-2026-0001')).toBeInTheDocument()
    expect(screen.getByText('WhatsApp')).toBeInTheDocument()
    expect(screen.getByText('À faire')).toBeInTheDocument()
  })

  it('affiche "Non assignée" si sf_assignee est null', () => {
    render(<DemandeCard demande={baseDemande} />)
    expect(screen.getByText('Non assignée')).toBeInTheDocument()
  })

  it('affiche le nom de la SF si sf_assignee est présent', () => {
    const demande: Demande = {
      ...baseDemande,
      sf_assignee: { prenom: 'Aïssatou', nom: 'Koné' },
    }
    render(<DemandeCard demande={demande} />)
    expect(screen.getByText('Aïssatou Koné')).toBeInTheDocument()
    expect(screen.queryByText('Non assignée')).not.toBeInTheDocument()
  })

  it('affiche le badge "Suivi" si type === suivi', () => {
    const demande: Demande = { ...baseDemande, type: 'suivi' }
    render(<DemandeCard demande={demande} />)
    expect(screen.getByText('Suivi')).toBeInTheDocument()
  })

  it('n\'affiche pas le badge "Suivi" pour une nouvelle_demande', () => {
    render(<DemandeCard demande={baseDemande} />)
    expect(screen.queryByText('Suivi')).not.toBeInTheDocument()
  })
})

describe('DemandeCard — TimeoutBadge (AC: #4)', () => {
  it('affiche le TimeoutBadge si statut a_faire ET > 15 min', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-06-20T09:25:00Z')) // +20 min
    render(<DemandeCard demande={baseDemande} />)
    expect(
      screen.getByLabelText('Demande en attente depuis plus de 15 minutes'),
    ).toBeInTheDocument()
    vi.useRealTimers()
  })

  it('n\'affiche pas le TimeoutBadge si statut a_faire ET < 15 min', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-06-20T09:10:00Z')) // +5 min
    render(<DemandeCard demande={baseDemande} />)
    expect(
      screen.queryByLabelText('Demande en attente depuis plus de 15 minutes'),
    ).not.toBeInTheDocument()
    vi.useRealTimers()
  })

  it('n\'affiche pas le TimeoutBadge si statut en_attente_sf même si > 15 min', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-06-20T09:25:00Z')) // +20 min
    const demande: Demande = { ...baseDemande, statut: 'en_attente_sf' }
    render(<DemandeCard demande={demande} />)
    expect(
      screen.queryByLabelText('Demande en attente depuis plus de 15 minutes'),
    ).not.toBeInTheDocument()
    vi.useRealTimers()
  })
})

describe('isDemandeEnTimeout', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('retourne true si statut a_faire ET > 15 min', () => {
    vi.setSystemTime(new Date('2026-06-20T09:21:00Z'))
    expect(isDemandeEnTimeout(baseDemande)).toBe(true)
  })

  it('retourne false si statut a_faire ET < 15 min', () => {
    vi.setSystemTime(new Date('2026-06-20T09:10:00Z'))
    expect(isDemandeEnTimeout(baseDemande)).toBe(false)
  })

  it('retourne false si statut !== a_faire même si > 15 min', () => {
    vi.setSystemTime(new Date('2026-06-20T09:25:00Z'))
    const demande: Demande = { ...baseDemande, statut: 'accepte' }
    expect(isDemandeEnTimeout(demande)).toBe(false)
  })
})
