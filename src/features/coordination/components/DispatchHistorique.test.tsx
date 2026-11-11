import { render, screen } from '@testing-library/react'
import { DispatchHistorique } from './DispatchHistorique'
import type { TeleconseilHistorique } from '../types'

function makeTeleconseil(overrides: Partial<TeleconseilHistorique>): TeleconseilHistorique {
  return {
    id: 'tc-1',
    sf_id: 'sf-1',
    sf: { nom: 'Koné', prenom: 'Aïssatou' },
    statut: 'timeout_sf',
    ordre_dispatch: 1,
    heure_dispatch: null,
    heure_expiration: null,
    action_sf: null,
    heure_action: null,
    ...overrides,
  }
}

describe('DispatchHistorique', () => {
  it('ne rend rien si la liste est vide', () => {
    const { container } = render(
      <DispatchHistorique teleconseils={[]} />,
    )
    expect(container.firstChild).toBeNull()
  })

  it('affiche le badge "Refusé" pour action_sf=refuse', () => {
    const tc = makeTeleconseil({ action_sf: 'refuse' })
    render(<DispatchHistorique teleconseils={[tc]} />)
    expect(screen.getByText('Refusé')).toBeInTheDocument()
  })

  it('affiche le badge "Timeout" pour action_sf=timeout', () => {
    const tc = makeTeleconseil({ action_sf: 'timeout' })
    render(<DispatchHistorique teleconseils={[tc]} />)
    expect(screen.getByText('Timeout')).toBeInTheDocument()
  })

  it('affiche le badge "En attente" pour statut=en_attente_sf', () => {
    const tc = makeTeleconseil({ statut: 'en_attente_sf', action_sf: null })
    render(<DispatchHistorique teleconseils={[tc]} />)
    expect(screen.getByText('En attente')).toBeInTheDocument()
  })

  it('affiche les ordres #1 et #2 pour deux teleconseils', () => {
    const tc1 = makeTeleconseil({ id: 'tc-1', ordre_dispatch: 1, action_sf: 'refuse' })
    const tc2 = makeTeleconseil({ id: 'tc-2', ordre_dispatch: 2, action_sf: 'timeout' })
    render(
      <DispatchHistorique teleconseils={[tc1, tc2]} />,
    )
    expect(screen.getByText('#1')).toBeInTheDocument()
    expect(screen.getByText('#2')).toBeInTheDocument()
  })
})
