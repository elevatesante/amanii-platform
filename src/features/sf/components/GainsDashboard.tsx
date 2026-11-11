import { useEffect, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { Card, EmptyState, Skeleton } from '@/components/ui'
import { useGains } from '@/features/sf/hooks/useGains'
import { formatMontantFCFA } from '@/lib/utils'

export function GainsDashboard() {
  const { data, isLoading } = useGains()
  const [showSkeleton, setShowSkeleton] = useState(false)
  const [expandedMois, setExpandedMois] = useState<string | null>(null)

  useEffect(() => {
    if (!isLoading) {
      setShowSkeleton(false)
      return
    }
    const t = setTimeout(() => setShowSkeleton(true), 300)
    return () => clearTimeout(t)
  }, [isLoading])

  if (showSkeleton) {
    return <Skeleton height={160} className="rounded-lg" />
  }

  if (!isLoading && (!data || (data.mois_courant === null && data.historique.length === 0))) {
    return (
      <EmptyState
        title="Aucun gain pour le moment"
        description="Vos gains s'afficheront dès votre premier téléconseil réalisé."
      />
    )
  }

  if (!data) return null

  const { mois_courant, historique } = data

  return (
    <Card>
      {mois_courant !== null && (
        <div className={historique.length > 0 ? 'pb-4' : undefined}>
          <p className="font-body text-scale-sm text-text-hint mb-2">Mois en cours</p>
          <p className="font-display font-extrabold text-scale-2xl text-brand-primary">
            {formatMontantFCFA(mois_courant.montant_total_du)}
          </p>
          <div className="mt-2 flex flex-col gap-1">
            <p className="font-body font-medium text-scale-sm text-success">
              Versé : {formatMontantFCFA(mois_courant.verse)}
            </p>
            <p className="font-body font-medium text-scale-sm text-warning">
              En attente : {formatMontantFCFA(mois_courant.en_attente)}
            </p>
          </div>
        </div>
      )}

      {historique.length > 0 && (
        <div className={mois_courant !== null ? 'border-t border-border pt-3' : undefined}>
          {historique.map((mois) => {
            const isExpanded = expandedMois === mois.mois
            const moisLabel = format(parseISO(mois.mois), 'MMMM yyyy', { locale: fr })

            return (
              <div key={mois.mois}>
                <button
                  className="w-full flex items-center justify-between min-h-[44px] py-2"
                  onClick={() => setExpandedMois(isExpanded ? null : mois.mois)}
                  aria-expanded={isExpanded}
                >
                  <span className="font-body text-scale-base text-text-primary capitalize">
                    {moisLabel}
                  </span>
                  <span className="font-body text-scale-sm text-text-secondary" aria-hidden>
                    {isExpanded ? '▲' : '▼'}
                  </span>
                </button>

                {isExpanded && (
                  <div className="pb-3 pl-2 flex flex-col gap-1">
                    {mois.derniere_date_paiement ? (
                      <p className="font-body text-scale-sm text-text-secondary">
                        Paiement :{' '}
                        {format(parseISO(mois.derniere_date_paiement), 'd MMMM yyyy', { locale: fr })}
                      </p>
                    ) : (
                      <p className="font-body text-scale-sm text-text-hint">
                        Aucun paiement enregistré
                      </p>
                    )}
                    <p className="font-body text-scale-sm text-text-secondary">
                      {mois.nb_teleconseils} téléconseil
                      {mois.nb_teleconseils > 1 ? 's' : ''} réalisé
                      {mois.nb_teleconseils > 1 ? 's' : ''}
                    </p>
                    <p className="font-body font-medium text-scale-sm text-success">
                      Reçu : {formatMontantFCFA(mois.verse)}
                    </p>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </Card>
  )
}
