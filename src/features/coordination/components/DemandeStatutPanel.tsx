import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { Button, Modal, StatusBadge } from '@/components/ui'
import { useRapportDemande } from '../hooks/useRapportDemande'
import { useUpdateStatutDemande } from '../hooks/useUpdateStatutDemande'
import { useConfig } from '../hooks/useConfig'
import { SatisfactionMessage } from './SatisfactionMessage'
import {
  CANAL_LABELS,
  STATUTS_CC_EDITABLES,
  STATUTS_CC_LABELS,
  MOTIF_ANNULATION_LABELS,
  MOTIF_DEPASSEMENT_LABELS,
} from '../types'
import type { CanalContact, StatutTeleconseil, MotifAnnulation, MotifDepassement } from '../types'

// Sous-ensemble volontairement minimal, réutilisé depuis TeleconseilsCoordPage (coordinatrice)
// et le tableau Téléconseil admin — mêmes règles de validation (motif obligatoire, justificatif
// dépassement, message de satisfaction) que le rôle qui l'ouvre.
export interface DemandeStatutEditable {
  id: string
  identifiant_unique: string
  tel: string
  canal: CanalContact
  heure_arrivee_patiente: string
  statut: StatutTeleconseil
  notes: string | null
  motif_annulation: MotifAnnulation | null
  motif_annulation_autre: string | null
  justificatif_depassement: MotifDepassement | null
  justificatif_depassement_autre: string | null
  sf_assignee: { prenom: string; nom: string } | null
}

function IconClose() {
  return (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
    </svg>
  )
}

function estDepasse60min(demande: DemandeStatutEditable, dureeTotaleS: number | null): boolean {
  if (dureeTotaleS !== null) return dureeTotaleS > 3600
  return Date.now() - parseISO(demande.heure_arrivee_patiente).getTime() > 60 * 60 * 1000
}

