import { render, screen } from '@testing-library/react'
import { StatistiquesPage, exportCSV, buildCsvContent } from './StatistiquesPage'
import { computeKPIs, useStatistiques } from '../hooks/useStatistiques'
import type { StatsDemande } from '../types'

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock('../hooks/useStatistiques', async (importOriginal) => {
  const original = await importOriginal<typeof import('../hooks/useStatistiques')>()
  return {
    ...original,
    useStatistiques: vi.fn(() => ({
      data: {
        demandes: [],
        kpis: {
          totalDemandes: 0,
          totalRealisees: 0,
          totalNonAbouties: 0,
          tempsMoyenTraitementMin: null,
          repartitionParService: [],
          repartitionParLocalisation: [],
          repartitionParSource: [],
          repartitionParCanal: [],
        },
        truncated: false,
      },
      isLoading: false,
    })),
  }
})

vi.mock('@/components/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/ui')>()),
  Button: ({
    children,
    onClick,
    disabled,
    ...rest
  }: React.ButtonHTMLAttributes<HTMLButtonElement> & { children: React.ReactNode }) => (
    <button onClick={onClick} disabled={disabled} {...rest}>
      {children}
    </button>
  ),
  EmptyState: ({ title, description }: { title: string; description: string }) => (
    <div data-testid="empty-state">
      <p>{title}</p>
      <p>{description}</p>
    </div>
  ),
  Skeleton: ({ className }: { className?: string }) => (
    <div data-testid="skeleton" className={className} />
  ),
  toast: { success: vi.fn(), error: vi.fn() },
}))

// ── Fixtures ───────────────────────────────────────────────────────────────

function makeDemande(overrides: Partial<StatsDemande> = {}): StatsDemande {
  return {
    id: 'id-1',
    identifiant_unique: 'AMN-001',
    canal: 'whatsapp',
    heure_arrivee_patiente: '2026-06-01T08:00:00.000Z',
    heure_saisie_systeme: '2026-06-01T08:01:00.000Z',
    statut: 'realise',
    type: 'nouvelle_demande',
    sf_assignee: { nom: 'Koffi', prenom: 'Aïcha' },
    motif_annulation: null,
    rapport: {
      service: 'Maternité',
      ville: 'Abidjan',
      source_decouverte: 'reseaux_sociaux',
      duree_totale_prise_en_charge_s: 600,
      heure_completion: '2026-06-01T08:10:00.000Z',
      resultat: 'teleconseil_realise',
      motifs: [],
    },
    ...overrides,
  }
}

// ── Tests composant ────────────────────────────────────────────────────────

describe('StatistiquesPage', () => {
  it('5.1 — rendu basique : data-testid présent', () => {
    render(<StatistiquesPage />)
    expect(screen.getByTestId('statistiques-page')).toBeInTheDocument()
  })

  it('5.4 — période par défaut est "Tout le temps"', () => {
    render(<StatistiquesPage />)
    const select = screen.getByRole('combobox', { name: /filtrer par période/i })
    expect((select as HTMLSelectElement).value).toBe('tout')
    // L'option "Tout le temps" doit être la première option
    const firstOption = (select as HTMLSelectElement).options[0]
    expect(firstOption.text).toBe('Tout le temps')
    expect(firstOption.value).toBe('tout')
  })

  it('affiche EmptyState quand aucune donnée', () => {
    render(<StatistiquesPage />)
    expect(screen.getByTestId('empty-state')).toBeInTheDocument()
    expect(screen.getByText('Aucune donnée pour cette période.')).toBeInTheDocument()
  })

  it('affiche le bandeau de troncature quand truncated=true', () => {
    vi.mocked(useStatistiques).mockReturnValueOnce({
      data: {
        demandes: [],
        kpis: {
          totalDemandes: 1000,
          totalRealisees: 800,
          totalNonAbouties: 100,
          tempsMoyenTraitementMin: 12,
          repartitionParService: [{ label: 'Maternité', count: 1000 }],
          repartitionParLocalisation: [],
          repartitionParSource: [],
          repartitionParCanal: [],
        },
        truncated: true,
      },
      isLoading: false,
    } as any)
    render(<StatistiquesPage />)
    expect(screen.getByText(/plus de 30 000 demandes/i)).toBeInTheDocument()
  })
})

