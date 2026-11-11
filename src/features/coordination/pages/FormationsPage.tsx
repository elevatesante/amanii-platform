import { useState, useEffect, useMemo } from 'react'
import { format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { Button, EmptyState, Skeleton, Modal } from '@/components/ui'
import {
  useFormationsCatalogue,
  useFormationDetail,
  useCreateFormation,
  useDeleteFormation,
  useReorderFormation,
} from '../hooks/useFormations'
import { useIdeesFormation, useTransformerIdeesEnFormation } from '../hooks/useIdeesFormation'
import type { FormationAvecStats, IdeeFormation } from '../types'
import { STATUT_IDEE_FORMATION_LABELS } from '../types'

// ── FormationCard ─────────────────────────────────────────────────────────────

function IconChevronUp() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <polyline points="18 15 12 9 6 15" />
    </svg>
  )
}

function IconChevronDown() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <polyline points="6 9 12 15 18 9" />
    </svg>
  )
}

function ReorderButtons({
  intitule,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  disabled,
}: {
  intitule: string
  canMoveUp: boolean
  canMoveDown: boolean
  onMoveUp: () => void
  onMoveDown: () => void
  disabled?: boolean
}) {
  return (
    <div className="flex flex-col shrink-0">
      <button
        type="button"
        onClick={onMoveUp}
        disabled={!canMoveUp || disabled}
        aria-label={`Monter la formation ${intitule}`}
        className="p-1 rounded text-text-secondary hover:text-brand-primary hover:bg-surface-lavender transition-colors disabled:opacity-25 disabled:pointer-events-none"
        style={{ minHeight: 22 }}
      >
        <IconChevronUp />
      </button>
      <button
        type="button"
        onClick={onMoveDown}
        disabled={!canMoveDown || disabled}
        aria-label={`Descendre la formation ${intitule}`}
        className="p-1 rounded text-text-secondary hover:text-brand-primary hover:bg-surface-lavender transition-colors disabled:opacity-25 disabled:pointer-events-none"
        style={{ minHeight: 22 }}
      >
        <IconChevronDown />
      </button>
    </div>
  )
}

function FormationCard({
  formation,
  onClick,
  onDelete,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  reorderPending,
}: {
  formation: FormationAvecStats
  onClick: () => void
  onDelete: (e: React.MouseEvent) => void
  canMoveUp: boolean
  canMoveDown: boolean
  onMoveUp: () => void
  onMoveDown: () => void
  reorderPending: boolean
}) {
  return (
    <div className="bg-surface-base border border-border rounded-lg p-4 shadow-[0_1px_4px_rgba(100,42,133,0.08)] transition-colors flex items-start justify-between gap-3">
      <ReorderButtons
        intitule={formation.intitule}
        canMoveUp={canMoveUp}
        canMoveDown={canMoveDown}
        onMoveUp={onMoveUp}
        onMoveDown={onMoveDown}
        disabled={reorderPending}
      />
      <div
        className="flex flex-1 items-start gap-3 min-w-0 cursor-pointer hover:opacity-90 transition-opacity"
        onClick={onClick}
        role="button"
        tabIndex={0}
        onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && onClick()}
      >
        <div className="flex-1 min-w-0">
          <p className="font-display font-bold text-scale-md text-text-primary truncate">
            {formation.intitule}
          </p>
          {formation.date_formation && (
            <p className="font-body text-scale-sm text-text-hint mt-0.5">
              {format(parseISO(formation.date_formation), 'd MMM yyyy', { locale: fr })}
            </p>
          )}
          {formation.lien_drive && (
            <a
              href={formation.lien_drive}
              target="_blank"
              rel="noopener noreferrer"
              onClick={e => e.stopPropagation()}
              className="inline-flex items-center gap-1 font-body text-scale-xs text-brand-primary hover:underline mt-0.5"
              aria-label="Accéder aux supports Drive"
            >
              <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2}><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              Supports Drive
            </a>
          )}
        </div>
        <div className="text-right flex-shrink-0">
          <p className="font-display font-bold text-scale-md text-brand-primary">
            {formation.nbCompletes}
          </p>
          <p className="font-body text-scale-xs text-text-hint">SF</p>
        </div>
      </div>
      <div className="flex-shrink-0">
        <Button
          variant="danger"
          size="sm"
          onClick={onDelete}
          style={{ minHeight: 44 }}
          aria-label={`Supprimer la formation ${formation.intitule}`}
        >
          Supprimer
        </Button>
      </div>
    </div>
  )
}

