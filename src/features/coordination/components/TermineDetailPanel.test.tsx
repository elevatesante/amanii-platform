import { render, screen, fireEvent } from '@testing-library/react'
import { TermineDetailPanel } from './TermineDetailPanel'
import type { Demande } from '../types'

vi.mock('../hooks/useRapportDemande', () => ({
  useRapportDemande: () => ({
    data: { rapportId: 'rap-1', centresOrientes: null, heureCompletion: null, dureeTotaleS: null, suiviRecommande: false, dateSuiviSuggeree: null },
  }),
}))

vi.mock('../hooks/useConfig', () => ({
  useConfig: () => ({ data: 'Bonjour, votre téléconseil est terminé.' }),
}))

vi.mock('@/components/ui', () => ({
  Button: ({ children, onClick, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { children: React.ReactNode }) => (
    <button onClick={onClick} {...rest}>{children}</button>
  ),
  toast: { success: vi.fn(), error: vi.fn() },
}))

const demande: Demande = {
  id: 'demande-1',
  identifiant_unique: 'CONS-2026-0099',
  tel: '+22507000000',
  type: 'nouvelle_demande',
  canal: 'whatsapp',
  heure_arrivee_patiente: '2026-06-21T09:00:00Z',
  heure_saisie_systeme: '2026-06-21T09:05:00Z',
  message_patiente: null,
  statut: 'realise',
  notes: null,
  created_at: '2026-06-21T09:05:00Z',
  sf_assignee: { nom: 'Koné', prenom: 'Aïssatou' },
  service_type: null,
  urgence: false,
}

describe('TermineDetailPanel', () => {
  it('est translaté hors écran si demande=null', () => {
    render(<TermineDetailPanel demande={null} onClose={() => {}} onTerminer={() => {}} />)
    expect(screen.getByTestId('termine-panel').className).toContain('translate-x-full')
  })

  it('affiche le détail et les deux actions distinctes (copier / terminer)', () => {
    render(<TermineDetailPanel demande={demande} onClose={() => {}} onTerminer={() => {}} />)
    expect(screen.getByText('CONS-2026-0099')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /afficher le message de satisfaction/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /terminer la consultation/i })).toBeInTheDocument()
  })

  it('la copie du message ne déclenche pas la clôture (actions indépendantes)', () => {
    const onTerminer = vi.fn()
    const onClose = vi.fn()
    render(<TermineDetailPanel demande={demande} onClose={onClose} onTerminer={onTerminer} />)
    fireEvent.click(screen.getByRole('button', { name: /afficher le message de satisfaction/i }))
    expect(onTerminer).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('clic "Terminer la consultation" appelle onTerminer avec l\'id puis onClose', () => {
    const onTerminer = vi.fn()
    const onClose = vi.fn()
    render(<TermineDetailPanel demande={demande} onClose={onClose} onTerminer={onTerminer} />)
    fireEvent.click(screen.getByRole('button', { name: /terminer la consultation/i }))
    expect(onTerminer).toHaveBeenCalledWith('demande-1')
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