// ── Tests computeKPIs ──────────────────────────────────────────────────────

describe('computeKPIs', () => {
  it('5.2a — liste vide → tous KPIs à 0, tempsMoyenTraitementMin = null', () => {
    const kpis = computeKPIs([])
    expect(kpis.totalDemandes).toBe(0)
    expect(kpis.totalRealisees).toBe(0)
    expect(kpis.totalNonAbouties).toBe(0)
    expect(kpis.tempsMoyenTraitementMin).toBeNull()
    expect(kpis.repartitionParService).toEqual([])
    expect(kpis.repartitionParCanal).toEqual([])
  })

  it('5.2b — 3 demandes dont 2 réalisées, 1 annulée → totaux corrects', () => {
    const demandes: StatsDemande[] = [
      makeDemande({ id: '1', statut: 'realise' }),
      makeDemande({ id: '2', statut: 'realise' }),
      makeDemande({ id: '3', statut: 'annule', rapport: null }),
    ]
    const kpis = computeKPIs(demandes)
    expect(kpis.totalDemandes).toBe(3)
    expect(kpis.totalRealisees).toBe(2)
    expect(kpis.totalNonAbouties).toBe(1)
  })

  it('5.2c — repartitionParService triée par count décroissant', () => {
    const demandes: StatsDemande[] = [
      makeDemande({ id: '1', rapport: { ...makeDemande().rapport!, service: 'Pédiatrie' } }),
      makeDemande({ id: '2', rapport: { ...makeDemande().rapport!, service: 'Maternité' } }),
      makeDemande({ id: '3', rapport: { ...makeDemande().rapport!, service: 'Maternité' } }),
      makeDemande({ id: '4', rapport: { ...makeDemande().rapport!, service: 'Maternité' } }),
    ]
    const kpis = computeKPIs(demandes)
    expect(kpis.repartitionParService[0].label).toBe('Maternité')
    expect(kpis.repartitionParService[0].count).toBe(3)
    expect(kpis.repartitionParService[1].label).toBe('Pédiatrie')
    expect(kpis.repartitionParService[1].count).toBe(1)
  })

  it('5.2d — repartitionParCanal utilise CANAL_LABELS', () => {
    const demandes: StatsDemande[] = [
      makeDemande({ id: '1', canal: 'whatsapp' }),
      makeDemande({ id: '2', canal: 'whatsapp' }),
      makeDemande({ id: '3', canal: 'messenger' }),
    ]
    const kpis = computeKPIs(demandes)
    expect(kpis.repartitionParCanal[0].label).toBe('WhatsApp')
    expect(kpis.repartitionParCanal[0].count).toBe(2)
    expect(kpis.repartitionParCanal[1].label).toBe('Messenger')
    expect(kpis.repartitionParCanal[1].count).toBe(1)
  })

  it('temps moyen calculé correctement (600s + 900s → 12.5 min arrondi à 13)', () => {
    const demandes: StatsDemande[] = [
      makeDemande({ id: '1', rapport: { ...makeDemande().rapport!, duree_totale_prise_en_charge_s: 600 } }),
      makeDemande({ id: '2', rapport: { ...makeDemande().rapport!, duree_totale_prise_en_charge_s: 900 } }),
    ]
    const kpis = computeKPIs(demandes)
    expect(kpis.tempsMoyenTraitementMin).toBe(13)
  })

  it('demandes sans rapport sont exclues de la répartition par service', () => {
    const demandes: StatsDemande[] = [
      makeDemande({ id: '1', statut: 'annule', rapport: null }),
      makeDemande({ id: '2', rapport: { ...makeDemande().rapport!, service: 'Maternité' } }),
    ]
    const kpis = computeKPIs(demandes)
    expect(kpis.repartitionParService).toHaveLength(1)
    expect(kpis.repartitionParService[0].label).toBe('Maternité')
  })
})

