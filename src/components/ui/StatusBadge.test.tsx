import { render, screen } from '@testing-library/react'
import { StatusBadge } from './StatusBadge'
import type { TeleconseilStatus } from '@/types/app'

const EXPECTED_LABELS: Record<TeleconseilStatus, string> = {
  a_faire:       'À faire',
  en_attente_sf: 'Assigné',
  accepte:       'Confirmé',
  realise:       'Réalisé',
  non_realise:   'Non réalisé',
  annule:        'Annulé',
  timeout_sf:    'Pas de réponse',
}

describe('StatusBadge', () => {
  const statuses = Object.keys(EXPECTED_LABELS) as TeleconseilStatus[]

  statuses.forEach((status) => {
    it(`affiche le bon label pour le statut "${status}"`, () => {
      render(<StatusBadge status={status} />)
      expect(screen.getByText(EXPECTED_LABELS[status])).toBeInTheDocument()
    })
  })

  it('rend un élément span', () => {
    render(<StatusBadge status="realise" />)
    expect(screen.getByText('Réalisé').tagName).toBe('SPAN')
  })

  it('applique une className supplémentaire', () => {
    render(<StatusBadge status="a_faire" className="test-class" />)
    expect(screen.getByText('À faire')).toHaveClass('test-class')
  })

  it('applique la bonne couleur de texte pour "timeout_sf"', () => {
    render(<StatusBadge status="timeout_sf" />)
    const badge = screen.getByText('Pas de réponse')
    expect(badge).toHaveStyle({ color: '#e8930a' })
  })

  it('applique la bonne couleur de texte pour "en_attente_sf"', () => {
    render(<StatusBadge status="en_attente_sf" />)
    const badge = screen.getByText('Assigné')
    expect(badge).toHaveStyle({ color: '#642a85' })
  })
})
