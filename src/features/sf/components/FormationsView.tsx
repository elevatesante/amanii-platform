import { useEffect, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { Button, Card, EmptyState, Modal, Skeleton } from '@/components/ui'
import { useFormations, useMarquerFormationComplete } from '@/features/sf/hooks/useFormations'

export function FormationsView() {
  const { data: formations = [], isLoading } = useFormations()
  const marquer = useMarquerFormationComplete()
  const [showSkeleton, setShowSkeleton] = useState(false)
  const [confirmFormationId, setConfirmFormationId] = useState<string | null>(null)

  useEffect(() => {
    if (!isLoading) { setShowSkeleton(false); return }
    const t = setTimeout(() => setShowSkeleton(true), 300)
    return () => clearTimeout(t)
  }, [isLoading])

  if (showSkeleton) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton height={80} className="rounded-lg" />
        <Skeleton height={80} className="rounded-lg" />
        <Skeleton height={80} className="rounded-lg" />
      </div>
    )
  }

  if (!isLoading && formations.length === 0) {
    return (
      <EmptyState
        title="Aucune formation disponible"
        description="Aucune formation disponible pour le moment."
      />
    )
  }

  return (
    <>
      <div className="flex flex-col gap-3">
        {formations.map((formation) => (
          <Card key={formation.id}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex-1 min-w-0">
                <p className="font-display font-bold text-scale-base text-text-primary">
                  {formation.intitule}
                </p>
                {formation.date_formation && (
                  <p className="font-body text-scale-sm text-text-secondary mt-1">
                    {format(parseISO(formation.date_formation), 'd MMMM yyyy', { locale: fr })}
                  </p>
                )}
              </div>
              <span
                className={
                  formation.completee
                    ? 'shrink-0 inline-flex items-center px-2 py-0.5 rounded-full font-body font-medium text-scale-xs bg-status-done/15 text-status-done'
                    : 'shrink-0 inline-flex items-center px-2 py-0.5 rounded-full font-body font-medium text-scale-xs bg-status-todo/15 text-status-todo'
                }
              >
                {formation.completee ? 'Complétée' : 'À faire'}
              </span>
            </div>

            {!formation.completee && (
              <div className="mt-3">
                <Button
                  variant="secondary"
                  size="md"
                  fullWidth
                  onClick={() => setConfirmFormationId(formation.id)}
                  disabled={marquer.isPending}
                >
                  Marquer comme complétée
                </Button>
              </div>
            )}
          </Card>
        ))}
      </div>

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
    </>
  )
}