// ── Tests export CSV ───────────────────────────────────────────────────────

// ── Tests buildCsvContent (contenu CSV pur, sans DOM) ──────────────────────

describe('buildCsvContent', () => {
  it('5.3a — CSV ne contient aucun numéro de téléphone (@sensitive)', () => {
    const content = buildCsvContent([makeDemande({ id: '1' })])
    expect(content).not.toMatch(/\+225/)
    // Vérifier que "tel" n'apparaît pas comme colonne
    const headerLine = content.slice(1).split('\n')[0]
    expect(headerLine.toLowerCase()).not.toContain('tel')
    expect(headerLine.toLowerCase()).not.toMatch(/téléphone/)
  })

  it('5.3b — CSV commence par BOM U+FEFF puis "ID consultation"', () => {
    const content = buildCsvContent([])
    expect(content.charCodeAt(0)).toBe(0xfeff)
    expect(content).toContain('"ID consultation"')
  })

  it('5.3c — CSV contient tous les headers attendus', () => {
    const content = buildCsvContent([])
    const headerLine = content.slice(1).split('\n')[0]
    expect(headerLine).toContain('"Canal"')
    expect(headerLine).toContain('"Heure arrivée patiente"')
    expect(headerLine).toContain('"Statut"')
    expect(headerLine).toContain('"SF assignée"')
    expect(headerLine).toContain('"Service"')
    expect(headerLine).toContain('"Localisation"')
    expect(headerLine).toContain('"Source de découverte"')
    expect(headerLine).toContain('"Durée prise en charge (min)"')
  })

  it('5.3d — données CSV utilisent CANAL_LABELS, SOURCE_DECOUVERTE_LABELS et STATUTS_CC_LABELS', () => {
    const demandes = [
      makeDemande({
        id: '1',
        canal: 'whatsapp',
        statut: 'realise',
        sf_assignee: { nom: 'Koffi', prenom: 'Aïcha' },
        rapport: {
          service: 'Maternité',
          ville: 'Abidjan',
          source_decouverte: 'reseaux_sociaux',
          duree_totale_prise_en_charge_s: 600,
          heure_completion: '2026-06-01T08:10:00.000Z',
          resultat: 'teleconseil_realise',
          motifs: [],
        },
      }),
      makeDemande({ id: '2', statut: 'timeout_sf', rapport: null }),
    ]
    const content = buildCsvContent(demandes)
    expect(content).toContain('WhatsApp')
    expect(content).toContain('Réseaux sociaux')
    expect(content).toContain('Aïcha Koffi')
    expect(content).toContain('"10"') // 600s / 60 = 10 min
    expect(content).toContain('"Réalisé"')         // D1: statut mappé
    expect(content).toContain('"Pas de réponse"')  // D1: timeout_sf mappé
    expect(content).not.toContain('"realise"')     // valeur brute absente
    expect(content).not.toContain('"timeout_sf"')  // valeur brute absente
  })
})

// ── Test exportCSV (déclenchement du téléchargement) ──────────────────────

describe('exportCSV', () => {
  beforeEach(() => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const mockLink = { href: '', download: '', click: vi.fn() }
    vi.spyOn(document, 'createElement').mockReturnValue(mockLink as unknown as HTMLElement)
    vi.spyOn(document.body, 'appendChild').mockReturnValue({} as Node)
    vi.spyOn(document.body, 'removeChild').mockReturnValue({} as Node)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('crée un lien de téléchargement et révoque après délai', () => {
    vi.useFakeTimers()
    exportCSV([])
    expect(URL.createObjectURL).toHaveBeenCalled()
    expect(URL.revokeObjectURL).not.toHaveBeenCalled() // pas encore révoqué
    vi.runAllTimers()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-url')
    vi.useRealTimers()
  })
})
