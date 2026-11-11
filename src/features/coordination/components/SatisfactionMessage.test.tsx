import { render, screen, fireEvent } from '@testing-library/react'
import { SatisfactionMessage } from './SatisfactionMessage'
import type { CentreOriente } from '../types'

vi.mock('@/components/ui', () => ({
  Button: ({ children, onClick, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { children: React.ReactNode }) => (
    <button onClick={onClick} {...rest}>{children}</button>
  ),
  toast: { success: vi.fn(), error: vi.fn() },
}))

const MODELE = 'Bonjour, votre téléconseil est terminé.'

const CENTRES: CentreOriente[] = [
  { nom: 'Centre A', ville: 'Abidjan', localite: 'Plateau', telephone: '+2250102030405' },
  { nom: 'Centre B', ville: 'Bouaké', localite: 'Centre', telephone: '+2250607080910' },
]

describe('SatisfactionMessage', () => {
  beforeEach(() => {
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    })
    vi.clearAllMocks()
  })

  it("état initial — seul le bouton 'Afficher le message de satisfaction' est visible", () => {
    render(<SatisfactionMessage tel="+22500000000" centresOrientes={null} modeleMessage={MODELE} />)
    expect(screen.getByTestId('satisfaction-message')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /afficher le message de satisfaction/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^copier le message/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /copier le numéro/i })).not.toBeInTheDocument()
  })

  it("clic 'Afficher le message de satisfaction' → message visible à l'écran + boutons copier + callback onAfficher", () => {
    const onAfficher = vi.fn()
    render(
      <SatisfactionMessage
        tel="+22500000000"
        centresOrientes={null}
        modeleMessage={MODELE}
        onAfficher={onAfficher}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /afficher le message de satisfaction/i }))

    expect(onAfficher).toHaveBeenCalledTimes(1)
    expect(screen.getByText(MODELE)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /copier le message/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /copier le numéro/i })).toBeInTheDocument()
  })

  it('rendu sans centres — message affiché ne contient pas "Centres d\'orientation"', () => {
    render(<SatisfactionMessage tel="+22500000000" centresOrientes={null} modeleMessage={MODELE} />)
    fireEvent.click(screen.getByRole('button', { name: /afficher le message de satisfaction/i }))
    expect(screen.queryByText(/Centres d'orientation/i)).not.toBeInTheDocument()
  })

  it('clic "Copier le message" sans centres → clipboard appelé sans liste de centres', () => {
    render(<SatisfactionMessage tel="+22500000000" centresOrientes={null} modeleMessage={MODELE} />)
    fireEvent.click(screen.getByRole('button', { name: /afficher le message de satisfaction/i }))
    fireEvent.click(screen.getByRole('button', { name: /copier le message/i }))
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(MODELE)
  })

  it('avec 2 centres → le message affiché et copié contient noms et téléphones', () => {
    render(<SatisfactionMessage tel="+22500000000" centresOrientes={CENTRES} modeleMessage={MODELE} />)
    fireEvent.click(screen.getByRole('button', { name: /afficher le message de satisfaction/i }))

    expect(screen.getByText(/Centre A/)).toBeInTheDocument()
    expect(screen.getByText(/Centre B/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /copier le message/i }))
    const texte = (navigator.clipboard.writeText as ReturnType<typeof vi.fn>).mock.calls[0][0] as string
    expect(texte).toContain('Centre A')
    expect(texte).toContain('+2250102030405')
    expect(texte).toContain('Centre B')
    expect(texte).toContain('+2250607080910')
    expect(texte).toContain("Centres d'orientation")
  })

  it('avec suivi recommandé + date → le message affiché et copié contient la date de suivi', () => {
    render(
      <SatisfactionMessage
        tel="+22500000000"
        centresOrientes={null}
        modeleMessage={MODELE}
        suiviRecommande
        dateSuiviSuggeree="2026-08-15"
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /afficher le message de satisfaction/i }))
    expect(screen.getByText(/15 août 2026/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /copier le message/i }))
    const texte = (navigator.clipboard.writeText as ReturnType<typeof vi.fn>).mock.calls[0][0] as string
    expect(texte).toContain('Prochain suivi prévu le')
    expect(texte).toContain('15 août 2026')
  })

  it('avec suivi recommandé + date + SF → le message affiché et copié contient le nom de la SF', () => {
    render(
      <SatisfactionMessage
        tel="+22500000000"
        centresOrientes={null}
        modeleMessage={MODELE}
        suiviRecommande
        dateSuiviSuggeree="2026-08-15"
        sfPrenom="Aminata"
        sfNom="Koné"
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /afficher le message de satisfaction/i }))
    expect(screen.getByText(/Suivi prescrit par Aminata Koné/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /copier le message/i }))
    const texte = (navigator.clipboard.writeText as ReturnType<typeof vi.fn>).mock.calls[0][0] as string
    expect(texte).toContain('Suivi prescrit par Aminata Koné')
  })

  it('sans suivi recommandé → le message ne contient pas de date de suivi', () => {
    render(
      <SatisfactionMessage
        tel="+22500000000"
        centresOrientes={null}
        modeleMessage={MODELE}
        suiviRecommande={false}
        dateSuiviSuggeree="2026-08-15"
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /afficher le message de satisfaction/i }))
    expect(screen.queryByText(/Prochain suivi/i)).not.toBeInTheDocument()
  })

  it('clic "Copier le numéro" → clipboard appelé avec le numéro tel', () => {
    const tel = '+22507123456'
    render(<SatisfactionMessage tel={tel} centresOrientes={null} modeleMessage={MODELE} />)
    fireEvent.click(screen.getByRole('button', { name: /afficher le message de satisfaction/i }))
    fireEvent.click(screen.getByRole('button', { name: /copier le numéro/i }))
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(tel)
  })
})
