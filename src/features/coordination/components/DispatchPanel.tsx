import { useState, useEffect } from 'react'
import { parseISO, differenceInMinutes, format } from 'date-fns'
import { fr } from 'date-fns/locale'
import { Button, Modal } from '@/components/ui'
import { toast } from '@/components/ui'
import { useDispatcherSf } from '../hooks/useDispatcherSf'
import { useArreterDispatch } from '../hooks/useReattributionAuto'
import { useUpdateStatutDemande } from '../hooks/useUpdateStatutDemande'
import { DispatchHistorique } from './DispatchHistorique'
import { BadgeChatbot } from './BadgeChatbot'
import { MediasPatiente } from '@/components/MediasPatiente'
import { genererMessageContact } from '../pages/FileAttentePage'
import type { Demande, SfDisponible, TeleconseilHistorique, MotifAnnulation } from '../types'
import { CANAL_LABELS, MOTIF_ANNULATION_LABELS } from '../types'
import { numeroTelSuspect, formatTelAffichage } from '@/lib/phone'
import { formatDuree } from '@/lib/duree'

const MOTIFS_ANNULATION_ORDRE: MotifAnnulation[] = [
  'patiente_injoignable',
  'erreur_saisie',
  'doublon',
  'patiente_a_resolu',
  'hors_perimetre',
  'aucune_sf_disponible',
  'test',
  'autre',
]

function IconClose() {
  return (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
    </svg>
  )
}

function IconArrowLeft() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
    </svg>
  )
}

function formatHeure(iso: string): string {
  return format(parseISO(iso), 'HH:mm', { locale: fr })
}

// Horaires d'ouverture Amanii réels : 8h-23h (voir api/_lib/systemPrompt.ts) — "soir"
// couvrait à tort seulement jusqu'à 20h (Sophietall, 2026-09-17).
const CRENEAU_PLAGES: Record<string, string> = {
  matin: '8h–12h',
  apres_midi: '12h–17h',
  soir: '17h–23h',
}

function formatCreneaux(creneaux: string[]): string {
  if (creneaux.length === 0) return 'Indisponible'
  if (creneaux.includes('matin') && creneaux.includes('apres_midi') && creneaux.includes('soir')) return '8h–23h'
  if (creneaux.includes('matin') && creneaux.includes('apres_midi')) return '8h–17h'
  if (creneaux.includes('apres_midi') && creneaux.includes('soir')) return '12h–23h'
  return creneaux.map((c) => CRENEAU_PLAGES[c] ?? c).join(', ')
}

const STATUTS_EN_COURS = ['en_attente_sf', 'accepte', 'timeout_sf'] as const

interface DispatchPanelProps {
  demande: Demande | null
  onClose: () => void
  sfAll: SfDisponible[]
  teleconseils?: TeleconseilHistorique[]
}