// ── CreateFormationModal ──────────────────────────────────────────────────────

function CreateFormationModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [intitule, setIntitule] = useState('')
  const [description, setDescription] = useState('')
  const [dateFormation, setDateFormation] = useState('')
  const [lienDrive, setLienDrive] = useState('')
  const createFormation = useCreateFormation()

  useEffect(() => {
    if (!open) { setIntitule(''); setDescription(''); setDateFormation(''); setLienDrive('') }
  }, [open])

  function handleSubmit() {
    if (!intitule.trim()) return
    createFormation.mutate(
      {
        intitule: intitule.trim(),
        description: description.trim() || undefined,
        date_formation: dateFormation || undefined,
        lien_drive: lienDrive.trim() || undefined,
      },
      { onSuccess: () => { onClose() } },
    )
  }

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title="Ajouter une formation"
      confirmLabel={createFormation.isPending ? 'En cours...' : 'Ajouter'}
      cancelLabel="Annuler"
      onConfirm={handleSubmit}
      loading={createFormation.isPending}
    >
      <div className="flex flex-col gap-4">
        <div>
          <label className="block font-body text-scale-sm text-text-primary mb-1">
            Intitulé <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            aria-label="Intitulé de la formation"
            value={intitule}
            onChange={e => setIntitule(e.target.value)}
            className="w-full px-3 border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base"
            style={{ height: 48 }}
            placeholder="Nom de la formation"
          />
        </div>
        <div>
          <label className="block font-body text-scale-sm text-text-primary mb-1">
            Description <span className="text-text-hint">(optionnel)</span>
          </label>
          <textarea
            aria-label="Description de la formation"
            value={description}
            onChange={e => setDescription(e.target.value)}
            rows={3}
            className="w-full px-3 py-2 border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base resize-none"
            placeholder="Description"
          />
        </div>
        <div>
          <label className="block font-body text-scale-sm text-text-primary mb-1">
            Date <span className="text-text-hint">(optionnel)</span>
          </label>
          <input
            type="date"
            aria-label="Date de la formation"
            value={dateFormation}
            onChange={e => setDateFormation(e.target.value)}
            className="w-full px-3 border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base"
            style={{ height: 48 }}
          />
        </div>
        <div>
          <label className="block font-body text-scale-sm text-text-primary mb-1">
            Lien Drive <span className="text-text-hint">(optionnel)</span>
          </label>
          <input
            type="url"
            aria-label="Lien Drive de la formation"
            value={lienDrive}
            onChange={e => setLienDrive(e.target.value)}
            className="w-full px-3 border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base"
            style={{ height: 48 }}
            placeholder="https://drive.google.com/..."
          />
        </div>
      </div>
    </Modal>
  )
}

// ── FormationDetailPanel ──────────────────────────────────────────────────────

function IconClose() {
  return (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
    </svg>
  )
}

