import { useEffect, useState } from 'react'
import { Modal, Skeleton } from '@/components/ui'
import { cn } from '@/lib/utils'
import { useFormations, useMarquerFormationComplete } from '@/features/sf/hooks/useFormations'
import type { FormationAvecStatut } from '@/features/sf/hooks/useFormations'
import { FormulaireIdeeFormation } from '@/features/sf/components/FormulaireIdeeFormation'

function ProgressBar({ value, max }: { value: number; max: number }) {
  const pct = max === 0 ? 0 : Math.round((value / max) * 100)
  return (
    <div className="flex items-center gap-3">
      <div className="flex-1 h-2 bg-surface-lavender rounded-full overflow-hidden">
        <div
          className="h-full bg-brand-primary rounded-full transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="font-body text-scale-sm font-medium text-brand-primary shrink-0">
        {pct}%
      </span>
    </div>
  )
}

function FormationItem({
  formation,
  onMarquer,
}: {
  formation: FormationAvecStatut
  onMarquer: (id: string) => void
}) {
  const hasLink = !!formation.lien_drive
  const showActions = hasLink || !formation.completee

  return (
    <div className="rounded-xl border border-border bg-surface-soft overflow-hidden">
      <div className="p-4 flex items-start gap-3">
        <div
          className={cn(
            'mt-0.5 shrink-0 w-5 h-5 rounded-full flex items-center justify-center',
            formation.completee ? 'bg-status-done' : 'border-2 border-border',
          )}
          aria-hidden="true"
        >
          {formation.completee && (
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <path d="M2 5l2.5 2.5L8 2.5" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </div>

        <div className="flex-1 min-w-0">
          <p className={cn(
            'font-display font-bold text-scale-base leading-snug',
            formation.completee ? 'text-text-secondary' : 'text-text-primary',
          )}>
            {formation.intitule}
          </p>
          <span className={cn(
            'inline-flex items-center mt-1.5 px-2 py-0.5 rounded-full font-body font-medium text-scale-xs',
            formation.completee
              ? 'bg-status-done/15 text-status-done'
              : 'bg-status-todo/15 text-status-todo',
          )}>
            {formation.completee ? 'Complétée ✓' : 'À faire'}
          </span>
        </div>
      </div>

      {showActions && (
        <div className={cn(
          'flex border-t border-border',
          !formation.completee ? 'divide-x divide-border' : '',
        )}>
          {/* Toujours présent — grisé si pas de lien */}
          {hasLink ? (
            <a
              href={formation.lien_drive!}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 flex items-center justify-center gap-1.5 py-3 font-body font-medium text-scale-sm text-brand-primary hover:bg-surface-lavender/50 transition-colors"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6" />
                <polyline points="15 3 21 3 21 9" />
                <line x1="10" y1="14" x2="21" y2="3" />
              </svg>
              Ouvrir le support
            </a>
          ) : (
            <span className="flex-1 flex items-center justify-center gap-1.5 py-3 font-body font-medium text-scale-sm text-text-hint cursor-not-allowed">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6" />
                <polyline points="15 3 21 3 21 9" />
                <line x1="10" y1="14" x2="21" y2="3" />
              </svg>
              Ouvrir le support
            </span>
          )}

          {!formation.completee && (
            <button
              type="button"
              onClick={() => onMarquer(formation.id)}
              className="flex-1 flex items-center justify-center py-3 font-body font-medium text-scale-sm text-text-secondary hover:bg-surface-lavender/50 transition-colors"
            >
              Marquer complétée
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function SFFormationsPage() {
  const { data: formations = [], isLoading } = useFormations()
  const marquer = useMarquerFormationComplete()
  const [showSkeleton, setShowSkeleton] = useState(false)
  const [confirmFormationId, setConfirmFormationId] = useState<string | null>(null)
  const [ideeFormOpen, setIdeeFormOpen] = useState(false)

  useEffect(() => {
    if (!isLoading) { setShowSkeleton(false); return }
    const t = setTimeout(() => setShowSkeleton(true), 300)
    return () => clearTimeout(t)
  }, [isLoading])

  const completees = formations.filter((f) => f.completee)
  const total = formations.length

  if (showSkeleton) {
    return (
      <div className="pt-6 flex flex-col gap-4">
        <div className="h-7 w-36 animate-shimmer bg-surface-lavender rounded-lg" />
        <div className="h-3 animate-shimmer bg-surface-lavender rounded-full" />
        <div className="h-20 animate-shimmer bg-surface-lavender rounded-xl" />
        <div className="h-20 animate-shimmer bg-surface-lavender rounded-xl" />
        <div className="h-20 animate-shimmer bg-surface-lavender rounded-xl" />
      </div>
    )
  }

  return (
    <div className="pt-6 pb-8 flex flex-col gap-6">
      <div>
        <h1 className="font-display font-bold text-scale-lg text-text-primary mb-4">
          Formations
        </h1>
        {total > 0 && (
          <div className="bg-surface-soft rounded-xl border border-border p-4 flex flex-col gap-2">
            <div className="flex items-baseline justify-between">
              <span className="font-body text-scale-sm text-text-secondary">
                {completees.length} sur {total} formation{total > 1 ? 's' : ''} complétée{completees.length > 1 ? 's' : ''}
              </span>
              <span className="font-display font-bold text-scale-lg text-brand-primary">
                {total === 0 ? 0 : Math.round((completees.length / total) * 100)}%
              </span>
            </div>
            <ProgressBar value={completees.length} max={total} />
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => setIdeeFormOpen(true)}
        className="w-full py-3 rounded-xl border border-dashed border-brand-primary text-brand-primary font-body font-medium text-scale-sm hover:bg-surface-lavender transition-colors"
      >
        + Soumettre une idée de formation
      </button>

      {total === 0 ? (
        <p className="text-scale-sm font-body text-text-hint text-center py-6">
          Aucune formation disponible pour le moment.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {formations.map((formation) => (
            <FormationItem
              key={formation.id}
              formation={formation}
              onMarquer={(id) => setConfirmFormationId(id)}
            />
          ))}
        </div>
      )}

      <Modal
        isOpen={confirmFormationId !== null}
        onClose={() => setConfirmFormationId(null)}
        title="Confirmer la complétion"
        confirmLabel="Marquer comme complétée"
        cancelLabel="Annuler"
        loading={marquer.isPending}
        onConfirm={() => {
          if (confirmFormationId) {
            marquer.mutate(confirmFormationId, {
              onSettled: () => setConfirmFormationId(null),
            })
          }
        }}
      >
        Cette action est irréversible — vous ne pourrez pas revenir en arrière.
      </Modal>

      <FormulaireIdeeFormation open={ideeFormOpen} onClose={() => setIdeeFormOpen(false)} />
    </div>
  )
}
