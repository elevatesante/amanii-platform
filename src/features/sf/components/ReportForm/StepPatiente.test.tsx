import { render, screen, fireEvent } from '@testing-library/react'
import { StepPatiente } from './StepPatiente'
import type { ReportFormData } from '@/features/sf/hooks/useReportForm'
import type { Centre } from '@/types/app'

const baseData: ReportFormData = {
  age: '', sexe: '', profession: '',
  pays: '', ville: '', commune: '',
  service: [], motifs: [], diagnostic: '', type_echange: '',
  duree: '', resultat: [], commentaires: '',
  source_decouverte: [], date_suivi_suggeree: '',
  centres_orientes: [],
  suivi_recommande: false,
}

const centres: Centre[] = [
  { id: '1', nom: 'Centre A', ville: 'Abidjan', localite: 'Cocody', pays: "Côte d'Ivoire" },
  { id: '2', nom: 'Centre B', ville: 'Abidjan', localite: 'Yopougon', pays: "Côte d'Ivoire" },
  { id: '3', nom: 'Centre C', ville: 'Bouaké', pays: "Côte d'Ivoire" },
]

describe('StepPatiente', () => {
  it('affiche les champs obligatoires', () => {
    render(<StepPatiente data={baseData} setField={vi.fn()} errors={{}} centres={centres} />)
    expect(screen.getByPlaceholderText('Ex : 28')).toBeInTheDocument()
    expect(screen.getByText('Sexe')).toBeInTheDocument()
    expect(screen.getByPlaceholderText("Ex : Abidjan")).toBeInTheDocument()
  })

  it('affiche les 2 pills pour le sexe', () => {
    render(<StepPatiente data={baseData} setField={vi.fn()} errors={{}} centres={centres} />)
    expect(screen.getByRole('button', { name: 'Féminin' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Masculin' })).toBeInTheDocument()
  })

  it('appelle setField avec la valeur de l\'âge', () => {
    const setField = vi.fn()
    render(<StepPatiente data={baseData} setField={setField} errors={{}} centres={centres} />)
    fireEvent.change(screen.getByPlaceholderText('Ex : 28'), { target: { value: '25' } })
    expect(setField).toHaveBeenCalledWith('age', '25')
  })

  it('appelle setField au clic sur une pill sexe', () => {
    const setField = vi.fn()
    render(<StepPatiente data={baseData} setField={setField} errors={{}} centres={centres} />)
    fireEvent.click(screen.getByRole('button', { name: 'Féminin' }))
    expect(setField).toHaveBeenCalledWith('sexe', 'Féminin')
  })

  it('affiche les messages d\'erreur', () => {
    const errors = { age: 'L\'âge est obligatoire', ville: 'La ville est obligatoire' }
    render(<StepPatiente data={baseData} setField={vi.fn()} errors={errors} centres={centres} />)
    expect(screen.getByText('L\'âge est obligatoire')).toBeInTheDocument()
    expect(screen.getByText('La ville est obligatoire')).toBeInTheDocument()
  })

  it('surligne la pill sélectionnée', () => {
    const data = { ...baseData, sexe: 'Féminin' as const }
    render(<StepPatiente data={data} setField={vi.fn()} errors={{}} centres={centres} />)
    const btn = screen.getByRole('button', { name: 'Féminin' })
    expect(btn.className).toContain('bg-brand-primary')
  })

  it('n\'applique pas la classe active sur une pill non-sélectionnée', () => {
    render(<StepPatiente data={baseData} setField={vi.fn()} errors={{}} centres={centres} />)
    const btn = screen.getByRole('button', { name: 'Féminin' })
    expect(btn.className).not.toContain('bg-brand-primary')
  })

  it('appelle setField avec la valeur du pays', () => {
    const setField = vi.fn()
    render(<StepPatiente data={baseData} setField={setField} errors={{}} centres={centres} />)
    fireEvent.change(screen.getByPlaceholderText("Ex : Côte d'Ivoire"), { target: { value: 'Cameroun' } })
    expect(setField).toHaveBeenCalledWith('pays', 'Cameroun')
  })

  it('réinitialise la commune quand la ville change', () => {
    const setField = vi.fn()
    const data = { ...baseData, ville: 'Abidjan', commune: 'Cocody' }
    render(<StepPatiente data={data} setField={setField} errors={{}} centres={centres} />)
    fireEvent.change(screen.getByPlaceholderText('Ex : Abidjan'), { target: { value: 'Bouaké' } })
    expect(setField).toHaveBeenCalledWith('ville', 'Bouaké')
    expect(setField).toHaveBeenCalledWith('commune', '')
  })

  it('ne réinitialise pas la commune si elle était déjà vide', () => {
    const setField = vi.fn()
    render(<StepPatiente data={baseData} setField={setField} errors={{}} centres={centres} />)
    fireEvent.change(screen.getByPlaceholderText('Ex : Abidjan'), { target: { value: 'Bouaké' } })
    expect(setField).toHaveBeenCalledTimes(1)
    expect(setField).toHaveBeenCalledWith('ville', 'Bouaké')
  })

  it('propose les communes de la ville sélectionnée en suggestions', () => {
    const data = { ...baseData, ville: 'Abidjan' }
    render(<StepPatiente data={data} setField={vi.fn()} errors={{}} centres={centres} />)
    expect(screen.getByText('Cocody')).toBeInTheDocument()
    expect(screen.getByText('Yopougon')).toBeInTheDocument()
  })
})
