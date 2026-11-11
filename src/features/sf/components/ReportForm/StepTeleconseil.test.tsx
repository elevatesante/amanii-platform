import { render, screen, fireEvent } from '@testing-library/react'
import { StepTeleconseil } from './StepTeleconseil'
import type { ReportFormData } from '@/features/sf/hooks/useReportForm'

const baseData: ReportFormData = {
  age: '', sexe: '', profession: '', statut_marital: '',
  ville: '', quartier: '',
  service: '', motifs: [], diagnostic: '', type_echange: '',
  duree: '', resultat: '', commentaires: '',
  source_decouverte: [], centres_orientes: [],
  suivi_recommande: false, date_suivi_suggeree: '',
}

describe('StepTeleconseil', () => {
  it('affiche les 3 pills radio résultat', () => {
    render(<StepTeleconseil data={baseData} setField={vi.fn()} errors={{}} />)
    expect(screen.getByRole('button', { name: 'Conseil donné' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Orientation vers un centre' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sans suite' })).toBeInTheDocument()
  })

  it('affiche les 4 pills source de découverte', () => {
    render(<StepTeleconseil data={baseData} setField={vi.fn()} errors={{}} />)
    expect(screen.getByRole('button', { name: 'Réseaux sociaux' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Bouche-à-oreille' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Structure de santé' })).toBeInTheDocument()
  })

  it('ajoute un motif unique (Allaitement) au clic', () => {
    const setField = vi.fn()
    render(<StepTeleconseil data={baseData} setField={setField} errors={{}} />)
    // Allaitement est uniquement dans MOTIFS, pas dans SERVICES
    fireEvent.click(screen.getByRole('button', { name: 'Allaitement' }))
    expect(setField).toHaveBeenCalledWith('motifs', ['Allaitement'])
  })

  it('retire un motif déjà sélectionné', () => {
    const setField = vi.fn()
    const data = { ...baseData, motifs: ['Allaitement'] }
    render(<StepTeleconseil data={data} setField={setField} errors={{}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Allaitement' }))
    expect(setField).toHaveBeenCalledWith('motifs', [])
  })

  it('bloque la sélection au-delà de 3 motifs', () => {
    const setField = vi.fn()
    const data = { ...baseData, motifs: ['Allaitement', 'Douleurs', 'Fièvre / Infections'] }
    render(<StepTeleconseil data={data} setField={setField} errors={{}} />)
    const btn = screen.getByRole('button', { name: 'Suivi post-natal' })
    expect(btn).toBeDisabled()
  })

  it('affiche les erreurs de validation', () => {
    const errors = { service: 'Le service est obligatoire', motifs: 'Au moins un motif est obligatoire' }
    render(<StepTeleconseil data={baseData} setField={vi.fn()} errors={errors} />)
    expect(screen.getByText('Le service est obligatoire')).toBeInTheDocument()
    expect(screen.getByText('Au moins un motif est obligatoire')).toBeInTheDocument()
  })

  it('sélectionne une source de découverte', () => {
    const setField = vi.fn()
    render(<StepTeleconseil data={baseData} setField={setField} errors={{}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Réseaux sociaux' }))
    expect(setField).toHaveBeenCalledWith('source_decouverte', ['reseaux_sociaux'])
  })

  it('permet de sélectionner plusieurs sources de découverte', () => {
    const setField = vi.fn()
    const data = { ...baseData, source_decouverte: ['reseaux_sociaux'] }
    render(<StepTeleconseil data={data} setField={setField} errors={{}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Bouche-à-oreille' }))
    expect(setField).toHaveBeenCalledWith('source_decouverte', ['reseaux_sociaux', 'bouche_a_oreille'])
  })

  it('désélectionne une source déjà choisie', () => {
    const setField = vi.fn()
    const data = { ...baseData, source_decouverte: ['reseaux_sociaux'] }
    render(<StepTeleconseil data={data} setField={setField} errors={{}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Réseaux sociaux' }))
    expect(setField).toHaveBeenCalledWith('source_decouverte', [])
  })

  it('surligne le résultat sélectionné', () => {
    const data = { ...baseData, resultat: 'conseil_donne' as const }
    render(<StepTeleconseil data={data} setField={vi.fn()} errors={{}} />)
    const btn = screen.getByRole('button', { name: 'Conseil donné' })
    expect(btn.className).toContain('bg-brand-primary')
  })
})
