import { useState, useEffect } from 'react'
import { format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { Button, Modal, toast } from '@/components/ui'
import { useAttribuerSuivi } from '../hooks/useAttribuerSuivi'
import { useAnnulerSuivi } from '../hooks/useAnnulerSuivi'
import { useReserverSuivi } from '../hooks/useReserverSuivi'
import type { Suivi, SfDisponible, MotifAnnulation } from '../types'
import { MOTIF_ANNULATION_LABELS } from '../types'
import { numeroTelSuspect, formatTelAffichage } from '@/lib/phone'

const MOTIFS_ANNULATION_ORDRE: MotifAnnulation[] = [
  'patiente_injoignable',
  'erreur_saisie',
  'doublon',
  'patiente_a_resolu',
  'hors_perimetre',
  'aucune_sf_disponible',
  'autre',
]

// ── Icons ─────────────────────────────────────────────────────────────────────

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

function IconStar() {
  return (
    <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
    </svg>
  )
}

// ── Helpers ───────────────────────────────────────────────────────────────────

export function masquerTel(tel: string): string {
  if (!tel || tel.length < 6) return '••••••'
  return tel.slice(0, -4).replace(/\d/g, '•') + tel.slice(-2)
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

// ── Types ─────────────────────────────────────────────────────────────────────

interface AttribuerSuiviPanelProps {
  suivi: Suivi | null
  onClose: () => void
  sfAll: SfDisponible[]
}

// ── Panel ─────────────────────────────────────────────────────────────────────

export function AttribuerSuiviPanel({ suivi, onClose, sfAll }: AttribuerSuiviPanelProps) {
  const [selectedSf, setSelectedSf] = useState<SfDisponible | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [messageCopied, setMessageCopied] = useState(false)
  const [annulationOpen, setAnnulationOpen] = useState(false)
  const [motifChoisi, setMotifChoisi] = useState<MotifAnnulation | ''>('')
  const [motifAutre, setMotifAutre] = useState('')
  const [voirAutres, setVoirAutres] = useState(false)
  const { mutate: attribuer, isPending } = useAttribuerSuivi()
  const { mutate: reserver, isPending: isReservePending } = useReserverSuivi()
  const { mutate: annuler, isPending: isAnnulPending } = useAnnulerSuivi()

  const isOpen = suivi !== null

  useEffect(() => {
    setSelectedSf(null)
    setConfirmOpen(false)
    setMessageCopied(false)
    setAnnulationOpen(false)
    setMotifChoisi('')
    setMotifAutre('')
    setVoirAutres(false)
  }, [suivi?.id])

  function handleConfirmAnnulation() {
    if (!suivi || !motifChoisi) return
    annuler(
      { suiviId: suivi.id, motifAnnulation: motifChoisi, motifAnnulationAutre: motifChoisi === 'autre' ? motifAutre.trim() : null },
      { onSuccess: () => { setAnnulationOpen(false); onClose() }, onError: () => setAnnulationOpen(false) },
    )
  }

  const canConfirmAnnulation = motifChoisi !== '' && (motifChoisi !== 'autre' || motifAutre.trim() !== '')

  // ── SF initiale lookup ──
  const sfInitialeEntry = suivi
    ? (sfAll.find((sf) => sf.id === suivi.sf_initiale.id) ?? null)
    : null
  const sfInitialeDisponible =
    sfInitialeEntry !== null &&
    !sfInitialeEntry.indisponible &&
    sfInitialeEntry.creneaux_today.length > 0

  // Le suivi revient d'abord à la sage-femme initiale (Sophietall, 2026-10-19) : aujourd'hui si
  // elle est dispo, sinon réservé sur sa prochaine dispo. Les autres sages-femmes ne sont
  // proposées d'emblée que si elle n'a aucune dispo à venir.
  const prochaineDispoInitiale = sfInitialeEntry && !sfInitialeEntry.indisponible
    ? (sfInitialeEntry.prochaines_dispos ?? [])[0] ?? null
    : null
  const initialePossible = sfInitialeDisponible || prochaineDispoInitiale !== null
  const reserveePourInitiale = !!suivi?.rappel_prevu_le && suivi.sf_prevue?.id === suivi.sf_initiale.id
  const afficherAutres = !initialePossible || voirAutres

  function handleReserver() {
    if (!suivi || !prochaineDispoInitiale) return
    reserver(
      { suiviId: suivi.id, sf: suivi.sf_initiale, date: prochaineDispoInitiale.date },
      { onSuccess: () => onClose() },
    )
  }

  // ── Autres SFs disponibles (hors SF initiale) ──
  const autresSfDisponibles = sfAll.filter(
    (sf) =>
      sf.id !== suivi?.sf_initiale.id &&
      !sf.indisponible &&
      sf.creneaux_today.length > 0,
  )

  const dateFormatee = suivi?.date_suivi_suggeree
    ? format(parseISO(suivi.date_suivi_suggeree), 'dd MMMM yyyy', { locale: fr })
    : 'à une date à définir'

  // Côté patiente : « la sage NOM », jamais le prénom, et jamais une date déjà passée — le
  // rappel part dès l'attribution (Sophietall, 2026-10-19).
  const dateRappel = suivi?.date_suivi_suggeree && suivi.date_suivi_suggeree > format(new Date(), 'yyyy-MM-dd')
    ? `le ${format(parseISO(suivi.date_suivi_suggeree), 'd MMMM', { locale: fr })}`
    : 'aujourd\'hui'
  const messagePatiente = selectedSf
    ? `Coucou 💜 C'est Amanii. Pour ton suivi, la sage ${selectedSf.nom} va te rappeler ${dateRappel} sur ce numéro. Garde ton téléphone près de toi 🙏`
    : null

  function handleClose() {
    setSelectedSf(null)
    setConfirmOpen(false)
    onClose()
  }

  function handleCopierMessage() {
    if (!messagePatiente) return
    navigator.clipboard
      .writeText(messagePatiente)
      .then(() => {
        setMessageCopied(true)
        toast.success('Message copié !')
        setTimeout(() => setMessageCopied(false), 3000)
      })
      .catch(() => toast.error('Impossible de copier le message.'))
  }

  function handleConfirm() {
    if (!suivi || !selectedSf) return
    attribuer(
      { suiviId: suivi.id, tel: suivi.tel, ancienTeleconseilId: suivi.teleconseil_id ?? null, sfId: selectedSf.id, sfPrenom: selectedSf.prenom, sfNom: selectedSf.nom },
      {
        onSuccess: () => { setConfirmOpen(false); handleClose() },
        onError:   () => { setConfirmOpen(false) },
      },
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
        />
      )}

      {/* Panel */}
      <div
        className={`fixed inset-y-0 right-0 z-40 w-full max-w-[420px] bg-surface-base shadow-[-8px_0_24px_rgba(100,42,133,0.12)] flex flex-col transform transition-transform duration-150 ease-out ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
        role="complementary"
        aria-label="Attribuer un suivi"
        data-testid="attribuer-suivi-panel"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
          <div>
            <h2 className="font-display font-bold text-scale-md text-text-primary">
              {selectedSf ? `${selectedSf.prenom} ${selectedSf.nom}` : suivi?.statut === 'attribue' ? 'Réattribuer le suivi' : 'Attribuer un suivi'}
            </h2>
            {suivi && (
              <p className="font-body text-scale-xs text-text-hint">
                {suivi.identifiant_consultation}
              </p>
            )}
          </div>
          <button
            onClick={handleClose}
            className="p-2 rounded-full text-text-secondary hover:text-brand-primary hover:bg-surface-lavender transition-colors"
            aria-label="Fermer"
          >
            <IconClose />
          </button>
        </div>

        {suivi && (
          <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-5">

            {/* Infos patiente */}
            <section>
              <div className="bg-surface-soft rounded-lg p-3 border border-border space-y-1.5">
                <div className="font-display font-bold text-scale-xl text-text-primary tracking-wide flex items-center gap-2">
                  {formatTelAffichage(suivi.tel)}
                  {numeroTelSuspect(suivi.tel) && (
                    <span
                      className="inline-flex px-2 py-0.5 rounded-full bg-error/10 text-error font-body text-scale-xs font-normal tracking-normal"
                      title="Ce numéro ne correspond pas au format attendu pour son pays — à reconfirmer avec la patiente avant d'appeler."
                    >
                      ⚠️ numéro incomplet
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-body text-scale-xs text-text-hint">
                  {suivi.service && <span>{suivi.service}</span>}
                  <span>Suivi prévu le {dateFormatee}</span>
                </div>
                {suivi.statut === 'attribue' && suivi.sf_assignee && (
                  <p className="font-body text-scale-sm text-brand-primary">
                    Déjà attribué à {suivi.sf_assignee.prenom} {suivi.sf_assignee.nom}, rappel pas encore fait. Le réattribuer annule le rappel en attente chez elle.
                  </p>
                )}
                {suivi.notes_sf && (
                  <p className="font-body text-scale-sm text-text-secondary pt-1.5 border-t border-border italic">
                    "{suivi.notes_sf}"
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setAnnulationOpen(true)}
                className="mt-2 font-body text-scale-xs text-error hover:underline"
              >
                Annuler ce suivi
              </button>
            </section>

            {/* ─── Étape 1 : choix de la SF ─── */}
            {!selectedSf && (
              <>
                {/* Section SF initiale */}
                <section>
                  <h3 className="font-display font-bold text-scale-sm text-text-primary mb-2 flex items-center gap-1.5">
                    <span className="text-amber-500"><IconStar /></span>
                    Sage-femme initiale
                  </h3>
                  <div
                    className={`rounded-lg border p-3 ${
                      sfInitialeDisponible
                        ? 'border-brand-primary/30 bg-surface-lavender/30'
                        : 'border-border bg-surface-soft opacity-70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="font-body font-semibold text-scale-sm text-text-primary">
                          {suivi.sf_initiale.prenom} {suivi.sf_initiale.nom}
                        </div>
                        <div className={`font-body text-scale-xs mt-0.5 ${sfInitialeDisponible ? 'text-green-600' : prochaineDispoInitiale ? 'text-brand-primary' : 'text-text-hint'}`}>
                          {sfInitialeDisponible
                            ? `Disponible aujourd'hui · ${formatCreneaux(sfInitialeEntry!.creneaux_today)}`
                            : prochaineDispoInitiale
                              ? `Pas dispo aujourd'hui · prochaine dispo le ${format(parseISO(prochaineDispoInitiale.date), 'EEEE d MMMM', { locale: fr })} (${formatCreneaux(prochaineDispoInitiale.creneaux)})`
                              : sfInitialeEntry
                                ? 'Aucune disponibilité à venir'
                                : 'Disponibilité non renseignée'}
                        </div>
                        {reserveePourInitiale && suivi.rappel_prevu_le && (
                          <div className="font-body text-scale-xs mt-0.5 font-bold text-brand-primary">
                            ✓ Déjà réservé pour le {format(parseISO(suivi.rappel_prevu_le), 'd MMMM', { locale: fr })}
                          </div>
                        )}
                      </div>
                      {sfInitialeDisponible && sfInitialeEntry && (
                        <button
                          type="button"
                          onClick={() => setSelectedSf(sfInitialeEntry)}
                          className="shrink-0 px-3 py-1.5 rounded-lg bg-brand-primary text-white font-body font-medium text-scale-xs hover:opacity-90 active:opacity-80 transition-opacity"
                        >
                          Sélectionner
                        </button>
                      )}
                      {!sfInitialeDisponible && prochaineDispoInitiale && !reserveePourInitiale && (
                        <button
                          type="button"
                          disabled={isReservePending}
                          onClick={handleReserver}
                          className="shrink-0 px-3 py-1.5 rounded-lg bg-brand-primary text-white font-body font-medium text-scale-xs hover:opacity-90 active:opacity-80 transition-opacity disabled:opacity-50"
                        >
                          Réserver ce jour-là
                        </button>
                      )}
                    </div>
                  </div>
                  {initialePossible && !voirAutres && (
                    <button
                      type="button"
                      onClick={() => setVoirAutres(true)}
                      className="mt-2 font-body text-scale-xs text-text-hint hover:text-brand-primary hover:underline"
                    >
                      Elle ne peut pas ? Voir les autres sages-femmes
                    </button>
                  )}
                </section>

                {/* Section autres SF disponibles — seulement si la SF initiale ne peut pas */}
                {afficherAutres && <section>
                  <h3 className="font-display font-bold text-scale-sm text-text-primary mb-2">
                    Autres sages-femmes disponibles
                  </h3>

                  {autresSfDisponibles.length === 0 ? (
                    <p className="font-body text-scale-sm text-text-secondary">
                      Aucune autre sage-femme disponible aujourd'hui.
                    </p>
                  ) : (
                    <ul className="space-y-2" role="list">
                      {autresSfDisponibles.map((sf) => (
                        <li
                          key={sf.id}
                          className="rounded-lg border border-border bg-surface-base hover:border-brand-primary p-3 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex-1 min-w-0">
                              <div className="font-body font-semibold text-scale-sm text-text-primary">
                                {sf.prenom} {sf.nom}
                              </div>
                              <div className="font-body text-scale-xs text-brand-primary mt-0.5">
                                Disponible · {formatCreneaux(sf.creneaux_today)}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSelectedSf(sf)}
                              className="shrink-0 px-3 py-1.5 rounded-lg border border-brand-primary text-brand-primary font-body font-medium text-scale-xs hover:bg-surface-lavender active:opacity-80 transition-colors"
                            >
                              Sélectionner
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>}
              </>
            )}

            {/* ─── Étape 2 : message + confirmation ─── */}
            {selectedSf && (
              <section>
                <button
                  type="button"
                  onClick={() => setSelectedSf(null)}
                  className="flex items-center gap-1.5 font-body text-scale-xs text-text-hint hover:text-brand-primary transition-colors mb-3"
                >
                  <IconArrowLeft />
                  Changer de sage-femme
                </button>

                {messagePatiente && (
                  <div className="bg-surface-soft border border-border rounded-lg p-3 mb-3">
                    <p className="font-body text-scale-xs text-text-hint mb-1.5 font-medium uppercase tracking-wide">
                      Message WhatsApp à envoyer à la patiente
                    </p>
                    <p className="font-body text-scale-sm text-text-secondary">
                      {messagePatiente}
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleCopierMessage}
                  className={`w-full py-2.5 rounded-lg border font-body font-medium text-scale-sm transition-colors mb-2 ${
                    messageCopied
                      ? 'border-green-500 text-green-700 bg-green-50'
                      : 'border-brand-primary text-brand-primary hover:bg-surface-lavender'
                  }`}
                >
                  {messageCopied ? '✓ Message copié !' : 'Copier le message patiente'}
                </button>

                <Button variant="primary" fullWidth onClick={() => setConfirmOpen(true)}>
                  Attribuer à {selectedSf.prenom} {selectedSf.nom}
                </Button>
              </section>
            )}
          </div>
        )}
      </div>

      {/* Modal de confirmation */}
      <Modal
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Confirmer l'attribution"
        confirmLabel={isPending ? 'En cours…' : 'Confirmer'}
        cancelLabel="Annuler"
        onConfirm={handleConfirm}
        loading={isPending}
      >
        {selectedSf && (
          <>Attribuer ce suivi à <strong>{selectedSf.prenom} {selectedSf.nom}</strong> ?</>
        )}
      </Modal>

      {/* Modal annulation */}
      <Modal
        isOpen={annulationOpen}
        onClose={() => setAnnulationOpen(false)}
        title="Annuler ce suivi"
        confirmLabel={isAnnulPending ? 'En cours…' : "Confirmer l'annulation"}
        cancelLabel="Retour"
        onConfirm={handleConfirmAnnulation}
        loading={isAnnulPending}
        confirmDisabled={!canConfirmAnnulation}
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
                  name="motif-annulation-suivi"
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