function FormationDetailPanel({ formation, onClose }: { formation: FormationAvecStats | null; onClose: () => void }) {
  const { data: sfList = [], isLoading, isError } = useFormationDetail(formation?.id ?? null)
  const [showSkeleton, setShowSkeleton] = useState(false)
  const [showOnlyNonCompleted, setShowOnlyNonCompleted] = useState(false)

  useEffect(() => { setShowOnlyNonCompleted(false) }, [formation?.id])

  useEffect(() => {
    if (isLoading) {
      const t = setTimeout(() => setShowSkeleton(true), 300)
      return () => clearTimeout(t)
    }
    setShowSkeleton(false)
  }, [isLoading])

  const totalSfActives = sfList.length
  const nbCompletes = sfList.filter(sf => sf.completedAt !== null).length
  const tauxGlobal = totalSfActives > 0 ? Math.round((nbCompletes / totalSfActives) * 100) : 0
  const sfDisplayed = showOnlyNonCompleted ? sfList.filter(sf => sf.completedAt === null) : sfList

  return (
    <div
      className={`fixed inset-y-0 right-0 z-50 flex transform transition-transform duration-150 ease-out ${
        formation !== null ? 'translate-x-0' : 'translate-x-full'
      } w-full lg:w-[400px] bg-surface-base shadow-2xl flex-col`}
    >
      {formation !== null && (
        <div className="fixed inset-0 bg-[rgba(26,10,46,0.5)] -z-10 hidden lg:block" onClick={onClose} aria-hidden="true" />
      )}
      <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
        <div className="flex-1 min-w-0 pr-3">
          {formation && (
            <>
              <h2 className="font-display font-bold text-scale-lg text-text-primary truncate">{formation.intitule}</h2>
              {formation.description && (
                <p className="font-body text-scale-sm text-text-secondary mt-0.5 truncate">{formation.description}</p>
              )}
              {formation.date_formation && (
                <p className="font-body text-scale-sm text-text-hint">
                  {format(parseISO(formation.date_formation), 'd MMM yyyy', { locale: fr })}
                </p>
              )}
              {formation.lien_drive && (
                <a
                  href={formation.lien_drive}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-body text-scale-sm text-brand-primary hover:underline mt-0.5"
                >
                  <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2}><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                  Accéder aux supports
                </a>
              )}
              <p className="font-body text-scale-sm text-text-secondary mt-1">
                {nbCompletes} / {totalSfActives} SF — <span className="font-bold text-brand-primary">{tauxGlobal}%</span> ont complété
              </p>
            </>
          )}
        </div>
        <button
          onClick={onClose}
          className="p-2 rounded-full text-text-secondary hover:text-brand-primary hover:bg-surface-lavender transition-colors flex-shrink-0"
          aria-label="Fermer le panneau"
          style={{ minHeight: 44 }}
        >
          <IconClose />
        </button>
      </div>

      {formation !== null && (
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {showSkeleton || isLoading ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-10 rounded-lg" />
              <Skeleton className="h-10 rounded-lg" />
              <Skeleton className="h-10 rounded-lg" />
            </div>
          ) : isError ? (
            <EmptyState title="Erreur de chargement" description="Impossible de charger la liste des sages-femmes." />
          ) : sfList.length === 0 ? (
            <EmptyState title="Aucune sage-femme active" description="Aucune sage-femme active pour le moment." />
          ) : (
            <div>
              {/* Filtre non complétées */}
              <div className="flex items-center justify-between mb-3">
                <span className="font-body text-scale-xs text-text-hint">
                  {sfDisplayed.length} sage{sfDisplayed.length > 1 ? 's-femmes' : '-femme'}
                </span>
                <button
                  onClick={() => setShowOnlyNonCompleted(v => !v)}
                  className={`px-3 py-1 rounded-full font-body text-scale-xs font-medium transition-colors ${
                    showOnlyNonCompleted
                      ? 'bg-amber-100 text-amber-700'
                      : 'bg-surface-soft text-text-secondary hover:bg-surface-lavender'
                  }`}
                >
                  {showOnlyNonCompleted ? 'Toutes' : 'Non complétées'}
                </button>
              </div>

              {sfDisplayed.length === 0 ? (
                <p className="font-body text-scale-sm text-text-hint italic text-center py-4">
                  Toutes les SF ont complété cette formation
                </p>
              ) : (
                sfDisplayed.map(sf => (
                  <div
                    key={sf.id}
                    className="flex items-center justify-between py-2.5 border-b border-border last:border-0 gap-3"
                  >
                    <p className="font-body text-scale-sm text-text-primary font-medium flex-1 min-w-0 truncate">
                      {sf.prenom} {sf.nom}
                    </p>
                    {sf.completedAt ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-body text-scale-xs font-medium shrink-0">
                        ✓ {format(parseISO(sf.completedAt), 'd MMM', { locale: fr })}
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-body text-scale-xs font-medium shrink-0">
                        En attente
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Idées de formation reçues des SF ──────────────────────────────────────────

function TransformerIdeeModal({
  ideeIds,
  themeDefaut,
  open,
  onClose,
}: {
  ideeIds: string[]
  themeDefaut: string
  open: boolean
  onClose: () => void
}) {
  const [intitule, setIntitule] = useState('')
  const [description, setDescription] = useState('')
  const [dateFormation, setDateFormation] = useState('')
  const [lienDrive, setLienDrive] = useState('')
  const transformer = useTransformerIdeesEnFormation()

  useEffect(() => {
    if (open) { setIntitule(themeDefaut); setDescription(''); setDateFormation(''); setLienDrive('') }
  }, [open, themeDefaut])

  function handleSubmit() {
    if (!intitule.trim()) return
    transformer.mutate(
      {
        ideeIds,
        intitule: intitule.trim(),
        description: description.trim() || undefined,
        dateFormation: dateFormation || undefined,
        lienDrive: lienDrive.trim() || undefined,
      },
      { onSuccess: () => onClose() },
    )
  }

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title={`Transformer en formation (${ideeIds.length} idée${ideeIds.length > 1 ? 's' : ''})`}
      confirmLabel={transformer.isPending ? 'Création...' : 'Créer la formation'}
      cancelLabel="Annuler"
      onConfirm={handleSubmit}
      loading={transformer.isPending}
      confirmDisabled={!intitule.trim()}
    >
      <div className="flex flex-col gap-4">
        <div>
          <label className="block font-body text-scale-sm text-text-primary mb-1">
            Intitulé <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={intitule}
            onChange={e => setIntitule(e.target.value)}
            className="w-full px-3 border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base"
            style={{ height: 48 }}
          />
        </div>
        <div>
          <label className="block font-body text-scale-sm text-text-primary mb-1">
            Description <span className="text-text-hint">(optionnel)</span>
          </label>
          <textarea
            value={description}
            onChange={e => setDescription(e.target.value)}
            rows={3}
            className="w-full px-3 py-2 border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base resize-none"
          />
        </div>
        <div>
          <label className="block font-body text-scale-sm text-text-primary mb-1">
            Date <span className="text-text-hint">(optionnel)</span>
          </label>
          <input
            type="date"
            value={dateFormation}
            onChange={e => setDateFormation(e.target.value)}
            className="w-full px-3 border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base"
            style={{ height: 48 }}
          />
        </div>
        <div>
          <label className="block font-body text-scale-sm text-text-primary mb-1">
            Lien Drive <span className="text-text-hint">(optionnel)</span>
          </label>
          <input
            type="url"
            value={lienDrive}
            onChange={e => setLienDrive(e.target.value)}
            className="w-full px-3 border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base"
            style={{ height: 48 }}
            placeholder="https://drive.google.com/..."
          />
        </div>
      </div>
    </Modal>
  )
}

function IdeeCard({
  idee,
  selected,
  onToggleSelect,
}: {
  idee: IdeeFormation
  selected: boolean
  onToggleSelect: () => void
}) {
  const statutClass =
    idee.statut === 'nouvelle' ? 'bg-amber-100 text-amber-700'
    : idee.statut === 'traitee' ? 'bg-green-100 text-green-700'
    : 'bg-surface-lavender text-text-hint'

  return (
    <div className="bg-surface-base border border-border rounded-lg p-4 shadow-[0_1px_4px_rgba(100,42,133,0.08)] flex items-start gap-3">
      <input
        type="checkbox"
        checked={selected}
        onChange={onToggleSelect}
        disabled={idee.statut !== 'nouvelle'}
        className="mt-1 w-4 h-4 accent-brand-primary shrink-0"
        aria-label={`Sélectionner l'idée ${idee.theme}`}
      />
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className="font-display font-bold text-scale-md text-text-primary">{idee.theme}</p>
          <span className={`px-2 py-0.5 rounded-full font-body text-scale-xs font-medium shrink-0 ${statutClass}`}>
            {STATUT_IDEE_FORMATION_LABELS[idee.statut]}
          </span>
        </div>
        <p className="font-body text-scale-xs text-text-hint mt-0.5">
          {idee.sf.prenom} {idee.sf.nom} · {format(parseISO(idee.createdAt), 'd MMM yyyy', { locale: fr })}
        </p>
        <p className="font-body text-scale-sm text-text-secondary mt-2">{idee.pourquoi}</p>
        {(idee.raisons.length > 0 || idee.raisonAutre) && (
          <div className="flex flex-wrap gap-1.5 mt-2">
            {idee.raisons.map(r => (
              <span key={r} className="px-2 py-0.5 rounded-full bg-surface-lavender text-brand-primary font-body text-scale-xs">
                {r}
              </span>
            ))}
            {idee.raisonAutre && (
              <span className="px-2 py-0.5 rounded-full bg-surface-lavender text-brand-primary font-body text-scale-xs">
                {idee.raisonAutre}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function IdeesFormationTab() {
  const { data: idees = [], isLoading } = useIdeesFormation()
  const [filterTheme, setFilterTheme] = useState('')
  const [filterSf, setFilterSf] = useState('')
  const [filterRaison, setFilterRaison] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [transformOpen, setTransformOpen] = useState(false)

  const sfOptions = useMemo(() => {
    const names = new Set<string>()
    idees.forEach(i => names.add(`${i.sf.prenom} ${i.sf.nom}`))
    return Array.from(names).sort()
  }, [idees])

  const raisonOptions = useMemo(() => {
    const set = new Set<string>()
    idees.forEach(i => i.raisons.forEach(r => set.add(r)))
    return Array.from(set).sort()
  }, [idees])

  const displayIdees = useMemo(() => {
    return idees.filter(i => {
      if (filterTheme.trim() && !i.theme.toLowerCase().includes(filterTheme.trim().toLowerCase())) return false
      if (filterSf && `${i.sf.prenom} ${i.sf.nom}` !== filterSf) return false
      if (filterRaison && !i.raisons.includes(filterRaison)) return false
      return true
    })
  }, [idees, filterTheme, filterSf, filterRaison])

  function toggleSelect(id: string) {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  const themeDefaut = idees.find(i => i.id === selectedIds[0])?.theme ?? ''

  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-4">
        <input
          type="search"
          value={filterTheme}
          onChange={e => setFilterTheme(e.target.value)}
          placeholder="Rechercher un thème…"
          className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary min-w-0 flex-1 max-w-xs"
          aria-label="Rechercher par thème"
        />
        <select
          value={filterSf}
          onChange={e => setFilterSf(e.target.value)}
          className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
          aria-label="Filtrer par sage-femme"
        >
          <option value="">Toutes les sages-femmes</option>
          {sfOptions.map(name => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
        <select
          value={filterRaison}
          onChange={e => setFilterRaison(e.target.value)}
          className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
          aria-label="Filtrer par motif de la demande"
        >
          <option value="">Tous les motifs</option>
          {raisonOptions.map(r => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>

        {selectedIds.length > 0 && (
          <Button variant="primary" size="sm" onClick={() => setTransformOpen(true)} className="ml-auto">
            Transformer en formation ({selectedIds.length})
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-24 rounded-lg" />
          <Skeleton className="h-24 rounded-lg" />
        </div>
      ) : displayIdees.length === 0 ? (
        <EmptyState title="Aucune idée" description="Aucune idée de formation ne correspond à ces filtres." />
      ) : (
        <div className="flex flex-col gap-3">
          {displayIdees.map(idee => (
            <IdeeCard
              key={idee.id}
              idee={idee}
              selected={selectedIds.includes(idee.id)}
              onToggleSelect={() => toggleSelect(idee.id)}
            />
          ))}
        </div>
      )}

      <TransformerIdeeModal
        ideeIds={selectedIds}
        themeDefaut={themeDefaut}
        open={transformOpen}
        onClose={() => { setTransformOpen(false); setSelectedIds([]) }}
      />
    </div>
  )
}

// ── FormationsPage ────────────────────────────────────────────────────────────

export function FormationsPage() {
  const [onglet, setOnglet] = useState<'catalogue' | 'idees'>('catalogue')
  const { data: formations = [], isLoading, isError } = useFormationsCatalogue()
  const deleteFormation = useDeleteFormation()
  const reorderFormation = useReorderFormation()

  const [selectedFormation, setSelectedFormation] = useState<FormationAvecStats | null>(null)
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<FormationAvecStats | null>(null)
  const [showSkeleton, setShowSkeleton] = useState(false)

  useEffect(() => {
    if (isLoading) {
      const t = setTimeout(() => setShowSkeleton(true), 300)
      return () => clearTimeout(t)
    }
    setShowSkeleton(false)
  }, [isLoading])

  function handleDeleteConfirm() {
    if (!confirmDelete) return
    deleteFormation.mutate(confirmDelete.id, {
      onSuccess: () => { setConfirmDelete(null); setSelectedFormation(null) },
    })
  }

  function moveFormation(index: number, direction: -1 | 1) {
    const current = formations[index]
    const other = formations[index + direction]
    if (!current || !other) return
    reorderFormation.mutate({ id: current.id, ordre: other.ordre })
    reorderFormation.mutate({ id: other.id, ordre: current.ordre })
  }

  return (
    <div data-testid="formations-page">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <h1 className="font-display font-bold text-scale-xl text-text-primary">Formations</h1>
        {onglet === 'catalogue' && !isLoading && (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-surface-lavender text-brand-primary font-body font-bold text-scale-sm">
            {formations.length}
          </span>
        )}
        {onglet === 'catalogue' && (
          <div className="ml-auto">
            <Button variant="primary" onClick={() => setCreateModalOpen(true)}>
              Ajouter une formation
            </Button>
          </div>
        )}
      </div>

      {/* Onglets */}
      <div className="flex gap-2 mb-4">
        <button
          onClick={() => setOnglet('catalogue')}
          className={`px-4 py-2 rounded-lg font-body text-scale-sm font-bold transition-colors focus:outline-none focus:ring-2 focus:ring-brand-primary ${
            onglet === 'catalogue' ? 'bg-brand-primary text-white' : 'bg-surface-lavender text-text-secondary'
          }`}
          aria-pressed={onglet === 'catalogue'}
        >
          Catalogue
        </button>
        <button
          onClick={() => setOnglet('idees')}
          className={`px-4 py-2 rounded-lg font-body text-scale-sm font-bold transition-colors focus:outline-none focus:ring-2 focus:ring-brand-primary ${
            onglet === 'idees' ? 'bg-brand-primary text-white' : 'bg-surface-lavender text-text-secondary'
          }`}
          aria-pressed={onglet === 'idees'}
        >
          Idées reçues
        </button>
      </div>

      {onglet === 'idees' ? (
        <IdeesFormationTab />
      ) : (
        <>
          {/* En-tête colonnes */}
          {!showSkeleton && formations.length > 0 && (
            <div className="flex items-center justify-between px-4 mb-2">
              <span className="font-body text-scale-xs text-text-hint">Formation</span>
              <span className="font-body text-scale-xs text-text-hint">SF complétées</span>
            </div>
          )}

          {/* Liste */}
          {showSkeleton ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-16 rounded-lg" />
              <Skeleton className="h-16 rounded-lg" />
              <Skeleton className="h-16 rounded-lg" />
            </div>
          ) : isError ? (
            <EmptyState title="Erreur de chargement" description="Impossible de charger les formations. Veuillez réessayer." />
          ) : formations.length === 0 ? (
            <EmptyState title="Aucune formation" description="Aucune formation enregistrée pour le moment." />
          ) : (
            <div className="flex flex-col gap-3">
              {formations.map((formation, index) => (
                <FormationCard
                  key={formation.id}
                  formation={formation}
                  onClick={() => setSelectedFormation(formation)}
                  onDelete={e => { e.stopPropagation(); setConfirmDelete(formation) }}
                  canMoveUp={index > 0}
                  canMoveDown={index < formations.length - 1}
                  onMoveUp={() => moveFormation(index, -1)}
                  onMoveDown={() => moveFormation(index, 1)}
                  reorderPending={reorderFormation.isPending}
                />
              ))}
            </div>
          )}
        </>
      )}

      <CreateFormationModal open={createModalOpen} onClose={() => setCreateModalOpen(false)} />

      <Modal
        isOpen={confirmDelete !== null}
        onClose={() => setConfirmDelete(null)}
        title={`Supprimer ${confirmDelete?.intitule ?? ''} ?`}
        confirmLabel="Supprimer"
        cancelLabel="Annuler"
        onConfirm={handleDeleteConfirm}
        variant="danger"
        loading={deleteFormation.isPending}
      >
        Cette action est irréversible. Les données de complétion de toutes les SF seront supprimées.
      </Modal>

      <FormationDetailPanel formation={selectedFormation} onClose={() => setSelectedFormation(null)} />
    </div>
  )
}
