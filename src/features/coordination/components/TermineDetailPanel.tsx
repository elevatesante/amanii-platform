import { format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { Button } from '@/components/ui'
import { useRapportDemande } from '../hooks/useRapportDemande'
import { useConfig } from '../hooks/useConfig'
import { SatisfactionMessage } from './SatisfactionMessage'
import type { Demande } from '../types'
import { CANAL_LABELS } from '../types'
import { numeroTelSuspect, formatTelAffichage } from '@/lib/phone'

function IconClose() {
  return (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
    </svg>
  )
}

interface TermineDetailPanelProps {
  demande: Demande | null
  onClose: () => void
  onTerminer: (demandeId: string) => void
}

export function TermineDetailPanel({ demande, onClose, onTerminer }: TermineDetailPanelProps) {
  const isOpen = demande !== null
  const { data: rapport } = useRapportDemande(demande?.id ?? null)
  const { data: modeleMessage = '' } = useConfig()

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-30 lg:hidden"
          style={{ backgroundColor: 'rgba(26,10,46,0.5)' }}
          onClick={onClose}
          aria-hidden="true"
          data-testid="termine-panel-overlay"
        />
      )}

      <div
        className={`fixed inset-y-0 right-0 z-40 w-full max-w-[420px] bg-surface-base shadow-[-8px_0_24px_rgba(100,42,133,0.12)] flex flex-col transform transition-transform duration-150 ease-out ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
        role="complementary"
        aria-label="Détail de la consultation terminée"
        data-testid="termine-panel"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
          <div>
            <h2 className="font-display font-bold text-scale-md text-text-primary">
              Consultation terminée
            </h2>
            {demande && (
              <p className="font-body text-scale-xs text-text-hint">{demande.identifiant_unique}</p>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full text-text-secondary hover:text-brand-primary hover:bg-surface-lavender transition-colors"
            aria-label="Fermer"
          >
            <IconClose />
          </button>
        </div>

        {demande && (
          <>
            <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-5">
              <section aria-label="Résumé">
                <dl className="space-y-1 font-body text-scale-sm text-text-secondary">
                  <div className="flex gap-2">
                    <dt className="text-text-hint w-24 shrink-0">Numéro</dt>
                    <dd className="flex items-center gap-1.5">
                      {formatTelAffichage(demande.tel)}
                      {numeroTelSuspect(demande.tel) && (
                        <span className="inline-flex px-1.5 py-0.5 rounded-full bg-error/10 text-error font-body text-scale-xs" title="Ce numéro ne correspond pas au format attendu pour son pays.">
                          ⚠️
                        </span>
                      )}
                    </dd>
                  </div>
                  <div className="flex gap-2">
                    <dt className="text-text-hint w-24 shrink-0">Canal</dt>
                    <dd>{CANAL_LABELS[demande.canal] ?? demande.canal}</dd>
                  </div>
                  {demande.sf_assignee && (
                    <div className="flex gap-2">
                      <dt className="text-text-hint w-24 shrink-0">Sage-femme</dt>
                      <dd>{demande.sf_assignee.prenom} {demande.sf_assignee.nom}</dd>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <dt className="text-text-hint w-24 shrink-0">Date</dt>
                    <dd>{format(parseISO(demande.heure_arrivee_patiente), 'dd/MM/yyyy HH:mm', { locale: fr })}</dd>
                  </div>
                </dl>
              </section>

              <section aria-label="Message de satisfaction">
                <h3 className="font-display font-bold text-scale-sm text-text-primary mb-2">
                  Message de satisfaction
                </h3>
                <SatisfactionMessage
                  tel={demande.tel}
                  centresOrientes={rapport?.centresOrientes ?? null}
                  suiviRecommande={rapport?.suiviRecommande ?? false}
                  dateSuiviSuggeree={rapport?.dateSuiviSuggeree ?? null}
                  sfPrenom={demande.sf_assignee?.prenom}
                  sfNom={demande.sf_assignee?.nom}
                  modeleMessage={modeleMessage}
                />
              </section>
            </div>

            <div className="px-5 py-4 border-t border-border shrink-0">
              <Button
                variant="primary"
                fullWidth
                onClick={() => { onTerminer(demande.id); onClose() }}
              >
                Terminer la consultation
              </Button>
            </div>
          </>
        )}
      </div>
    </>
  )
}
