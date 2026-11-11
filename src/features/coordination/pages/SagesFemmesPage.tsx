import { useState, useMemo, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { format, parseISO, startOfWeek, eachDayOfInterval, endOfWeek } from 'date-fns'
import { fr } from 'date-fns/locale'
import { Button, EmptyState, Skeleton, Modal, toast } from '@/components/ui'
import {
  useSagesFemmes,
  useCreateSf,
  useUpdateSf,
  useDeactivateSf,
  useReactivateSf,
  useDeleteSf,
  useNouveauCodeSf,
  useSfFormations,
  useSfGains,
  useSfDispoSemaine,
} from '../hooks/useSagesFemmes'
import {
  getStatutSF,
  STATUT_SF_LABELS,
} from '../types'
import type { SageFemme, StatutSF } from '../types'
import { lienWhatsapp } from '../lib/suivisEcheance'

const STATUT_ORDER: Record<StatutSF, number> = { actif: 0, indisponible: 1, inactif: 2 }

// ─── Helpers ─────────────────────────────────────────────────────────────────

function IconEye() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
    </svg>
  )
}

function IconEyeOff() {
  return (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
    </svg>
  )
}

function IconClose() {
  return (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
    </svg>
  )
}

// ─── StatutBadgeSF ────────────────────────────────────────────────────────────

