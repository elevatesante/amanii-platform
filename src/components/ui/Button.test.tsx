import { render, screen, fireEvent } from '@testing-library/react'
import { Button } from './Button'

describe('Button', () => {
  it('rend les 4 variantes sans erreur', () => {
    const { rerender } = render(<Button variant="primary">Texte</Button>)
    expect(screen.getByRole('button')).toBeInTheDocument()

    rerender(<Button variant="secondary">Texte</Button>)
    expect(screen.getByRole('button')).toBeInTheDocument()

    rerender(<Button variant="danger">Texte</Button>)
    expect(screen.getByRole('button')).toBeInTheDocument()

    rerender(<Button variant="ghost">Texte</Button>)
    expect(screen.getByRole('button')).toBeInTheDocument()
  })

  it('affiche le texte des enfants', () => {
    render(<Button>Confirmer</Button>)
    expect(screen.getByText('Confirmer')).toBeInTheDocument()
  })

  it('est disabled quand disabled=true', () => {
    render(<Button disabled>Confirmer</Button>)
    expect(screen.getByRole('button')).toBeDisabled()
  })

  it('est disabled quand loading=true', () => {
    render(<Button loading>Confirmer</Button>)
    expect(screen.getByRole('button')).toBeDisabled()
  })

  it('affiche un spinner en état loading', () => {
    render(<Button loading>Confirmer</Button>)
    expect(screen.getByRole('button').querySelector('svg')).toBeTruthy()
  })

  it('appelle onClick au clic', () => {
    const handleClick = vi.fn()
    render(<Button onClick={handleClick}>Cliquer</Button>)
    fireEvent.click(screen.getByRole('button'))
    expect(handleClick).toHaveBeenCalledOnce()
  })

  it('ne déclenche pas onClick si disabled', () => {
    const handleClick = vi.fn()
    render(<Button disabled onClick={handleClick}>Cliquer</Button>)
    fireEvent.click(screen.getByRole('button'))
    expect(handleClick).not.toHaveBeenCalled()
  })

  it('applique fullWidth correctement', () => {
    render(<Button fullWidth>Pleine largeur</Button>)
    expect(screen.getByRole('button')).toHaveClass('w-full')
  })
})