export function DispatchPanel({
  demande,
  onClose,
  sfAll,
  teleconseils = [],
}: DispatchPanelProps) {
  const [selectedSf, setSelectedSf] = useState<SfDisponible | null>(null)
  const [reassignMode, setReassignMode] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [messageCopied, setMessageCopied] = useState(false)
  const [relanceCopied, setRelanceCopied] = useState(false)
  const [annulationOpen, setAnnulationOpen] = useState(false)
  const [motifChoisi, setMotifChoisi] = useState<MotifAnnulation | ''>('')
  const [motifAutre, setMotifAutre] = useState('')
  const { mutate: dispatcher, isPending } = useDispatcherSf()
  const { mutate: arreterDispatch } = useArreterDispatch()
  const { mutate: updateStatut, isPending: isAnnulPending } = useUpdateStatutDemande()

  const isOpen = demande !== null
  const isEnCours = demande !== null && (STATUTS_EN_COURS as readonly string[]).includes(demande.statut)

  useEffect(() => {
    setSelectedSf(null)
    setReassignMode(false)
    setConfirmOpen(false)
    setMessageCopied(false)
    setRelanceCopied(false)
    setAnnulationOpen(false)
    setMotifChoisi('')
    setMotifAutre('')
  }, [demande?.id])

  const sfDejaContacteesIds = new Set(teleconseils.map((t) => t.sf_id))
  const teleconseilActif = teleconseils.find(
    (t) => t.statut === 'en_attente_sf' || t.statut === 'accepte',
  )
  const teleconseilActifId = teleconseilActif?.id
  const teleconseilActifStatut = teleconseilActif?.statut as 'en_attente_sf' | 'accepte' | undefined

  const now = Date.now()
  const waitMinutes = demande
    ? Math.max(0, differenceInMinutes(now, parseISO(demande.heure_saisie_systeme)))
    : 0

  function handleSelectSf(sf: SfDisponible) {
    setSelectedSf(sf)
    setMessageCopied(false)
  }

  function handleConfirmDispatch() {
    if (!demande || !selectedSf) return
    const doDispatch = () => {
      const ordreDispatch = teleconseils.length + 1
      dispatcher(
        {
          demandeId: demande.id,
          sfId: selectedSf.id,
          sfPrenom: selectedSf.prenom,
          sfNom: selectedSf.nom,
          messagePat: demande.message_patiente,
          ordreDispatch,
        },
        {
          onSuccess: () => { setConfirmOpen(false); setSelectedSf(null); setReassignMode(false); onClose() },
          onError: () => { setConfirmOpen(false) },
        },
      )
    }
    if (isEnCours && teleconseilActifId) {
      arreterDispatch(
        { demandeId: demande.id, teleconseilId: teleconseilActifId, teleconseilStatut: teleconseilActifStatut },
        { onSuccess: doDispatch, onError: doDispatch },
      )
    } else {
      doDispatch()
    }
  }

  function handleCopierMessage() {
    if (!demande || !selectedSf) return
    const message = genererMessageContact(demande)
    navigator.clipboard.writeText(message).then(() => {
      setMessageCopied(true)
      toast.success('Message copié — à envoyer via WhatsApp')
      setTimeout(() => setMessageCopied(false), 3000)
    }).catch(() => {
      toast.error('Impossible de copier le message')
    })
  }

  function handleCopierRelance() {
    if (!demande?.sf_assignee) return
    const msg = `Coucou Sage ${demande.sf_assignee.prenom}, est-ce que tu as bien eu la patiente ?`
    navigator.clipboard.writeText(msg).then(() => {
      setRelanceCopied(true)
      toast.success('Message de relance copié')
      setTimeout(() => setRelanceCopied(false), 3000)
    }).catch(() => {
      toast.error('Impossible de copier le message')
    })
  }

  function handleClose() {
    setSelectedSf(null)
    setReassignMode(false)
    setConfirmOpen(false)
    setAnnulationOpen(false)
    setMotifChoisi('')
    setMotifAutre('')
    onClose()
  }

  function handleConfirmAnnulation() {
    if (!demande || !motifChoisi) return
    const motif = motifChoisi as MotifAnnulation
    const doAnnuler = () => {
      updateStatut(
        {
          demandeId: demande.id,
          statut: 'annule',
          notes: null,
          motifAnnulation: motif,
          motifAnnulationAutre: motif === 'autre' ? motifAutre.trim() : null,
          justificatifDepassement: null,
          justificatifDepassementAutre: null,
        },
        {
          onSuccess: () => { setAnnulationOpen(false); onClose() },
          onError: () => { setAnnulationOpen(false) },
        },
      )
    }
    if (isEnCours && teleconseilActifId) {
      arreterDispatch(
        { demandeId: demande.id, teleconseilId: teleconseilActifId, teleconseilStatut: teleconseilActifStatut },
        { onSuccess: doAnnuler, onError: doAnnuler },
      )
    } else {
      doAnnuler()
    }
  }

  const canConfirmAnnulation = motifChoisi !== '' && (motifChoisi !== 'autre' || motifAutre.trim() !== '')

  // ─── Title logic ──────────────────────────────────────────────────────────

  let panelTitle = 'Contacter une sage-femme'
  if (isEnCours && !reassignMode && !selectedSf) panelTitle = 'Consultation en cours'
  else if (selectedSf) panelTitle = `${selectedSf.prenom} ${selectedSf.nom}`
  else if (reassignMode) panelTitle = 'Réassigner à une sage-femme'

  // ─── SF list (shared between a_faire dispatch and reassign) ───────────────

  function renderSfList(confirmLabel: string) {
    const sfDisponibles = sfAll.filter((sf) => !sf.indisponible && sf.creneaux_today.length > 0)
    if (sfDisponibles.length === 0) {
      return (
        <p className="font-body text-scale-sm text-text-secondary">
          Aucune sage-femme disponible.
        </p>
      )
    }
    return (
      <ul className="space-y-2" role="list">
        {sfDisponibles.map((sf) => {
          const dejaContactee = sfDejaContacteesIds.has(sf.id)
          const saturee = sf.nb_en_cours >= 4
          return (
            <li
              key={sf.id}
              className="rounded-lg border border-border bg-surface-base hover:border-brand-primary p-3 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 font-body font-semibold text-scale-sm text-text-primary">
                    {sf.prenom} {sf.nom}
                    {saturee && (
                      <span title={`${sf.nb_en_cours} consultations en cours — disponible mais sans créneau immédiat`}>
                        ⏳
                      </span>
                    )}
                  </div>
                  <div className={`font-body text-scale-xs mt-0.5 ${
                    dejaContactee ? 'text-text-hint' : 'text-brand-primary'
                  }`}>
                    {dejaContactee
                      ? `Déjà contactée · ${formatCreneaux(sf.creneaux_today)}`
                      : `Disponible : ${formatCreneaux(sf.creneaux_today)}${saturee ? ` · ${sf.nb_en_cours} en cours` : ''}`
                    }
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleSelectSf(sf)}
                  className="shrink-0 px-3 py-1.5 rounded-lg bg-brand-primary text-white font-body font-medium text-scale-xs hover:opacity-90 active:opacity-80 transition-opacity"
                >
                  {confirmLabel}
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <>
      {/* Overlay mobile */}
      {isOpen && (
        <div
          className="fixed inset-0 z-30 lg:hidden"
          style={{ backgroundColor: 'rgba(26,10,46,0.5)' }}
          onClick={handleClose}
          aria-hidden="true"
          data-testid="dispatch-panel-overlay"
        />
      )}

      {/* Panel */}
      <div
        className={`fixed inset-y-0 right-0 z-40 w-full max-w-[420px] bg-surface-base shadow-[-8px_0_24px_rgba(100,42,133,0.12)] flex flex-col transform transition-transform duration-150 ease-out ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
        role="complementary"
        aria-label="Panel de dispatch"
        data-testid="dispatch-panel"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
          <div>
            <h2 className="font-display font-bold text-scale-md text-text-primary">
              {panelTitle}
            </h2>
            {demande && (
              <p className="font-body text-scale-xs text-text-hint flex items-center gap-1.5">
                {demande.identifiant_unique}
                <BadgeChatbot demande={demande} />
              </p>
            )}
          </div>
          <button
            onClick={handleClose}
            className="p-2 rounded-full text-text-secondary hover:text-brand-primary hover:bg-surface-lavender transition-colors"
            aria-label="Fermer le panel"
          >
            <IconClose />
          </button>
        </div>

        {demande && (
          <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-5">

            {/* Infos patiente */}
            <section aria-label="Informations patiente">
              <div className="bg-surface-soft rounded-lg p-3 border border-border space-y-1.5">
                <div className="font-display font-bold text-scale-xl text-text-primary tracking-wide flex items-center gap-2">
                  {formatTelAffichage(demande.tel)}
                  {numeroTelSuspect(demande.tel) && (
                    <span
                      className="inline-flex px-2 py-0.5 rounded-full bg-error/10 text-error font-body text-scale-xs font-normal tracking-normal"
                      title="Ce numéro ne correspond pas au format attendu pour son pays — redemande-le à la patiente sur WhatsApp avant d'appeler."
                    >
                      ⚠️ numéro incomplet
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 font-body text-scale-xs text-text-hint">
                  <span>{CANAL_LABELS[demande.canal]}</span>
                  <span>Arrivée {formatHeure(demande.heure_arrivee_patiente)}</span>
                  <span>{waitMinutes < 1 ? "À l'instant" : formatDuree(waitMinutes)}</span>
                </div>
                {demande.message_patiente && (
                  <p className="font-body text-scale-sm text-text-secondary pt-1.5 border-t border-border italic">
                    "{demande.message_patiente}"
                  </p>
                )}
                <MediasPatiente demandeId={demande.id} />
              </div>
            </section>

            {/* ─── Mode EN COURS ────────────────────────────────────────────── */}
            {isEnCours && (
              <>
                {/* Vue par défaut — relance + réassigner */}
                {!reassignMode && !selectedSf && (
                  <section aria-label="Actions en cours">
                    {/* SF actuellement assignée */}
                    {demande.sf_assignee && (
                      <div className="bg-surface-soft rounded-lg p-3 border border-border mb-3">
                        <p className="font-body text-scale-xs text-text-hint mb-1">Sage-femme assignée</p>
                        <p className="font-body font-semibold text-scale-sm text-text-primary">
                          {demande.sf_assignee.prenom} {demande.sf_assignee.nom}
                        </p>
                        <p className="font-body text-scale-xs text-text-hint mt-0.5">
                          Depuis {formatHeure(demande.heure_saisie_systeme)}
                        </p>
                      </div>
                    )}

                    <div className="flex flex-col gap-2">
                      {/* Copier relance */}
                      <button
                        type="button"
                        onClick={handleCopierRelance}
                        className={`w-full py-2.5 rounded-lg border font-body font-medium text-scale-sm transition-colors ${
                          relanceCopied
                            ? 'border-green-500 text-green-700 bg-green-50'
                            : 'border-brand-primary text-brand-primary hover:bg-surface-lavender'
                        }`}
                      >
                        {relanceCopied ? '✓ Message de relance copié !' : 'Copier un message de relance'}
                      </button>

                      {/* Réassigner */}
                      <Button
                        variant="secondary"
                        fullWidth
                        onClick={() => setReassignMode(true)}
                      >
                        Réassigner la consultation
                      </Button>
                    </div>

                    {relanceCopied && demande.sf_assignee && (
                      <div className="mt-2 bg-surface-soft rounded-lg p-2.5 border border-border">
                        <p className="font-body text-scale-xs text-text-hint italic">
                          "Coucou Sage {demande.sf_assignee.prenom}, est-ce que tu as bien eu la patiente ?"
                        </p>
                      </div>
                    )}

                    <div className="pt-2 border-t border-border mt-4">
                      <button
                        type="button"
                        onClick={() => setAnnulationOpen(true)}
                        className="w-full py-2 font-body text-scale-sm text-red-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                      >
                        Annuler cette consultation
                      </button>
                    </div>
                  </section>
                )}

                {/* Historique dispatches si visible en mode relance */}
                {!reassignMode && !selectedSf && teleconseils.length > 0 && (
                  <DispatchHistorique teleconseils={teleconseils} />
                )}

                {/* Vue réassigner — step 1 : SF list */}
                {reassignMode && !selectedSf && (
                  <section aria-label="Réassigner à une sage-femme">
                    <button
                      type="button"
                      onClick={() => setReassignMode(false)}
                      className="flex items-center gap-1.5 font-body text-scale-xs text-text-hint hover:text-brand-primary transition-colors mb-3"
                    >
                      <IconArrowLeft />
                      Retour
                    </button>
                    <h3 className="font-display font-bold text-scale-sm text-text-primary mb-3">
                      Choisir une nouvelle sage-femme
                    </h3>
                    {renderSfList('Sélectionner')}
                  </section>
                )}

                {/* Vue réassigner — step 2 : message + dispatcher */}
                {selectedSf && (
                  <section aria-label="Envoyer le message et réassigner">
                    <button
                      type="button"
                      onClick={() => setSelectedSf(null)}
                      className="flex items-center gap-1.5 font-body text-scale-xs text-text-hint hover:text-brand-primary transition-colors mb-3"
                    >
                      <IconArrowLeft />
                      Changer de sage-femme
                    </button>
                    <div className="bg-surface-soft border border-border rounded-lg p-3 mb-3">
                      <p className="font-body text-scale-xs text-text-hint mb-1.5 font-medium uppercase tracking-wide">
                        Message à envoyer via WhatsApp
                      </p>
                      <pre className="font-body text-scale-sm text-text-secondary whitespace-pre-wrap">
                        {genererMessageContact(demande)}
                      </pre>
                    </div>
                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={handleCopierMessage}
                        className={`w-full py-2.5 rounded-lg border font-body font-medium text-scale-sm transition-colors ${
                          messageCopied
                            ? 'border-green-500 text-green-700 bg-green-50'
                            : 'border-brand-primary text-brand-primary hover:bg-surface-lavender'
                        }`}
                      >
                        {messageCopied ? '✓ Message copié !' : 'Copier le message'}
                      </button>
                      <Button variant="primary" fullWidth onClick={() => setConfirmOpen(true)}>
                        Réassigner à {selectedSf.prenom} {selectedSf.nom}
                      </Button>
                    </div>
                  </section>
                )}
              </>
            )}

            {/* ─── Mode À ASSIGNER (a_faire) ────────────────────────────────── */}
            {!isEnCours && (
              <>
                {/* Step 2 — SF sélectionnée */}
                {selectedSf ? (
                  <section aria-label="Envoyer le message et dispatcher">
                    <button
                      type="button"
                      onClick={() => setSelectedSf(null)}
                      className="flex items-center gap-1.5 font-body text-scale-xs text-text-hint hover:text-brand-primary transition-colors mb-3"
                    >
                      <IconArrowLeft />
                      Changer de sage-femme
                    </button>
                    <div className="bg-surface-soft border border-border rounded-lg p-3 mb-3">
                      <p className="font-body text-scale-xs text-text-hint mb-1.5 font-medium uppercase tracking-wide">
                        Message à envoyer via WhatsApp
                      </p>
                      <pre className="font-body text-scale-sm text-text-secondary whitespace-pre-wrap">
                        {genererMessageContact(demande)}
                      </pre>
                    </div>
                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={handleCopierMessage}
                        className={`w-full py-2.5 rounded-lg border font-body font-medium text-scale-sm transition-colors ${
                          messageCopied
                            ? 'border-green-500 text-green-700 bg-green-50'
                            : 'border-brand-primary text-brand-primary hover:bg-surface-lavender'
                        }`}
                      >
                        {messageCopied ? '✓ Message copié !' : 'Copier le message'}
                      </button>
                      <Button variant="primary" fullWidth onClick={() => setConfirmOpen(true)}>
                        Dispatcher la consultation
                      </Button>
                    </div>
                  </section>
                ) : (
                  <>
                    {teleconseils.length > 0 && (
                      <DispatchHistorique teleconseils={teleconseils} />
                    )}
                    <section aria-label="Choisir une sage-femme">
                      <h3 className="font-display font-bold text-scale-sm text-text-primary mb-3">
                        Choisir une sage-femme
                      </h3>
                      {renderSfList('Sélectionner')}
                    </section>
                    <div className="pt-2 border-t border-border mt-4">
                      <button
                        type="button"
                        onClick={() => setAnnulationOpen(true)}
                        className="w-full py-2 font-body text-scale-sm text-red-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                      >
                        Annuler cette demande
                      </button>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Modal confirmation dispatch / réassignation */}
      <Modal
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={isEnCours ? 'Réassigner la consultation' : 'Dispatcher la consultation'}
        confirmLabel="Confirmer"
        cancelLabel="Annuler"
        onConfirm={handleConfirmDispatch}
        loading={isPending}
      >
        {selectedSf && (
          <>
            {isEnCours ? 'Réassigner' : 'Attribuer'} ce téléconseil à{' '}
            <strong>{selectedSf.prenom} {selectedSf.nom}</strong> ?
          </>
        )}
      </Modal>

      {/* Modal annulation */}
      <Modal
        isOpen={annulationOpen}
        onClose={() => setAnnulationOpen(false)}
        title={isEnCours ? 'Annuler cette consultation' : 'Annuler cette demande'}
        confirmLabel={isAnnulPending ? 'En cours…' : 'Confirmer l\'annulation'}
        cancelLabel="Retour"
        onConfirm={handleConfirmAnnulation}
        loading={isAnnulPending}
        variant="danger"
      >
        <div className="flex flex-col gap-3">
          <p className="font-body text-scale-sm text-text-secondary">
            Sélectionnez obligatoirement un motif d'annulation.
          </p>
          <div className="flex flex-col gap-2">
            {MOTIFS_ANNULATION_ORDRE.map((motif) => (
              <label
                key={motif}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg border cursor-pointer transition-colors ${
                  motifChoisi === motif
                    ? 'border-red-400 bg-red-50'
                    : 'border-border bg-surface-base hover:border-red-200 hover:bg-red-50/40'
                }`}
              >
                <input
                  type="radio"
                  name="motif-annulation"
                  value={motif}
                  checked={motifChoisi === motif}
                  onChange={() => { setMotifChoisi(motif); setMotifAutre('') }}
                  className="accent-red-500"
                />
                <span className="font-body text-scale-sm text-text-primary">
                  {MOTIF_ANNULATION_LABELS[motif]}
                </span>
              </label>
            ))}
          </div>
          {motifChoisi === 'autre' && (
            <textarea
              className="w-full px-3 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-red-400 resize-none"
              rows={2}
              value={motifAutre}
              onChange={e => setMotifAutre(e.target.value)}
              placeholder="Préciser le motif…"
              autoFocus
            />
          )}
        </div>
      </Modal>
    </>
  )
}