function StatutBadgeSF({ statut }: { statut: StatutSF }) {
  const styles: Record<StatutSF, string> = {
    actif: 'bg-green-100 text-green-700',
    inactif: 'bg-surface-soft text-text-hint',
    indisponible: 'bg-amber-100 text-amber-700',
  }
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full font-body font-medium text-scale-sm ${styles[statut]}`}>
      {STATUT_SF_LABELS[statut]}
    </span>
  )
}

// ─── SfCard ───────────────────────────────────────────────────────────────────

function SfCard({ sf, onClick }: { sf: SageFemme; onClick: () => void }) {
  const statut = getStatutSF(sf)
  return (
    <button
      onClick={onClick}
      className="w-full text-left bg-surface-base border border-border rounded-lg p-4
                 shadow-[0_1px_4px_rgba(100,42,133,0.08)] hover:bg-surface-soft
                 transition-colors focus:outline-none focus:ring-2 focus:ring-brand-primary"
      style={{ minHeight: 44 }}
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="font-display font-bold text-scale-md text-text-primary">
            {sf.prenom} {sf.nom}
          </p>
          {sf.diplome && (
            <p className="font-body text-scale-sm text-text-hint mt-0.5">{sf.diplome}</p>
          )}
          {sf.langues && (
            <p className="font-body text-scale-xs text-text-hint mt-0.5">🗣 {sf.langues}</p>
          )}
        </div>
        <StatutBadgeSF statut={statut} />
      </div>
    </button>
  )
}

// ─── CreateSfModal ────────────────────────────────────────────────────────────

interface CreateSfModalProps {
  open: boolean
  onClose: () => void
}

function CreateSfModal({ open, onClose }: CreateSfModalProps) {
  const [nom, setNom] = useState('')
  const [prenom, setPrenom] = useState('')
  const [telephone, setTelephone] = useState('')
  const [diplome, setDiplome] = useState('')
  const [credentials, setCredentials] = useState<{ telephone: string; pin: string } | null>(null)
  const [showPin, setShowPin] = useState(false)
  const createSf = useCreateSf()

  function handleClose() {
    setNom('')
    setPrenom('')
    setTelephone('')
    setDiplome('')
    setCredentials(null)
    setShowPin(false)
    onClose()
  }

  function handleGenerate() {
    createSf.mutate(
      { nom, prenom, telephone, diplome: diplome || undefined },
      {
        onSuccess: (data) => {
          setCredentials({ telephone: data.telephone, pin: data.pin })
          toast.success('Profil créé. Transmettez le code PIN à la sage-femme.')
        },
      },
    )
  }

  function handleCopy() {
    if (!credentials) return
    navigator.clipboard.writeText(`Tél : ${credentials.telephone}\nCode PIN : ${credentials.pin}`)
      .then(() => toast.success('Identifiants copiés !'))
      .catch(() => toast.error('Impossible de copier les identifiants.'))
  }

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
      style={{ backgroundColor: 'rgba(26,10,46,0.5)' }}
      onClick={credentials ? undefined : handleClose}
    >
      <div
        className="bg-surface-base rounded-xl p-6 w-full max-w-sm mx-4 mb-4 sm:mb-0 shadow-[0_8px_24px_rgba(100,42,133,0.16)]"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-display font-bold text-scale-md text-text-primary mb-4">
          Créer un profil SF
        </h2>

        {!credentials ? (
          <>
            <div className="flex flex-col gap-3 mb-5">
              <input
                type="text"
                placeholder="Nom *"
                value={nom}
                onChange={(e) => setNom(e.target.value)}
                className="px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
                aria-label="Nom"
              />
              <input
                type="text"
                placeholder="Prénom *"
                value={prenom}
                onChange={(e) => setPrenom(e.target.value)}
                className="px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
                aria-label="Prénom"
              />
              <input
                type="tel"
                inputMode="tel"
                placeholder="Numéro de téléphone *"
                value={telephone}
                onChange={(e) => setTelephone(e.target.value.replace(/[^0-9+\s()-]/g, ''))}
                className="px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
                aria-label="Numéro de téléphone"
              />
              <input
                type="text"
                placeholder="Diplôme (optionnel)"
                value={diplome}
                onChange={(e) => setDiplome(e.target.value)}
                className="px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
                aria-label="Diplôme"
              />
            </div>
            <div className="flex gap-3 flex-col sm:flex-row-reverse">
              <Button
                variant="primary"
                fullWidth
                disabled={!nom.trim() || !prenom.trim() || telephone.replace(/\D/g, '').length < 8 || createSf.isPending}
                loading={createSf.isPending}
                onClick={handleGenerate}
              >
                Créer le profil
              </Button>
              <Button variant="secondary" fullWidth onClick={handleClose}>
                Annuler
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="font-body text-scale-sm text-text-secondary mb-3">
              Transmettez ce code PIN à la sage-femme. Elle l'utilisera avec son numéro de téléphone pour se connecter.
            </p>
            <div className="flex flex-col gap-2 mb-5">
              <div className="bg-surface-soft border border-border rounded-lg p-3 font-body text-scale-sm font-bold text-text-primary">
                {credentials.telephone}
              </div>
              <div className="bg-surface-soft border border-border rounded-lg p-3 font-body text-scale-sm font-bold text-text-primary flex items-center justify-between gap-2">
                <span className={showPin ? 'tracking-widest text-scale-md' : 'blur-sm select-none tracking-widest text-scale-md'}>
                  {credentials.pin}
                </span>
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  className="p-1 text-text-secondary hover:text-text-primary transition-colors shrink-0"
                  aria-label={showPin ? 'Masquer le code PIN' : 'Afficher le code PIN'}
                >
                  {showPin ? <IconEyeOff /> : <IconEye />}
                </button>
              </div>
            </div>
            <div className="flex gap-3 flex-col sm:flex-row-reverse">
              <Button variant="primary" fullWidth onClick={handleClose}>
                Fermer
              </Button>
              <Button variant="secondary" fullWidth onClick={handleCopy}>
                Copier les identifiants
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ─── NouveauCodeModal ─────────────────────────────────────────────────────────
// Sophietall, 2026-11-02 : débloquer soi-même une SF qui a oublié son code.

function NouveauCodeModal({ sf, onClose }: { sf: SageFemme | null; onClose: () => void }) {
  const nouveauCode = useNouveauCodeSf()
  const [code, setCode] = useState<string | null>(null)

  function fermer() {
    setCode(null)
    nouveauCode.reset()
    onClose()
  }

  if (!sf) return null

  const message = code
    ? `Bonjour Madame ${sf.nom} 💜\n\nVoici votre nouveau code pour l'appli Amanii : ${code}\n\nConnectez-vous avec votre numéro de téléphone habituel et ce code, puis choisissez votre propre code dans Profil → « Changer mon code ».`
    : ''

  function copier() {
    navigator.clipboard.writeText(message)
      .then(() => toast.success('Message copié !'))
      .catch(() => toast.error('Impossible de copier le message.'))
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center"
      style={{ backgroundColor: 'rgba(26,10,46,0.5)' }}
      onClick={code ? undefined : fermer}
    >
      <div
        className="bg-surface-base rounded-xl p-6 w-full max-w-sm mx-4 mb-4 sm:mb-0 shadow-[0_8px_24px_rgba(100,42,133,0.16)]"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-display font-bold text-scale-md text-text-primary mb-3">
          Nouveau code pour {sf.prenom} {sf.nom}
        </h2>
        {!code ? (
          <>
            <p className="font-body text-scale-sm text-text-secondary mb-5">
              Son ancien code ne marchera plus. Un nouveau code à 4 chiffres va être créé : vous le lui transmettrez, puis elle pourra le changer elle-même dans son Profil.
            </p>
            <div className="flex gap-3 flex-col sm:flex-row-reverse">
              <Button
                variant="primary"
                fullWidth
                loading={nouveauCode.isPending}
                disabled={nouveauCode.isPending}
                onClick={() => nouveauCode.mutate(sf.id, { onSuccess: (c) => setCode(c) })}
              >
                Créer le nouveau code
              </Button>
              <Button variant="secondary" fullWidth onClick={fermer}>Annuler</Button>
            </div>
          </>
        ) : (
          <>
            <p className="font-body text-scale-sm text-text-secondary mb-3">
              Transmettez-lui ce code. Il ne sera plus affiché après fermeture.
            </p>
            <div className="bg-surface-soft border border-border rounded-lg p-4 mb-5 text-center font-display font-bold text-scale-xl tracking-[0.4em] text-text-primary">
              {code}
            </div>
            <div className="flex flex-col gap-2">
              {sf.contact && (
                <a
                  href={lienWhatsapp(sf.contact, message)}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full text-center py-2.5 rounded-lg bg-[#25D366] text-white font-body font-medium text-scale-sm hover:opacity-90"
                >
                  📲 Envoyer par WhatsApp
                </a>
              )}
              <Button variant="secondary" fullWidth onClick={copier}>Copier le message</Button>
              <Button variant="primary" fullWidth onClick={fermer}>Fermer</Button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ─── SfProfilePanel ───────────────────────────────────────────────────────────

type PanelTab = 'info' | 'formations' | 'gains'

const CRENEAUX = ['matin', 'apres_midi', 'soir'] as const
const CRENEAUX_LABELS: Record<string, string> = { matin: 'M', apres_midi: 'AM', soir: 'S' }

interface SfProfilePanelProps {
  sf: SageFemme | null
  onClose: () => void
  onDeactivate: (sf: SageFemme) => void
  onReactivate: (sf: SageFemme) => void
  onDelete: (sf: SageFemme) => void
  onNouveauCode: (sf: SageFemme) => void
}

function SfProfilePanel({ sf, onClose, onDeactivate, onReactivate, onDelete, onNouveauCode }: SfProfilePanelProps) {
  const [activeTab, setActiveTab] = useState<PanelTab>('info')
  const [nom, setNom] = useState('')
  const [prenom, setPrenom] = useState('')
  const [diplome, setDiplome] = useState('')
  const [contact, setContact] = useState('')
  const [langues, setLangues] = useState('')
  const updateSf = useUpdateSf()
  const { data: formations = [], isLoading: formationsLoading } = useSfFormations(sf?.id ?? null)
  const { data: gains = [], isLoading: gainsLoading } = useSfGains(sf?.id ?? null)
  const { data: dispos = [] } = useSfDispoSemaine(sf?.id ?? null)

  useEffect(() => {
    if (sf) {
      setNom(sf.nom)
      setPrenom(sf.prenom)
      setDiplome(sf.diplome ?? '')
      setContact(sf.contact ?? '')
      setLangues(sf.langues ?? '')
      setActiveTab('info')
    }
  }, [sf?.id])

  const hasChanges = sf
    ? nom !== sf.nom || prenom !== sf.prenom || diplome !== (sf.diplome ?? '') || contact !== (sf.contact ?? '') || langues !== (sf.langues ?? '')
    : false

  function handleSave() {
    if (!sf) return
    updateSf.mutate({
      id: sf.id,
      nom,
      prenom,
      diplome: diplome || null,
      contact: contact || null,
      langues: langues || null,
    })
  }

  // Générer les 7 jours de la semaine courante
  const weekStart = format(startOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-MM-dd')
  const weekDays = useMemo(() => {
    const start = startOfWeek(new Date(), { weekStartsOn: 1 })
    const end = endOfWeek(new Date(), { weekStartsOn: 1 })
    return eachDayOfInterval({ start, end })
  }, [weekStart])

  function isDisponible(date: Date, creneau: string): boolean {
    const dateStr = format(date, 'yyyy-MM-dd')
    return dispos.some((d: { date: string; creneau: string }) => d.date === dateStr && d.creneau === creneau)
  }

  return (
    <>
      {/* Overlay desktop */}
      {sf !== null && (
        <div
          className="fixed inset-0 bg-[rgba(26,10,46,0.5)] z-40 lg:block hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Panel */}
      <div
        className={`fixed inset-y-0 right-0 z-50 flex flex-col transform transition-transform duration-150 ease-out
          ${sf !== null ? 'translate-x-0' : 'translate-x-full'}
          w-full lg:w-[640px] bg-surface-base shadow-2xl`}
        role="complementary"
        aria-label="Fiche sage-femme"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
          <h2 className="font-display font-bold text-scale-md text-text-primary">
            {sf ? `${sf.prenom} ${sf.nom}` : ''}
          </h2>
          <button
            onClick={onClose}
            className="p-2 rounded-full text-text-secondary hover:text-brand-primary hover:bg-surface-lavender transition-colors"
            aria-label="Fermer le panneau"
          >
            <IconClose />
          </button>
        </div>

        {sf && (
          <>
            {/* Onglets */}
            <div className="flex border-b border-border shrink-0 px-5">
              {(['info', 'formations', 'gains'] as PanelTab[]).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`px-4 py-3 font-body font-medium text-scale-sm border-b-2 transition-colors capitalize ${
                    activeTab === tab
                      ? 'border-brand-primary text-brand-primary'
                      : 'border-transparent text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {tab === 'info' ? 'Info' : tab === 'formations' ? 'Formations' : 'Gains'}
                </button>
              ))}
            </div>

            {/* Contenu */}
            <div className="flex-1 overflow-y-auto px-5 py-5 flex flex-col gap-4">

              {/* ─── Onglet Info ─── */}
              {activeTab === 'info' && (
                <>
                  <div className="flex flex-col gap-3">
                    {sf.actif ? (
                      <>
                        <input
                          type="text"
                          value={nom}
                          onChange={(e) => setNom(e.target.value)}
                          placeholder="Nom"
                          className="px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
                          aria-label="Nom"
                        />
                        <input
                          type="text"
                          value={prenom}
                          onChange={(e) => setPrenom(e.target.value)}
                          placeholder="Prénom"
                          className="px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
                          aria-label="Prénom"
                        />
                        <input
                          type="text"
                          value={diplome}
                          onChange={(e) => setDiplome(e.target.value)}
                          placeholder="Diplôme (optionnel)"
                          className="px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
                          aria-label="Diplôme"
                        />
                        <input
                          type="text"
                          value={contact}
                          onChange={(e) => setContact(e.target.value)}
                          placeholder="Contact (optionnel)"
                          className="px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
                          aria-label="Contact"
                        />
                        <input
                          type="text"
                          value={langues}
                          onChange={(e) => setLangues(e.target.value)}
                          placeholder="Langues parlées (optionnel)"
                          className="px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
                          aria-label="Langues parlées"
                        />
                        <Button
                          variant="primary"
                          disabled={!hasChanges || updateSf.isPending}
                          loading={updateSf.isPending}
                          onClick={handleSave}
                        >
                          Enregistrer
                        </Button>
                      </>
                    ) : (
                      <div className="flex flex-col gap-3">
                        {[
                          { label: 'Nom', value: sf.nom },
                          { label: 'Prénom', value: sf.prenom },
                          { label: 'Diplôme', value: sf.diplome ?? '—' },
                          { label: 'Contact', value: sf.contact ?? '—' },
                          { label: 'Langues parlées', value: sf.langues ?? '—' },
                        ].map(({ label, value }) => (
                          <div key={label}>
                            <p className="font-body text-scale-sm text-text-hint mb-1">{label}</p>
                            <div className="px-4 py-2 rounded-lg bg-surface-soft border border-border font-body text-scale-sm text-text-primary">
                              {value}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Disponibilités semaine */}
                  <div>
                    <h3 className="font-display font-bold text-scale-sm text-text-primary mb-3">
                      Disponibilités cette semaine
                    </h3>
                    <div className="overflow-x-auto">
                      <div className="flex gap-1 min-w-max">
                        {weekDays.map((day) => (
                          <div key={day.toISOString()} className="flex flex-col items-center gap-1">
                            <p className="font-body text-scale-sm text-text-hint text-center w-10">
                              {format(day, 'EEE', { locale: fr }).substring(0, 2)}
                            </p>
                            <p className="font-body text-scale-sm text-text-secondary text-center w-10">
                              {format(day, 'dd')}
                            </p>
                            {CRENEAUX.map((creneau) => (
                              <div
                                key={creneau}
                                className={`w-10 h-7 flex items-center justify-center rounded font-body text-scale-sm font-medium ${
                                  isDisponible(day, creneau)
                                    ? 'bg-brand-primary text-white'
                                    : 'bg-surface-lavender text-text-hint'
                                }`}
                                title={CRENEAUX_LABELS[creneau]}
                              >
                                {CRENEAUX_LABELS[creneau]}
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Boutons d'action */}
                  <div className="flex flex-col gap-2">
                    {sf.actif && (
                      <Button
                        variant="secondary"
                        style={{ minHeight: 44 }}
                        onClick={() => onNouveauCode(sf)}
                      >
                        🔑 Nouveau code (code oublié)
                      </Button>
                    )}
                    {sf.actif ? (
                      <Button
                        variant="danger"
                        style={{ minHeight: 44 }}
                        onClick={() => onDeactivate(sf)}
                      >
                        Désactiver
                      </Button>
                    ) : (
                      <Button
                        variant="secondary"
                        style={{ minHeight: 44 }}
                        onClick={() => onReactivate(sf)}
                      >
                        Réactiver
                      </Button>
                    )}
                    <Button
                      variant="danger"
                      style={{ minHeight: 44 }}
                      onClick={() => onDelete(sf)}
                    >
                      Supprimer définitivement
                    </Button>
                  </div>
                </>
              )}

              {/* ─── Onglet Formations ─── */}
              {activeTab === 'formations' && (
                <>
                  {formationsLoading ? (
                    <div className="flex flex-col gap-2">
                      <Skeleton className="h-10 rounded-lg" />
                      <Skeleton className="h-10 rounded-lg" />
                      <Skeleton className="h-10 rounded-lg" />
                    </div>
                  ) : formations.length === 0 ? (
                    <EmptyState title="Aucune formation dans le catalogue." />
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {formations.map((f) => (
                        <li
                          key={f.id}
                          className={`flex items-center justify-between p-3 rounded-lg border border-border bg-surface-base ${
                            !f.completedAt ? 'opacity-40' : ''
                          }`}
                        >
                          <div>
                            <p className="font-body font-medium text-scale-sm text-text-primary">{f.intitule}</p>
                            {f.date_formation && (
                              <p className="font-body text-scale-sm text-text-hint">
                                {format(parseISO(f.date_formation), 'dd MMM yyyy', { locale: fr })}
                              </p>
                            )}
                          </div>
                          {f.completedAt && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full font-body font-medium text-scale-sm bg-green-100 text-green-700">
                              Complétée
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}

              {/* ─── Onglet Gains ─── */}
              {activeTab === 'gains' && (
                <>
                  {gainsLoading ? (
                    <div className="flex flex-col gap-2">
                      <Skeleton className="h-10 rounded-lg" />
                      <Skeleton className="h-10 rounded-lg" />
                    </div>
                  ) : gains.length === 0 ? (
                    <EmptyState title="Aucun gain enregistré pour cette sage-femme." />
                  ) : (
                    <>
                      <ul className="flex flex-col gap-2">
                        {gains.map((g) => (
                          <li key={g.mois} className="flex items-center justify-between p-3 rounded-lg border border-border bg-surface-base">
                            <p className="font-body font-medium text-scale-sm text-text-primary capitalize">
                              {format(parseISO(g.mois), 'MMMM yyyy', { locale: fr })}
                            </p>
                            <div className="flex flex-col items-end gap-0.5">
                              <p className="font-body text-scale-sm text-text-primary">
                                Dû : {g.totalDu.toLocaleString('fr-FR')} FCFA
                              </p>
                              <p className="font-body text-scale-sm text-text-secondary">
                                Versé : {g.totalVerse.toLocaleString('fr-FR')} FCFA
                              </p>
                              <p className={`font-body font-medium text-scale-sm ${g.totalDu - g.totalVerse > 0 ? 'text-amber-600' : 'text-green-600'}`}>
                                Solde : {(g.totalDu - g.totalVerse).toLocaleString('fr-FR')} FCFA
                              </p>
                            </div>
                          </li>
                        ))}
                      </ul>
                      <p className="font-body text-scale-sm text-text-hint">
                        Les versements sont enregistrés par l'Admin.
                      </p>
                    </>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </>
  )
}

// ─── SagesFemmesPage ──────────────────────────────────────────────────────────

export function SagesFemmesPage() {
  const [sfNouveauCode, setSfNouveauCode] = useState<SageFemme | null>(null)
  const navigate = useNavigate()
  const location = useLocation()
  const { data: sfs = [], isLoading } = useSagesFemmes()
  const deactivateSf = useDeactivateSf()
  const reactivateSf = useReactivateSf()
  const deleteSf = useDeleteSf()

  const [recherche, setRecherche] = useState('')
  const [filtre, setFiltre] = useState<'toutes' | 'actives' | 'inactives'>('actives') // comptes de test et anciens comptes masqués par défaut (Sophietall, 2026-10-10)
  const [selectedSf, setSelectedSf] = useState<SageFemme | null>(null)
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [confirmModal, setConfirmModal] = useState<{ type: 'deactivate' | 'reactivate' | 'delete'; sf: SageFemme } | null>(null)
  const [showSkeleton, setShowSkeleton] = useState(false)

  useEffect(() => {
    if (!isLoading) {
      setShowSkeleton(false)
      return
    }
    const t = setTimeout(() => setShowSkeleton(true), 300)
    return () => clearTimeout(t)
  }, [isLoading])

  const sfFiltrees = useMemo(() => {
    let result = sfs
    if (filtre === 'actives')   result = result.filter((sf) => sf.actif)
    if (filtre === 'inactives') result = result.filter((sf) => !sf.actif)
    if (recherche.trim()) {
      const q = recherche.toLowerCase()
      result = result.filter((sf) =>
        sf.nom.toLowerCase().includes(q) || sf.prenom.toLowerCase().includes(q),
      )
    }
    return [...result].sort((a, b) => STATUT_ORDER[getStatutSF(a)] - STATUT_ORDER[getStatutSF(b)])
  }, [sfs, filtre, recherche])

  function handleDeactivate(sf: SageFemme) {
    setConfirmModal({ type: 'deactivate', sf })
  }

  function handleReactivate(sf: SageFemme) {
    setConfirmModal({ type: 'reactivate', sf })
  }

  function handleDelete(sf: SageFemme) {
    setConfirmModal({ type: 'delete', sf })
  }

  function handleConfirmAction() {
    if (!confirmModal) return
    if (confirmModal.type === 'deactivate') {
      deactivateSf.mutate(confirmModal.sf.id, {
        onSuccess: () => {
          setConfirmModal(null)
          setSelectedSf(null)
        },
      })
    } else if (confirmModal.type === 'reactivate') {
      reactivateSf.mutate(confirmModal.sf.id, {
        onSuccess: () => {
          setConfirmModal(null)
          setSelectedSf(null)
        },
      })
    } else {
      deleteSf.mutate(confirmModal.sf.id, {
        onSuccess: () => {
          setConfirmModal(null)
          setSelectedSf(null)
        },
        onError: () => {
          setConfirmModal(null)
        },
      })
    }
  }

  const isPendingAction = deactivateSf.isPending || reactivateSf.isPending || deleteSf.isPending

  return (
    <div data-testid="sages-femmes-page">
      {/* En-tête */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <h1 className="font-display font-bold text-scale-xl text-text-primary">Sages-femmes</h1>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          <input
            type="text"
            placeholder="Rechercher une SF..."
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            aria-label="Rechercher une sage-femme"
            className="px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
          />

          <select
            value={filtre}
            onChange={(e) => setFiltre(e.target.value as typeof filtre)}
            aria-label="Filtrer par statut"
            className="px-4 py-2 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
          >
            <option value="toutes">Toutes</option>
            <option value="actives">Actives</option>
            <option value="inactives">Inactives</option>
          </select>

          <Button
            variant="secondary"
            onClick={() => navigate(`${location.pathname.startsWith('/admin') ? '/admin' : '/coordination'}/disponibilites`)}
          >
            Disponibilité
          </Button>
          <Button variant="primary" onClick={() => setCreateModalOpen(true)}>
            Créer un profil SF
          </Button>
        </div>
      </div>

      {/* Liste */}
      {showSkeleton ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-16 rounded-lg" />
          <Skeleton className="h-16 rounded-lg" />
          <Skeleton className="h-16 rounded-lg" />
          <Skeleton className="h-16 rounded-lg" />
        </div>
      ) : sfFiltrees.length === 0 && !isLoading ? (
        <EmptyState
          title="Aucune sage-femme enregistrée."
          description={recherche || filtre !== 'toutes' ? undefined : 'Créez le premier profil.'}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {sfFiltrees.map((sf) => (
            <SfCard
              key={sf.id}
              sf={sf}
              onClick={() => setSelectedSf(sf)}
            />
          ))}
        </div>
      )}

      {/* Panel détail SF */}
      <SfProfilePanel
        sf={selectedSf}
        onClose={() => setSelectedSf(null)}
        onDeactivate={handleDeactivate}
        onReactivate={handleReactivate}
        onDelete={handleDelete}
        onNouveauCode={setSfNouveauCode}
      />

      <NouveauCodeModal sf={sfNouveauCode} onClose={() => setSfNouveauCode(null)} />

      {/* Modal création */}
      <CreateSfModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
      />


      {/* Modal confirmation désactivation/réactivation/suppression */}
      {confirmModal && (
        <Modal
          isOpen={confirmModal !== null}
          title={
            confirmModal.type === 'deactivate'
              ? `Désactiver ${confirmModal.sf.prenom} ${confirmModal.sf.nom} ?`
              : confirmModal.type === 'reactivate'
              ? `Réactiver ${confirmModal.sf.prenom} ${confirmModal.sf.nom} ?`
              : `Supprimer définitivement ${confirmModal.sf.prenom} ${confirmModal.sf.nom} ?`
          }
          onClose={() => setConfirmModal(null)}
          confirmLabel={
            confirmModal.type === 'deactivate' ? 'Désactiver'
              : confirmModal.type === 'reactivate' ? 'Réactiver'
              : 'Supprimer'
          }
          cancelLabel="Annuler"
          onConfirm={handleConfirmAction}
          variant={confirmModal.type === 'reactivate' ? 'default' : 'danger'}
          loading={isPendingAction}
        >
          {confirmModal.type === 'deactivate'
            ? 'Cette action est irréversible. Elle révoquera immédiatement son accès à l\'application. Son historique sera conservé.'
            : confirmModal.type === 'reactivate'
            ? 'Elle pourra se reconnecter avec ses identifiants existants.'
            : 'Cette action est définitive et irréversible : le profil et ses identifiants de connexion seront effacés. Impossible si cette sage-femme a déjà des téléconseils, paiements ou formations enregistrés — dans ce cas, désactivez-la plutôt.'}
        </Modal>
      )}
    </div>
  )
}
