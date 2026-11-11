import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { SuiviPage } from './SuiviPage'
import type { Suivi } from '../types'

const aujourdHui = new Date()
const iso = (decalage: number) => { const d = new Date(aujourdHui); d.setDate(d.getDate() + decalage); return d.toISOString().slice(0, 10) }
const sf = { id: 'sf1', nom: 'Yao', prenom: 'Awa' }
const base: Omit<Suivi, 'id'> = {
  rapport_conseil_id: 'r', tel: '0707070707', date_suivi_suggeree: null, sf_initiale: sf, sf_assignee: null,
  statut: 'a_attribuer', created_at: '2026-09-01T10:00:00Z', date_consultation: '2026-09-01T10:00:00Z',
  notes_sf: 'Revoir après les résultats', service: 'Grossesse', identifiant_consultation: 'CONSEIL-1',
}
const suivis: Suivi[] = [
  { ...base, id: 'a', date_suivi_suggeree: iso(-7) },
  { ...base, id: 'b', date_suivi_suggeree: iso(-30), statut: 'attribue', sf_assignee: { id: 'sf2', nom: 'Bamba', prenom: 'Fatou' }, patiente_relancee_at: '2026-10-18T10:00:00Z' },
  { ...base, id: 'c', date_suivi_suggeree: iso(0) },
  { ...base, id: 'd', date_suivi_suggeree: iso(3) },
  { ...base, id: 'e' },
  { ...base, id: 'f', date_suivi_suggeree: iso(-90), date_consultation: '2026-07-10T10:00:00Z', created_at: '2026-07-10T10:00:00Z' },
  { ...base, id: 'g', statut: 'realise' },
]

vi.mock('../hooks/useSuivis', () => ({ useSuivis: () => ({ data: suivis, isLoading: false }), useRetoursOrientation: () => ({ data: [] }) }))
vi.mock('../hooks/useSfDisponibles', () => ({ useSfDisponibles: () => ({ sfAll: [] }) }))
vi.mock('../hooks/useMarquerRecontact', () => ({ useMarquerRecontact: () => ({ mutate: vi.fn(), isPending: false }) }))
vi.mock('../hooks/useConversationPatiente', () => ({ useConversationPatiente: () => ({ data: [], isLoading: false }) }))
vi.mock('../components/AttribuerSuiviPanel', () => ({ AttribuerSuiviPanel: () => null }))

describe('SuiviPage', () => {
  it("ouvre sur l'onglet En retard, le plus en retard en premier, et cache les suivis d'avant août", () => {
    render(<MemoryRouter><SuiviPage /></MemoryRouter>)
    const onglets = screen.getAllByRole('tab').map((t) => t.textContent)
    expect(onglets).toEqual(['En retard2', "Aujourd'hui1", 'À venir1', 'Sans date1'])
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('En retard')
    const retards = screen.getAllByText(/^\d+ j$/).map((e) => e.textContent)
    expect(retards).toEqual(['30 j', '7 j'])
    expect(screen.getAllByText('✓ Sage Bamba').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Écrire à la patiente').length).toBeGreaterThan(0)
    // Une action sur chaque ligne, y compris le suivi déjà attribué mais pas fait
    expect(screen.getAllByText('Réattribuer').length).toBeGreaterThan(0)
    expect(screen.getByText(/1 suivi d'avant le 1er août/)).toBeInTheDocument()
  })

  it('affiche le message à envoyer quand on ouvre une ligne', async () => {
    const { default: userEvent } = await import('@testing-library/user-event')
    render(<MemoryRouter><SuiviPage /></MemoryRouter>)
    await userEvent.click(screen.getAllByRole('button', { name: 'Voir le détail' })[1])
    expect(screen.getByText(/pardon pour le retard/)).toBeInTheDocument()
    expect(screen.getByText('Revoir après les résultats', { exact: false })).toBeInTheDocument()
    expect(screen.getByText('Message pour la sage Yao')).toBeInTheDocument()
    expect(screen.getByText(/Coucou ma sage/)).toBeInTheDocument()
  })
})
