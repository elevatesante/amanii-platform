import { render, screen, fireEvent } from '@testing-library/react'
import { StepOrientation } from './StepOrientation'
import type { ReportFormData } from '@/features/sf/hooks/useReportForm'

const mockCentres = [
  { id: '1', nom: 'Centre de Santé Yopougon', ville: 'Abidjan', localite: 'Yopougon', telephone: '+225 27 21 00 00 00' },
  { id: '2', nom: 'Maternité de Cocody', ville: 'Abidjan', localite: 'Cocody', telephone: '+225 27 22 44 55 66' },
  { id: '3', nom: 'Hôpital Général de Bouaké', ville: 'Bouaké', localite: 'Centre', telephone: '+225 27 31 00 00 00' },
]

const baseData: Partial<ReportFormData> = { centres_orientes: [] }

function makeSetField() {
  return vi.fn()
}

function renderStep(overrides?: {
  centres?: typeof mockCentres
  isLoading?: boolean
  data?: Partial<ReportFormData>
}) {
  const data = { ...(baseData as ReportFormData), ...(overrides?.data ?? {}) }
  return render(
    <StepOrientation
      data={data}
      setField={makeSetField()}
      centres={overrides?.centres ?? mockCentres}
      isLoading={overrides?.isLoading ?? false}
    />
  )
}

describe('StepOrientation', () => {
  it('affiche le champ de recherche', () => {
    renderStep()
    expect(screen.getByPlaceholderText('Rechercher une ville...')).toBeInTheDocument()
  })

  it('champ vide → liste masquée (aucun résultat visible)', () => {
    renderStep()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('saisir "Abidjan" → seuls les centres d\'Abidjan s\'affichent', () => {
    renderStep()
    fireEvent.change(screen.getByPlaceholderText('Rechercher une ville...'), {
      target: { value: 'Abidjan' },
    })
    expect(screen.getByText('Centre de Santé Yopougon')).toBeInTheDocument()
    expect(screen.getByText('Maternité de Cocody')).toBeInTheDocument()
    expect(screen.queryByText('Hôpital Général de Bouaké')).not.toBeInTheDocument()
  })

  it('recherche insensible aux accents : "bouake" matche "Bouaké"', () => {
    renderStep()
    fireEvent.change(screen.getByPlaceholderText('Rechercher une ville...'), {
      target: { value: 'bouake' },
    })
    expect(screen.getByText('Hôpital Général de Bouaké')).toBeInTheDocument()
    expect(screen.queryByText('Centre de Santé Yopougon')).not.toBeInTheDocument()
  })

  it('tap sur un centre → chip apparaît + setField appelé', () => {
    const setField = vi.fn()
    render(
      <StepOrientation
        data={baseData as ReportFormData}
        setField={setField}
        centres={mockCentres}
        isLoading={false}
      />
    )
    fireEvent.change(screen.getByPlaceholderText('Rechercher une ville...'), {
      target: { value: 'Abidjan' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Centre de Santé Yopougon/i }))
    expect(setField).toHaveBeenCalledWith('centres_orientes', [
      {
        nom: 'Centre de Santé Yopougon',
        ville: 'Abidjan',
        localite: 'Yopougon',
        telephone: '+225 27 21 00 00 00',
      },
    ])
  })

  it('chip visible pour les centres déjà sélectionnés', () => {
    const data = {
      ...(baseData as ReportFormData),
      centres_orientes: [
        { nom: 'Centre de Santé Yopougon', ville: 'Abidjan', localite: 'Yopougon', telephone: '+225 27 21 00 00 00' },
      ],
    }
    render(
      <StepOrientation
        data={data}
        setField={vi.fn()}
        centres={mockCentres}
        isLoading={false}
      />
    )
    expect(screen.getByText('Centre de Santé Yopougon')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Retirer Centre de Santé Yopougon/i })).toBeInTheDocument()
  })

  it('tap × sur un chip → setField appelé pour retirer le centre', () => {
    const setField = vi.fn()
    const data = {
      ...(baseData as ReportFormData),
      centres_orientes: [
        { nom: 'Centre de Santé Yopougon', ville: 'Abidjan', localite: 'Yopougon', telephone: '+225 27 21 00 00 00' },
      ],
    }
    render(
      <StepOrientation
        data={data}
        setField={setField}
        centres={mockCentres}
        isLoading={false}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Retirer Centre de Santé Yopougon/i }))
    expect(setField).toHaveBeenCalledWith('centres_orientes', [])
  })

  it('isLoading=false, centres vides → message offline (AC-8)', () => {
    renderStep({ centres: [], isLoading: false })
    expect(
      screen.getByText(/Les centres de santé seront disponibles dès votre prochaine connexion/)
    ).toBeInTheDocument()
  })

  it('terme sans résultat → message "Aucun centre trouvé" (AC-7)', () => {
    renderStep()
    fireEvent.change(screen.getByPlaceholderText('Rechercher une ville...'), {
      target: { value: 'XYZinconnu' },
    })
    expect(screen.getByText(/Aucun centre trouvé pour « XYZinconnu »/)).toBeInTheDocument()
  })

  it('isLoading=true → skeleton affiché (pas le message offline)', () => {
    renderStep({ centres: [], isLoading: true })
    expect(screen.getByTestId('skeleton-container')).toBeInTheDocument()
    expect(
      screen.queryByText(/Les centres de santé seront disponibles/)
    ).not.toBeInTheDocument()
  })
})
