import { useState, useRef } from 'react'
import * as XLSX from 'xlsx'
import { Button } from '@/components/ui'
import { toast } from '@/components/ui'
import { CentreManager } from '../components/CentreManager'
import { useCentresSante, useCreateCentre, useUpdateCentre } from '../hooks/useCentresSante'
import type { CentreSante } from '../types'

function normalizeStr(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()
}

interface ImportRow {
  nom: string
  ville: string
  localite: string
  telephone: string
  action: 'create' | 'update' | 'skip'
  existingId?: string
}

function parseWorkbook(file: File): Promise<Partial<Record<string, string>>[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const data = e.target?.result
        const wb = XLSX.read(data, { type: 'binary' })
        const ws = wb.Sheets[wb.SheetNames[0]]
        const rows = XLSX.utils.sheet_to_json<Partial<Record<string, string>>>(ws, { defval: '' })
        resolve(rows)
      } catch {
        reject(new Error('Impossible de lire le fichier'))
      }
    }
    reader.onerror = () => reject(new Error('Erreur de lecture'))
    reader.readAsBinaryString(file)
  })
}

function downloadTemplate() {
  const ws = XLSX.utils.aoa_to_sheet([
    ['Nom', 'Ville', 'Localité', 'Téléphone'],
    ['Centre de Santé Exemple', 'Abidjan', 'Cocody', '27 22 44 55 66'],
    ['Clinique Santé Plus', 'Bouaké', '', '27 31 22 33 44'],
  ])
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Centres de santé')
  XLSX.writeFile(wb, 'modele-centres-sante.xlsx')
}

function getFieldValue(row: Partial<Record<string, string>>, ...keys: string[]): string {
  for (const key of keys) {
    const found = Object.keys(row).find((k) => normalizeStr(k) === normalizeStr(key))
    if (found && row[found]) return String(row[found]).trim()
  }
  return ''
}

interface ImportPreviewProps {
  rows: ImportRow[]
  onConfirm: () => void
  onCancel: () => void
  isPending: boolean
}

function ImportPreview({ rows, onConfirm, onCancel, isPending }: ImportPreviewProps) {
  const toCreate = rows.filter((r) => r.action === 'create')
  const toUpdate = rows.filter((r) => r.action === 'update')
  const toSkip = rows.filter((r) => r.action === 'skip')

  return (
    <div className="bg-surface-soft border border-border rounded-lg p-4 mb-6">
      <h3 className="font-display font-bold text-scale-sm text-text-primary mb-3">
        Aperçu de l'import
      </h3>

      <div className="flex flex-wrap gap-3 mb-4">
        {toCreate.length > 0 && (
          <span className="inline-flex items-center px-3 py-1 rounded-full bg-green-100 text-green-700 font-body text-scale-sm font-medium">
            {toCreate.length} à créer
          </span>
        )}
        {toUpdate.length > 0 && (
          <span className="inline-flex items-center px-3 py-1 rounded-full bg-blue-100 text-blue-700 font-body text-scale-sm font-medium">
            {toUpdate.length} à mettre à jour
          </span>
        )}
        {toSkip.length > 0 && (
          <span className="inline-flex items-center px-3 py-1 rounded-full bg-surface-lavender text-text-hint font-body text-scale-sm">
            {toSkip.length} déjà à jour / ignorés
          </span>
        )}
      </div>

      {(toCreate.length > 0 || toUpdate.length > 0) && (
        <div className="max-h-48 overflow-y-auto mb-4 border border-border rounded-lg divide-y divide-border">
          {[...toCreate, ...toUpdate].map((row, i) => (
            <div key={i} className="flex items-center gap-3 px-3 py-2">
              <span className={`shrink-0 text-scale-xs font-medium ${row.action === 'create' ? 'text-green-600' : 'text-blue-600'}`}>
                {row.action === 'create' ? '+ Créer' : '~ Màj'}
              </span>
              <span className="font-body text-scale-sm text-text-primary truncate">
                {row.nom}
              </span>
              <span className="font-body text-scale-xs text-text-hint">
                {row.ville}{row.localite ? ` — ${row.localite}` : ''}
              </span>
            </div>
          ))}
        </div>
      )}

      {toCreate.length === 0 && toUpdate.length === 0 ? (
        <p className="font-body text-scale-sm text-text-secondary mb-4">
          Aucune modification nécessaire — tous les centres sont déjà à jour.
        </p>
      ) : null}

      <div className="flex gap-2">
        <Button
          variant="primary"
          disabled={isPending || (toCreate.length === 0 && toUpdate.length === 0)}
          loading={isPending}
          onClick={onConfirm}
        >
          Confirmer l'import
        </Button>
        <Button variant="secondary" disabled={isPending} onClick={onCancel}>
          Annuler
        </Button>
      </div>
    </div>
  )
}

