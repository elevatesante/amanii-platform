import { render, screen, fireEvent } from '@testing-library/react'
import { Modal } from './Modal'

describe('Modal', () => {
  it('ne rend rien quand isOpen=false', () => {
    render(
      <Modal isOpen={false} onClose={() => {}} title="Test">
        Contenu
      </Modal>,
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('rend la dialog quand isOpen=true', () => {
    render(
      <Modal isOpen={true} onClose={() => {}} title="Confirmation">
        Contenu test
      </Modal>,
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('Confirmation')).toBeInTheDocument()
    expect(screen.getByText('Contenu test')).toBeInTheDocument()
  })

  it('appelle onClose au clic sur l\'overlay', () => {
    const handleClose = vi.fn()
    render(<Modal isOpen={true} onClose={handleClose} title="Test" />)
    fireEvent.click(screen.getByTestId('modal-overlay'))
    expect(handleClose).toHaveBeenCalledOnce()
  })

  it('appelle onClose sur la touche Escape', () => {
    const handleClose = vi.fn()
    render(<Modal isOpen={true} onClose={handleClose} title="Test" />)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(handleClose).toHaveBeenCalledOnce()
  })

  it('appelle onConfirm au clic sur le bouton de confirmation', () => {
    const handleConfirm = vi.fn()
    render(
      <Modal
        isOpen={true}
        onClose={() => {}}
        title="Test"
        onConfirm={handleConfirm}
        confirmLabel="Envoyer"
      />,
    )
    fireEvent.click(screen.getByText('Envoyer'))
    expect(handleConfirm).toHaveBeenCalledOnce()
  })

  it('affiche le bouton Annuler par défaut', () => {
    render(<Modal isOpen={true} onClose={() => {}} title="Test" onConfirm={() => {}} />)
    expect(screen.getByText('Annuler')).toBeInTheDocument()
  })

  it('variante danger — pas de bouton Confirmer sans onConfirm', () => {
    render(<Modal isOpen={true} onClose={() => {}} title="Test" variant="danger" />)
    expect(screen.queryByText('Confirmer')).not.toBeInTheDocument()
    expect(screen.getByText('Annuler')).toBeInTheDocument()
  })

  it('ne propage pas le clic depuis la carte vers l\'overlay', () => {
    const handleClose = vi.fn()
    render(<Modal isOpen={true} onClose={handleClose} title="Test" onConfirm={() => {}} />)
    fireEvent.click(screen.getByRole('dialog'))
    expect(handleClose).not.toHaveBeenCalled()
  })
})
