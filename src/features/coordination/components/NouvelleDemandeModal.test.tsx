import { render, screen, fireEvent } from '@testing-library/react'
import { NouvelleDemandeModal } from './NouvelleDemandeModal'

vi.mock('../hooks/useCreerDemande', () => ({
  useCreerDemande: () => ({
    mutate: vi.fn(),
    isPending: false,
  }),
}))

describe('NouvelleDemandeModal — rendu', () => {
  it('ne rend rien si isOpen=false', () => {
    render(<NouvelleDemandeModal isOpen={false} onClose={() => {}} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('rend la dialog si isOpen=true avec tous les champs', () => {
    render(<NouvelleDemandeModal isOpen={true} onClose={() => {}} />)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('Nouvelle demande')).toBeInTheDocument()
    expect(screen.getByLabelText(/numéro patiente/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/heure d'arrivée/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/canal/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/motif de consultation/i)).toBeInTheDocument()
  })

  it('affiche les options de canal', () => {
    render(<NouvelleDemandeModal isOpen={true} onClose={() => {}} />)
    expect(screen.getByRole('option', { name: 'WhatsApp' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Messenger' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Appel téléphonique' })).toBeInTheDocument()
  })

  it('appelle onClose au clic sur le bouton Annuler', () => {
    const handleClose = vi.fn()
    render(<NouvelleDemandeModal isOpen={true} onClose={handleClose} />)
    fireEvent.click(screen.getByRole('button', { name: /annuler/i }))
    expect(handleClose).toHaveBeenCalledOnce()
  })
})

describe('NouvelleDemandeModal — validation', () => {
  it('affiche une erreur si tel vide à la soumission', () => {
    render(<NouvelleDemandeModal isOpen={true} onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /créer/i }))
    expect(screen.getByText(/numéro de la patiente est obligatoire/i)).toBeInTheDocument()
  })

  it("affiche une erreur si heure d'arrivée vide à la soumission", () => {
    render(<NouvelleDemandeModal isOpen={true} onClose={() => {}} />)
    fireEvent.change(screen.getByLabelText(/numéro patiente/i), {
      target: { value: '+22507000000' },
    })
    fireEvent.click(screen.getByRole('button', { name: /créer/i }))
    expect(screen.getByText(/heure d'arrivée est obligatoire/i)).toBeInTheDocument()
  })

  it("n'affiche pas d'erreur de validation si tous les champs obligatoires sont remplis", () => {
    render(<NouvelleDemandeModal isOpen={true} onClose={() => {}} />)

    fireEvent.change(screen.getByLabelText(/numéro patiente/i), {
      target: { value: '+22507000000' },
    })
    fireEvent.change(screen.getByLabelText(/heure d'arrivée/i), {
      target: { value: '09:00' },
    })
    fireEvent.click(screen.getByRole('button', { name: /créer/i }))
    expect(screen.queryByText(/numéro de la patiente est obligatoire/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/heure d'arrivée est obligatoire/i)).not.toBeInTheDocument()
  })
})