function ImportSection({ centres }: { centres: CentreSante[] }) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [importRows, setImportRows] = useState<ImportRow[] | null>(null)
  const [isParsing, setIsParsing] = useState(false)
  const [importPending, setImportPending] = useState(false)
  const createCentre = useCreateCentre()
  const updateCentre = useUpdateCentre()

  async function handleFile(file: File) {
    setIsParsing(true)
    setImportRows(null)
    try {
      const rawRows = await parseWorkbook(file)
      if (rawRows.length === 0) {
        toast.error('Le fichier est vide ou le format est invalide.')
        return
      }

      const rows: ImportRow[] = []
      for (const raw of rawRows) {
        const nom = getFieldValue(raw, 'nom')
        const ville = getFieldValue(raw, 'ville')
        if (!nom || !ville) continue

        const localite = getFieldValue(raw, 'localite', 'localité')
        const telephone = getFieldValue(raw, 'telephone', 'téléphone')

        const existing = centres.find(
          (c) => normalizeStr(c.nom) === normalizeStr(nom) && normalizeStr(c.ville) === normalizeStr(ville),
        )

        if (existing) {
          const changed =
            normalizeStr(existing.localite ?? '') !== normalizeStr(localite) ||
            normalizeStr(existing.telephone ?? '') !== normalizeStr(telephone)
          rows.push({
            nom, ville, localite, telephone,
            action: changed ? 'update' : 'skip',
            existingId: existing.id,
          })
        } else {
          rows.push({ nom, ville, localite, telephone, action: 'create' })
        }
      }

      if (rows.length === 0) {
        toast.error('Aucune ligne valide (colonnes "Nom" et "Ville" requises).')
        return
      }
      setImportRows(rows)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erreur de lecture du fichier')
    } finally {
      setIsParsing(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  async function handleConfirm() {
    if (!importRows) return
    setImportPending(true)
    let created = 0, updated = 0, errors = 0

    for (const row of importRows) {
      if (row.action === 'skip') continue
      try {
        if (row.action === 'create') {
          await new Promise<void>((res, rej) => {
            createCentre.mutate(
              { nom: row.nom, ville: row.ville, localite: row.localite || undefined, telephone: row.telephone || undefined },
              { onSuccess: () => res(), onError: (e) => rej(e) },
            )
          })
          created++
        } else if (row.action === 'update' && row.existingId) {
          await new Promise<void>((res, rej) => {
            updateCentre.mutate(
              { id: row.existingId!, nom: row.nom, ville: row.ville, localite: row.localite || undefined, telephone: row.telephone || undefined },
              { onSuccess: () => res(), onError: (e) => rej(e) },
            )
          })
          updated++
        }
      } catch {
        errors++
      }
    }

    setImportPending(false)
    setImportRows(null)

    if (errors === 0) {
      toast.success(`Import terminé : ${created} créé(s), ${updated} mis à jour`)
    } else {
      toast.error(`Import partiel : ${created} créé(s), ${updated} mis à jour, ${errors} erreur(s)`)
    }
  }

  return (
    <section aria-label="Import Excel" className="mb-8">
      <h2 className="font-display font-bold text-scale-md text-text-primary mb-4">
        Import depuis Excel
      </h2>

      {importRows ? (
        <ImportPreview
          rows={importRows}
          onConfirm={handleConfirm}
          onCancel={() => setImportRows(null)}
          isPending={importPending}
        />
      ) : (
        <div className="flex flex-wrap gap-3 items-center">
          <Button
            variant="secondary"
            onClick={() => fileInputRef.current?.click()}
            disabled={isParsing}
            loading={isParsing}
          >
            Importer un fichier Excel (.xlsx)
          </Button>
          <button
            type="button"
            onClick={downloadTemplate}
            className="font-body text-scale-sm text-brand-primary hover:underline"
          >
            Télécharger le modèle Excel
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) handleFile(file)
            }}
          />
        </div>
      )}

      <p className="font-body text-scale-xs text-text-hint mt-3">
        Colonnes attendues : <strong>Nom</strong> (requis), <strong>Ville</strong> (requis), Localité, Téléphone.
        Les centres existants (même Nom + Ville) sont mis à jour automatiquement.
      </p>
    </section>
  )
}

export function CentresCoordPage() {
  const { data: centres = [] } = useCentresSante()

  return (
    <div data-testid="centres-coord-page">
      <h1 className="font-display font-bold text-scale-xl text-text-primary mb-6">
        Annuaire des centres de santé
      </h1>

      <ImportSection centres={centres} />

      <CentreManager />
    </div>
  )
}