function PanelContent({ demande, onClose }: { demande: DemandeStatutEditable; onClose: () => void }) {
  const { data: rapport, isLoading: rapportLoading } = useRapportDemande(demande.id)
  const { data: modeleMessage = '' } = useConfig()
  const { mutate: updateStatut, isPending } = useUpdateStatutDemande()

  // "non_realise" (ancien statut, toujours en base) se comporte comme "annule" une fois rouvert.
  const statutInitial =
    demande.statut === 'non_realise'
      ? 'annule'
      : (STATUTS_CC_EDITABLES as readonly string[]).includes(demande.statut)
        ? (demande.statut as (typeof STATUTS_CC_EDITABLES)[number])
        : null

  const [pendingStatut, setPendingStatut] = useState<StatutTeleconseil | null>(statutInitial)
  const [notesValue, setNotesValue] = useState(demande.notes ?? '')
  const [motifAnnulation, setMotifAnnulation] = useState<MotifAnnulation | null>(demande.motif_annulation)
  const [motifAnnulationAutre, setMotifAnnulationAutre] = useState(demande.motif_annulation_autre ?? '')
  const [justificatifDepassement, setJustificatifDepassement] = useState<MotifDepassement | null>(demande.justificatif_depassement)
  const [justificatifDepassementAutre, setJustificatifDepassementAutre] = useState(demande.justificatif_depassement_autre ?? '')
  const [confirmSansRapportOpen, setConfirmSansRapportOpen] = useState(false)
  const [messageAffiche, setMessageAffiche] = useState(false)

  const depasseLimit = estDepasse60min(demande, rapport?.dureeTotaleS ?? null)

  const annulationInvalide =
    pendingStatut === 'annule' &&
    (motifAnnulation === null || (motifAnnulation === 'autre' && motifAnnulationAutre.trim() === ''))

  const depassementInvalide =
    depasseLimit &&
    (justificatifDepassement === null || (justificatifDepassement === 'autre' && justificatifDepassementAutre.trim() === ''))

  // La consultation passe pour la première fois à « Réalisé » : le message de satisfaction
  // doit avoir été affiché avant de pouvoir clôturer (Terminer la consultation).
  const clotureEnCours = pendingStatut === 'realise' && demande.statut !== 'realise'
  const messageNonPropose = clotureEnCours && !messageAffiche

  const saveDisabled =
    isPending || pendingStatut === null || annulationInvalide || depassementInvalide || messageNonPropose

  function buildInput() {
    return {
      demandeId: demande.id,
      statut: pendingStatut!,
      notes: notesValue.trim() || null,
      motifAnnulation: pendingStatut === 'annule' ? motifAnnulation : null,
      motifAnnulationAutre:
        pendingStatut === 'annule' && motifAnnulation === 'autre'
          ? motifAnnulationAutre.trim() || null
          : null,
      justificatifDepassement: depasseLimit ? justificatifDepassement : null,
      justificatifDepassementAutre:
        depasseLimit && justificatifDepassement === 'autre'
          ? justificatifDepassementAutre.trim() || null
          : null,
    }
  }

  function handleEnregistrer() {
    if (pendingStatut === 'realise' && !rapportLoading && (!rapport || rapport.rapportId === null)) {
      setConfirmSansRapportOpen(true)
      return
    }
    updateStatut(buildInput())
  }

  const afficherSatisfaction = demande.statut === 'realise' || pendingStatut === 'realise'

  return (
    <>
      <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
        <div className="flex items-center gap-2">
          <h2 className="font-display font-bold text-scale-md text-text-primary">
            {demande.identifiant_unique}
          </h2>
          <StatusBadge status={demande.statut} />
        </div>
        <button
          onClick={onClose}
          className="p-2 rounded-full text-text-secondary hover:text-brand-primary hover:bg-surface-lavender transition-colors"
          aria-label="Fermer"
        >
          <IconClose />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-5">
        <section aria-label="Résumé">
          <dl className="space-y-1 font-body text-scale-sm text-text-secondary">
            <div className="flex gap-2">
              <dt className="text-text-hint w-16 shrink-0">Canal</dt>
              <dd>{CANAL_LABELS[demande.canal] ?? demande.canal}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-text-hint w-16 shrink-0">Date</dt>
              <dd>{format(parseISO(demande.heure_arrivee_patiente), 'dd/MM/yyyy HH:mm', { locale: fr })}</dd>
            </div>
            {demande.sf_assignee && (
              <div className="flex gap-2">
                <dt className="text-text-hint w-16 shrink-0">SF</dt>
                <dd>{demande.sf_assignee.prenom} {demande.sf_assignee.nom}</dd>
              </div>
            )}
            {demande.motif_annulation && (
              <div className="flex gap-2">
                <dt className="text-text-hint w-16 shrink-0">Motif</dt>
                <dd>{MOTIF_ANNULATION_LABELS[demande.motif_annulation]}</dd>
              </div>
            )}
          </dl>
        </section>

        {depasseLimit && (
          <div className="rounded-lg p-3 font-body text-scale-sm" style={{ backgroundColor: 'rgba(232,147,10,0.15)', color: '#e8930a' }} role="alert">
            <p className="font-medium mb-2">Durée &gt; 60 min — justificatif requis.</p>
            <select
              className="w-full px-3 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
              value={justificatifDepassement ?? ''}
              onChange={(e) => setJustificatifDepassement((e.target.value as MotifDepassement) || null)}
            >
              <option value="">— Sélectionner —</option>
              {(Object.keys(MOTIF_DEPASSEMENT_LABELS) as MotifDepassement[]).map((m) => (
                <option key={m} value={m}>{MOTIF_DEPASSEMENT_LABELS[m]}</option>
              ))}
            </select>
            {justificatifDepassement === 'autre' && (
              <textarea
                className="mt-2 w-full px-3 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-secondary resize-none focus:outline-none"
                rows={2}
                value={justificatifDepassementAutre}
                onChange={(e) => setJustificatifDepassementAutre(e.target.value)}
                placeholder="Préciser…"
              />
            )}
          </div>
        )}

        <section aria-label="Statut">
          <h3 className="font-display font-bold text-scale-sm text-text-primary mb-2">Statut</h3>
          <select
            className="w-full px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
            value={pendingStatut ?? ''}
            onChange={(e) => setPendingStatut((e.target.value as StatutTeleconseil) || null)}
          >
            <option value="">— Choisir —</option>
            {STATUTS_CC_EDITABLES.map((s) => (
              <option key={s} value={s}>{STATUTS_CC_LABELS[s]}</option>
            ))}
          </select>
          {pendingStatut === 'annule' && (
            <div className="mt-3 flex flex-col gap-2">
              <select
                className="w-full px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
                value={motifAnnulation ?? ''}
                onChange={(e) => setMotifAnnulation((e.target.value as MotifAnnulation) || null)}
              >
                <option value="">— Motif d'annulation —</option>
                {(Object.keys(MOTIF_ANNULATION_LABELS) as MotifAnnulation[]).map((m) => (
                  <option key={m} value={m}>{MOTIF_ANNULATION_LABELS[m]}</option>
                ))}
              </select>
              {motifAnnulation === 'autre' && (
                <textarea
                  className="w-full px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-secondary resize-none focus:outline-none"
                  rows={2}
                  value={motifAnnulationAutre}
                  onChange={(e) => setMotifAnnulationAutre(e.target.value)}
                  placeholder="Préciser…"
                />
              )}
            </div>
          )}
        </section>

        <section aria-label="Notes">
          <h3 className="font-display font-bold text-scale-sm text-text-primary mb-2">Notes</h3>
          <textarea
            className="w-full px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-secondary resize-none focus:outline-none"
            rows={3}
            value={notesValue}
            onChange={(e) => setNotesValue(e.target.value)}
            placeholder="Notes libres…"
          />
        </section>

        {afficherSatisfaction && (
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
              onAfficher={() => setMessageAffiche(true)}
            />
            {messageNonPropose && (
              <p className="font-body text-scale-xs text-text-hint mt-2">
                Affichez le message ci-dessus avant de terminer la consultation.
              </p>
            )}
          </section>
        )}
      </div>

      <div className="px-5 py-4 border-t border-border shrink-0">
        <Button variant="primary" fullWidth disabled={saveDisabled} loading={isPending} onClick={handleEnregistrer}>
          {clotureEnCours ? 'Terminer la consultation' : 'Enregistrer'}
        </Button>
      </div>

      <Modal
        isOpen={confirmSansRapportOpen}
        onClose={() => setConfirmSansRapportOpen(false)}
        title="Aucun rapport soumis"
        confirmLabel="Confirmer quand même"
        onConfirm={() => { setConfirmSansRapportOpen(false); updateStatut(buildInput()) }}
      >
        Aucun rapport soumis — les gains ne seront comptabilisés qu'après soumission du rapport.
      </Modal>
    </>
  )
}

export function DemandeStatutPanel({
  demande,
  onClose,
}: {
  demande: DemandeStatutEditable | null
  onClose: () => void
}) {
  const panelOpen = demande !== null

  return (
    <>
      {panelOpen && (
        <div
          className="fixed inset-0 z-30 lg:hidden"
          style={{ backgroundColor: 'rgba(26,10,46,0.5)' }}
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <div
        className={`fixed inset-y-0 right-0 z-40 w-full max-w-[420px] bg-surface-base shadow-[-8px_0_24px_rgba(100,42,133,0.12)] flex flex-col transform transition-transform duration-150 ease-out ${
          panelOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
        role="complementary"
        aria-label="Modifier le statut"
        data-testid="demande-statut-panel"
      >
        {demande && <PanelContent demande={demande} onClose={onClose} />}
      </div>
    </>
  )
}
