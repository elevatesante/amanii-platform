import { useState, useMemo, useEffect, useRef } from 'react'
import { Button, EmptyState, Skeleton, Modal } from '@/components/ui'
import {
  useCentresSante,
  useCreateCentre,
  useUpdateCentre,
  useDeleteCentre,
} from '../hooks/useCentresSante'
import type { CentreSante } from '../types'

// ── CSV Import helpers ─────────────────────────────────────────────────────────
//
// Colonnes obligatoires : Établissement, Ville, Pays (une ligne à qui il en manque
// une est incomplète — jamais affichée à la SF, jamais importée).
// Colonnes optionnelles : Commune (≈ localité, surtout utile pour Abidjan), Région,
// District — purement informatives, jamais requises pour valider l'import.
// Reconnaissance des colonnes tolérante à la casse et aux variantes courantes.

interface CsvRow {
  nom: string
  ville: string
  pays: string
  localite?: string
  telephone?: string
  region?: string
  district?: string
}

function normalizeHeader(h: string): string {
  return h.replace(/^["']|["']$/g, '').trim().toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

const HEADER_ALIASES: Record<string, string[]> = {
  nom: ['nom', 'etablissement', 'structure sanitaire', 'structure'],
  ville: ['ville', 'city'],
  pays: ['pays', 'country'],
  localite: ['localite', 'commune', 'quartier'],
  telephone: ['telephone', 'tel', 'phone'],
  region: ['region'],
  district: ['district'],
}

function findColumn(headers: string[], field: keyof typeof HEADER_ALIASES): number {
  return headers.findIndex(h => HEADER_ALIASES[field].includes(h))
}

export function parseCsvCentres(text: string): { rows: CsvRow[]; incomplete: number } {
  const lines = text.split(/\r?\n/).filter(l => l.trim())
  if (lines.length < 2) return { rows: [], incomplete: 0 }
  const sep = lines[0].includes(';') ? ';' : ','
  const headers = lines[0].split(sep).map(normalizeHeader)
  const idxNom = findColumn(headers, 'nom')
  const idxVille = findColumn(headers, 'ville')
  const idxPays = findColumn(headers, 'pays')
  const idxLoc = findColumn(headers, 'localite')
  const idxTel = findColumn(headers, 'telephone')
  const idxRegion = findColumn(headers, 'region')
  const idxDistrict = findColumn(headers, 'district')
  if (idxNom < 0 || idxVille < 0) return { rows: [], incomplete: 0 }

  const rows: CsvRow[] = []
  let incomplete = 0
  for (const line of lines.slice(1)) {
    const cells = line.split(sep).map(c => c.replace(/^["']|["']$/g, '').trim())
    const nom = cells[idxNom] ?? ''
    const ville = cells[idxVille] ?? ''
    // Pays : colonne absente du fichier -> Côte d'Ivoire par défaut (non bloquant) ;
    // colonne présente mais vide sur une ligne -> ligne incomplète.
    const pays = idxPays >= 0 ? (cells[idxPays] ?? '') : "Côte d'Ivoire"
    if (!nom || !ville || !pays) { incomplete++; continue }
    rows.push({
      nom, ville, pays,
      localite: idxLoc >= 0 ? (cells[idxLoc] || undefined) : undefined,
      telephone: idxTel >= 0 ? (cells[idxTel] || undefined) : undefined,
      region: idxRegion >= 0 ? (cells[idxRegion] || undefined) : undefined,
      district: idxDistrict >= 0 ? (cells[idxDistrict] || undefined) : undefined,
    })
  }
  return { rows, incomplete }
}

function normalizeStr(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

// ── CentreRow ─────────────────────────────────────────────────────────────────

function CentreRow({
  centre,
  onEdit,
  onDelete,
}: {
  centre: CentreSante
  onEdit: () => void
  onDelete: () => void
}) {
  return (
    <div className="bg-surface-base border border-border rounded-lg p-4
                    shadow-[0_1px_4px_rgba(100,42,133,0.08)]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <p className="font-display font-bold text-scale-md text-text-primary truncate">
            {centre.nom}
          </p>
          <p className="font-body text-scale-sm text-text-secondary mt-0.5">
            {centre.ville}{centre.localite ? ` — ${centre.localite}` : ''}
          </p>
          {centre.telephone && (
            <p className="font-body text-scale-sm text-text-hint mt-0.5">
              {centre.telephone}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <Button
            variant="secondary"
            size="sm"
            onClick={onEdit}
            style={{ minHeight: 44 }}
            aria-label={`Modifier ${centre.nom}`}
          >
            Modifier
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={onDelete}
            style={{ minHeight: 44 }}
            aria-label={`Supprimer ${centre.nom}`}
          >
            Supprimer
          </Button>
        </div>
      </div>
    </div>
  )
}

// ── CentreFormModal ───────────────────────────────────────────────────────────

function CentreFormModal({
  open,
  onClose,
  centre,
}: {
  open: boolean
  onClose: () => void
  centre: CentreSante | null
}) {
  const [nom, setNom] = useState('')
  const [ville, setVille] = useState('')
  const [localite, setLocalite] = useState('')
  const [telephone, setTelephone] = useState('')
  const [region, setRegion] = useState('')
  const [district, setDistrict] = useState('')
  const [pays, setPays] = useState('')
  const createCentre = useCreateCentre()
  const updateCentre = useUpdateCentre()

  const mutation = centre ? updateCentre : createCentre
  const isPending = mutation.isPending
  const isFormInvalid = !nom.trim() || !ville.trim()

  useEffect(() => {
    if (open) {
      setNom(centre?.nom ?? '')
      setVille(centre?.ville ?? '')
      setLocalite(centre?.localite ?? '')
      setTelephone(centre?.telephone ?? '')
      setRegion(centre?.region ?? '')
      setDistrict(centre?.district ?? '')
      setPays(centre?.pays ?? '')
    }
  }, [open, centre])

  function handleSubmit() {
    if (isPending || !nom.trim() || !ville.trim()) return
    const params = {
      nom, ville,
      localite: localite || undefined,
      telephone: telephone || undefined,
      region: region || undefined,
      district: district || undefined,
      pays: pays || undefined,
    }
    if (centre) {
      updateCentre.mutate({ id: centre.id, ...params }, { onSuccess: onClose })
    } else {
      createCentre.mutate(params, { onSuccess: onClose })
    }
  }

  const title = centre ? 'Modifier le centre' : 'Ajouter un centre'

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title={title}
      confirmLabel={isPending ? 'En cours...' : 'Enregistrer'}
      cancelLabel="Annuler"
      onConfirm={handleSubmit}
      loading={isPending}
      confirmDisabled={isFormInvalid}
    >
      <div className="flex flex-col gap-4">
        <div>
          <label htmlFor="centre-nom" className="block font-body text-scale-sm text-text-primary mb-1">
            Nom <span className="text-red-500">*</span>
          </label>
          <input
            id="centre-nom"
            type="text"
            aria-label="Nom du centre"
            aria-required="true"
            value={nom}
            onChange={e => setNom(e.target.value)}
            className="w-full px-3 border border-border rounded-lg font-body text-scale-base text-text-primary
                       focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base"
            style={{ height: 48 }}
            placeholder="Nom du centre de santé"
          />
        </div>
        <div>
          <label htmlFor="centre-ville" className="block font-body text-scale-sm text-text-primary mb-1">
            Ville <span className="text-red-500">*</span>
          </label>
          <input
            id="centre-ville"
            type="text"
            aria-label="Ville"
            aria-required="true"
            value={ville}
            onChange={e => setVille(e.target.value)}
            className="w-full px-3 border border-border rounded-lg font-body text-scale-base text-text-primary
                       focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base"
            style={{ height: 48 }}
            placeholder="Ville"
          />
        </div>
        <div>
          <label htmlFor="centre-localite" className="block font-body text-scale-sm text-text-primary mb-1">
            Commune <span className="text-text-hint">(optionnel — surtout pour Abidjan)</span>
          </label>
          <input
            id="centre-localite"
            type="text"
            aria-label="Commune"
            value={localite}
            onChange={e => setLocalite(e.target.value)}
            className="w-full px-3 border border-border rounded-lg font-body text-scale-base text-text-primary
                       focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base"
            style={{ height: 48 }}
            placeholder="Ex : Abobo, Yopougon (optionnel)"
          />
        </div>
        <div>
          <label htmlFor="centre-telephone" className="block font-body text-scale-sm text-text-primary mb-1">
            Téléphone <span className="text-text-hint">(optionnel)</span>
          </label>
          <input
            id="centre-telephone"
            type="text"
            aria-label="Téléphone"
            value={telephone}
            onChange={e => setTelephone(e.target.value)}
            className="w-full px-3 border border-border rounded-lg font-body text-scale-base text-text-primary
                       focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base"
            style={{ height: 48 }}
            placeholder="Téléphone (optionnel)"
          />
        </div>
        <div>
          <label htmlFor="centre-pays" className="block font-body text-scale-sm text-text-primary mb-1">
            Pays <span className="text-text-hint">(optionnel — Côte d'Ivoire par défaut)</span>
          </label>
          <input
            id="centre-pays"
            type="text"
            aria-label="Pays"
            value={pays}
            onChange={e => setPays(e.target.value)}
            className="w-full px-3 border border-border rounded-lg font-body text-scale-base text-text-primary
                       focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base"
            style={{ height: 48 }}
            placeholder="Côte d'Ivoire"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="centre-region" className="block font-body text-scale-sm text-text-primary mb-1">
              Région <span className="text-text-hint">(informatif)</span>
            </label>
            <input
              id="centre-region"
              type="text"
              aria-label="Région"
              value={region}
              onChange={e => setRegion(e.target.value)}
              className="w-full px-3 border border-border rounded-lg font-body text-scale-base text-text-primary
                         focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base"
              style={{ height: 48 }}
              placeholder="(optionnel)"
            />
          </div>
          <div>
            <label htmlFor="centre-district" className="block font-body text-scale-sm text-text-primary mb-1">
              District <span className="text-text-hint">(informatif)</span>
            </label>
            <input
              id="centre-district"
              type="text"
              aria-label="District"
              value={district}
              onChange={e => setDistrict(e.target.value)}
              className="w-full px-3 border border-border rounded-lg font-body text-scale-base text-text-primary
                         focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base"
              style={{ height: 48 }}
              placeholder="(optionnel)"
            />
          </div>
        </div>
      </div>
    </Modal>
  )
}

// ── DeleteCentreModal ─────────────────────────────────────────────────────────

function DeleteCentreModal({
  centre,
  onClose,
}: {
  centre: CentreSante | null
  onClose: () => void
}) {
  const deleteCentre = useDeleteCentre()

  function handleConfirm() {
    if (!centre || deleteCentre.isPending) return
    deleteCentre.mutate(centre.id, { onSuccess: onClose })
  }

  return (
    <Modal
      isOpen={centre !== null}
      onClose={onClose}
      title={centre ? `Supprimer ${centre.nom} ?` : ''}
      confirmLabel="Supprimer"
      cancelLabel="Annuler"
      onConfirm={handleConfirm}
      variant="danger"
      loading={deleteCentre.isPending}
    >
      Cette action est irréversible. Ce centre ne s'affichera plus dans les résultats de recherche des sages-femmes.
    </Modal>
  )
}

// ── CentreManager ─────────────────────────────────────────────────────────────

export function CentreManager() {
  const { data: centres, isLoading, isError } = useCentresSante()
  const createCentre = useCreateCentre()
  const [query, setQuery] = useState('')
  const [editingCentre, setEditingCentre] = useState<CentreSante | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<CentreSante | null>(null)
  const [showSkeleton, setShowSkeleton] = useState(false)
  const [csvImporting, setCsvImporting] = useState(false)
  const [csvResult, setCsvResult] = useState<{ ok: number; errors: number } | null>(null)
  const csvInputRef = useRef<HTMLInputElement>(null)

  async function handleCsvFile(file: File) {
    setCsvImporting(true)
    setCsvResult(null)
    try {
      const text = await file.text()
      const { rows, incomplete } = parseCsvCentres(text)
      if (rows.length === 0) {
        setCsvResult({ ok: 0, errors: incomplete })
        setCsvImporting(false)
        return
      }
      let ok = 0, errors = incomplete
      for (const row of rows) {
        try {
          await createCentre.mutateAsync(row)
          ok++
        } catch {
          errors++
        }
      }
      setCsvResult({ ok, errors })
    } catch {
      setCsvResult({ ok: 0, errors: 1 })
    } finally {
      setCsvImporting(false)
      if (csvInputRef.current) csvInputRef.current.value = ''
    }
  }

  useEffect(() => {
    if (isLoading) {
      const t = setTimeout(() => setShowSkeleton(true), 300)
      return () => clearTimeout(t)
    }
    setShowSkeleton(false)
  }, [isLoading])

  const centresFiltres = useMemo(() => {
    if (!centres) return []
    if (!query.trim()) return centres
    const q = normalizeStr(query.trim())
    return centres.filter(c =>
      normalizeStr(c.nom).includes(q) ||
      normalizeStr(c.ville).includes(q) ||
      normalizeStr(c.localite ?? '').includes(q) ||
      normalizeStr(c.telephone ?? '').includes(q)
    )
  }, [centres, query])

  return (
    <div data-testid="centre-manager">
      {/* En-tête */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <h2 className="font-display font-bold text-scale-lg text-text-primary">
          Annuaire des centres de santé
        </h2>
        {!isError && (
          <div className="ml-auto flex gap-2 flex-wrap">
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              aria-label="Importer un fichier CSV"
              onChange={e => { const f = e.target.files?.[0]; if (f) handleCsvFile(f) }}
            />
            <Button
              variant="secondary"
              style={{ minHeight: 44 }}
              onClick={() => csvInputRef.current?.click()}
              disabled={csvImporting}
            >
              {csvImporting ? 'Import...' : 'Importer CSV'}
            </Button>
            <Button
              variant="primary"
              style={{ minHeight: 44 }}
              onClick={() => { setEditingCentre(null); setFormOpen(true) }}
            >
              Ajouter un centre
            </Button>
          </div>
        )}
      </div>

      {/* Résultat import CSV */}
      {csvResult && (
        <div className={`mb-3 px-4 py-2.5 rounded-lg font-body text-scale-sm ${csvResult.errors > 0 ? 'bg-amber-50 text-amber-700 border border-amber-200' : 'bg-green-50 text-green-700 border border-green-200'}`}>
          {csvResult.ok > 0 && <span>{csvResult.ok} centre{csvResult.ok > 1 ? 's' : ''} importé{csvResult.ok > 1 ? 's' : ''} avec succès. </span>}
          {csvResult.errors > 0 && <span>{csvResult.errors} ligne{csvResult.errors > 1 ? 's' : ''} ignorée{csvResult.errors > 1 ? 's' : ''} (doublon ou données manquantes).</span>}
          {csvResult.ok === 0 && csvResult.errors === 0 && <span>Aucune ligne valide trouvée. Vérifiez que le CSV contient les colonnes "nom" et "ville".</span>}
          <button onClick={() => setCsvResult(null)} className="ml-3 text-text-hint hover:text-text-secondary" aria-label="Fermer">×</button>
        </div>
      )}

      {/* Barre de recherche */}
      <div className="mb-4">
        <input
          type="search"
          aria-label="Rechercher un centre"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Rechercher par nom, ville, localité ou téléphone…"
          className="w-full px-4 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary
                     focus:outline-none focus:ring-2 focus:ring-brand-primary"
          style={{ height: 44 }}
        />
      </div>

      {/* Liste */}
      {showSkeleton ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-16 rounded-lg" />
          <Skeleton className="h-16 rounded-lg" />
          <Skeleton className="h-16 rounded-lg" />
        </div>
      ) : isError ? (
        <EmptyState
          title="Erreur de chargement"
          description="Impossible de charger l'annuaire."
        />
      ) : centresFiltres.length === 0 && !isLoading && !query.trim() ? (
        <EmptyState
          title="Aucun centre dans l'annuaire."
          description="Ajoutez le premier centre."
        />
      ) : centresFiltres.length === 0 && !isLoading && query.trim() ? (
        <p className="font-body text-scale-sm text-text-secondary py-4">
          Aucun résultat pour "{query}".
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {centresFiltres.map(centre => (
            <CentreRow
              key={centre.id}
              centre={centre}
              onEdit={() => { setEditingCentre(centre); setFormOpen(true) }}
              onDelete={() => setDeleteTarget(centre)}
            />
          ))}
        </div>
      )}

      <CentreFormModal
        open={formOpen}
        onClose={() => { setFormOpen(false); setEditingCentre(null) }}
        centre={editingCentre}
      />
      <DeleteCentreModal
        centre={deleteTarget}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  )
}
