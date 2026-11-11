import { useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { parseISO, differenceInMinutes, format } from 'date-fns'
import { fr } from 'date-fns/locale'
import { Button, Skeleton } from '@/components/ui'
import { useFileAttente } from '../hooks/useFileAttente'
import { useSfDisponibles } from '../hooks/useSfDisponibles'
import { useGestionTimeouts } from '../hooks/useGestionTimeouts'
import { useTeleconseils4Demande } from '../hooks/useTeleconseils4Demande'
import { NouvelleDemandeModal } from '../components/NouvelleDemandeModal'
import { EditDemandeModal } from '../components/EditDemandeModal'
import { DispatchPanel } from '../components/DispatchPanel'
import { TermineDetailPanel } from '../components/TermineDetailPanel'
import { BadgeChatbot } from '../components/BadgeChatbot'
import { PriseEnChargeLigne } from '../components/PriseEnChargeLigne'
import type { Demande } from '../types'
import { CANAL_LABELS, heureReferenceAttente } from '../types'
import { numeroTelSuspect, formatTelAffichage } from '@/lib/phone'
import { formatDuree } from '@/lib/duree'

function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}

function formatHeure(iso: string): string {
  return format(parseISO(iso), 'HH:mm', { locale: fr })
}

function waitMin(demande: Demande, now: number): number {
  return Math.max(0, differenceInMinutes(now, parseISO(heureReferenceAttente(demande))))
}

// Message temporairement réduit à l'essentiel (pas de formule de politesse ni de numéro
// de la patiente, déjà visible dans l'app SF une fois la consultation acceptée) — le modèle
// configurable en Paramètres sera réintégré ici une fois le parcours automatisé.
export function genererMessageContact(demande: Demande): string {
  return [
    demande.identifiant_unique,
    '',
    `Motif : ${demande.message_patiente ?? 'Non renseigné'}`,
  ].join('\n')
}

// ─── CARD COMPONENTS ──────────────────────────────────────────────────────────

function IconPencil(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
      <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
    </svg>
  )
}

function BoutonModifier({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onClick() }}
      className="shrink-0 p-1 rounded text-text-hint hover:text-brand-primary hover:bg-surface-lavender transition-colors"
      aria-label="Modifier la demande"
      title="Modifier la demande"
    >
      <IconPencil className="w-3.5 h-3.5" />
    </button>
  )
}

function AssignerCard({
  demande,
  now,
  onDispatch,
  onEdit,
}: {
  demande: Demande
  now: number
  onDispatch: () => void
  onEdit: () => void
}) {
  const minutes = waitMin(demande, now)
  const urgent = minutes >= 15

  return (
    <div
      className={`relative rounded-lg p-3 border shadow-[0_1px_4px_rgba(100,42,133,0.08)] cursor-pointer transition-shadow ${
        urgent
          ? 'bg-red-50 border-red-200 hover:shadow-[0_2px_8px_rgba(220,38,38,0.15)]'
          : 'bg-surface-base border-border hover:shadow-[0_2px_8px_rgba(100,42,133,0.12)]'
      }`}
      onClick={onDispatch}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onDispatch() } }}
      role="button"
      tabIndex={0}
      aria-label={`Demande ${demande.identifiant_unique}`}
    >
      {/* Row 1: ID + urgence */}
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="font-display font-bold text-scale-sm text-text-primary">
          {demande.identifiant_unique}
        </span>
        <div className="flex items-center gap-1.5">
          <BadgeChatbot demande={demande} />
          {demande.type === 'suivi' && (
            <span className="inline-flex px-1.5 py-0.5 rounded-full bg-surface-lavender text-brand-primary font-body text-scale-xs">
              Suivi
            </span>
          )}
          {urgent && (
            <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-red-100 text-red-700 font-body font-bold text-scale-xs">
              ⚡ {formatDuree(minutes)}
            </span>
          )}
          <BoutonModifier onClick={onEdit} />
        </div>
      </div>

      {/* Row 2: Téléphone visible */}
      <div className="font-display font-bold text-scale-md text-text-primary mb-1 flex items-center gap-1.5">
        {formatTelAffichage(demande.tel)}
        {numeroTelSuspect(demande.tel) && (
          <span
            className="inline-flex px-1.5 py-0.5 rounded-full bg-error/10 text-error font-body font-normal text-scale-xs"
            title="Ce numéro ne correspond pas au format attendu pour son pays — à reconfirmer avant d'appeler."
          >
            ⚠️ numéro incomplet
          </span>
        )}
      </div>

      {/* Row 3: Canal + heure */}
      <div className="font-body text-scale-xs text-text-hint mb-1.5">
        {CANAL_LABELS[demande.canal]} · Arrivée {formatHeure(demande.heure_arrivee_patiente)}
        {!urgent && minutes > 0 && ` · ${formatDuree(minutes)}`}
      </div>
      <PriseEnChargeLigne demande={demande} className="mb-1.5" />

      {/* Row 4: Motif */}
      {demande.message_patiente && (
        <p className="font-body text-scale-xs text-text-secondary line-clamp-2 mb-2 italic">
          "{demande.message_patiente}"
        </p>
      )}

      {/* Action */}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onDispatch() }}
        className="w-full text-center py-1.5 rounded-lg border border-brand-primary text-brand-primary font-body font-medium text-scale-xs hover:bg-surface-lavender active:bg-brand-primary active:text-white transition-colors"
      >
        Contacter une sage-femme
      </button>
    </div>
  )
}

function EnCoursCard({
  demande,
  now,
  onClick,
  onEdit,
}: {
  demande: Demande
  now: number
  onClick: () => void
  onEdit: () => void
}) {
  const minutes = waitMin(demande, now)
  const nonAcceptee = demande.statut === 'en_attente_sf'
  const alerte = nonAcceptee || minutes >= 30

  return (
    <div
      className={`rounded-lg p-3 border shadow-[0_1px_4px_rgba(100,42,133,0.08)] cursor-pointer transition-shadow ${
        nonAcceptee
          ? 'bg-red-50 border-red-200 hover:shadow-[0_2px_8px_rgba(220,38,38,0.15)]'
          : alerte
            ? 'bg-amber-50 border-amber-200 hover:shadow-[0_2px_8px_rgba(217,119,6,0.15)]'
            : 'bg-surface-base border-border hover:shadow-[0_2px_8px_rgba(100,42,133,0.12)]'
      }`}
      onClick={onClick}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick() } }}
      role="button"
      tabIndex={0}
      aria-label={`Demande en cours ${demande.identifiant_unique}`}
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="font-display font-bold text-scale-sm text-text-primary">
          {demande.identifiant_unique}
        </span>
        <div className="flex items-center gap-1.5">
          <BadgeChatbot demande={demande} />
          {nonAcceptee ? (
            <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-red-100 text-red-700 font-body font-bold text-scale-xs">
              ⚠ Pas encore acceptée
            </span>
          ) : alerte ? (
            <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 font-body font-bold text-scale-xs">
              ⚠ {formatDuree(minutes)}
            </span>
          ) : (
            <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-surface-lavender text-brand-primary font-body text-scale-xs">
              {formatDuree(minutes)}
            </span>
          )}
          <BoutonModifier onClick={onEdit} />
        </div>
      </div>

      {demande.sf_assignee && (
        <div className="font-body font-medium text-scale-sm text-text-primary mb-1">
          {demande.sf_assignee.prenom} {demande.sf_assignee.nom}
        </div>
      )}
      <PriseEnChargeLigne demande={demande} className="mb-1" />

      <div className={`font-body text-scale-xs mb-1 ${nonAcceptee ? 'text-red-700 font-medium' : alerte ? 'text-amber-700 font-medium' : 'text-text-hint'}`}>
        {nonAcceptee ? 'En attente de réponse de la sage-femme' : 'En consultation'}
      </div>

      <div className="font-body text-scale-xs text-text-hint">
        {demande.statut === 'accepte' && heureReferenceAttente(demande) !== demande.heure_saisie_systeme
          ? `Acceptée à ${formatHeure(heureReferenceAttente(demande))}`
          : `Depuis ${formatHeure(heureReferenceAttente(demande))}`}
        {!nonAcceptee && alerte && " — à vérifier"}
      </div>
    </div>
  )
}

function TermineCard({
  demande,
  onClick,
}: {
  demande: Demande
  onClick: () => void
}) {
  return (
    <div
      className="rounded-lg p-3 border border-green-200 bg-green-50 shadow-[0_1px_4px_rgba(22,163,74,0.08)] cursor-pointer hover:shadow-[0_2px_8px_rgba(22,163,74,0.15)] transition-shadow"
      onClick={onClick}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick() } }}
      role="button"
      tabIndex={0}
      aria-label={`Consultation terminée ${demande.identifiant_unique}`}
    >
      <div className="flex items-center gap-2 mb-1.5">
        <span className="font-display font-bold text-scale-sm text-text-primary">
          {demande.identifiant_unique}
        </span>
        <span className="inline-flex px-1.5 py-0.5 rounded-full bg-green-100 text-green-700 font-body text-scale-xs font-medium">
          Rapport soumis
        </span>
        <BadgeChatbot demande={demande} />
        {demande.canal === 'whatsapp' && demande.notifie_post_consultation_at && (
          <span
            className="inline-flex px-1.5 py-0.5 rounded-full bg-green-100 text-green-700 font-body text-scale-xs font-medium"
            title="Messages post-consultation (satisfaction/suivi/orientation) envoyés avec succès."
          >
            ✓ messages envoyés
          </span>
        )}
        {demande.canal === 'whatsapp' && !demande.notifie_post_consultation_at && demande.echec_notification_post_consultation_at && (
          <span
            className="inline-flex px-1.5 py-0.5 rounded-full bg-error/10 text-error font-body text-scale-xs font-medium"
            title="Échec d'envoi des messages post-consultation — le numéro est probablement invalide, à reconfirmer avec la patiente."
          >
            ✗ échec d'envoi
          </span>
        )}
      </div>

      {demande.sf_assignee && (
        <div className="font-body text-scale-xs text-text-secondary mb-1">
          {demande.sf_assignee.prenom} {demande.sf_assignee.nom}
        </div>
      )}
      <PriseEnChargeLigne demande={demande} className="mb-1" />

      <div className="font-body font-medium text-scale-sm text-text-primary mb-1 flex items-center gap-1.5">
        {formatTelAffichage(demande.tel)}
        {numeroTelSuspect(demande.tel) && (
          <span
            className="inline-flex px-1.5 py-0.5 rounded-full bg-error/10 text-error font-body font-normal text-scale-xs"
            title="Ce numéro ne correspond pas au format attendu pour son pays — à reconfirmer avant d'appeler."
          >
            ⚠️
          </span>
        )}
      </div>

      <div className="font-body text-scale-xs text-text-hint">
        Terminé vers {formatHeure(demande.heure_saisie_systeme)}
      </div>
    </div>
  )
}

// ─── COLUMN HEADER ────────────────────────────────────────────────────────────

function ColumnHeader({
  title,
  count,
  urgentColor,
}: {
  title: string
  count: number
  urgentColor?: 'red' | 'amber' | 'green'
}) {
  const badgeClass =
    urgentColor === 'red'
      ? 'bg-red-100 text-red-700'
      : urgentColor === 'amber'
        ? 'bg-amber-100 text-amber-700'
        : urgentColor === 'green'
          ? 'bg-green-100 text-green-700'
          : 'bg-surface-lavender text-brand-primary'

  return (
    <div className="flex items-center gap-2 mb-3">
      <h2 className="font-display font-bold text-scale-sm text-text-secondary uppercase tracking-wider">
        {title}
      </h2>
      <span className={`inline-flex items-center px-2 py-0.5 rounded-full font-body font-bold text-scale-xs ${badgeClass}`}>
        {count}
      </span>
    </div>
  )
}

// ─── PAGE ─────────────────────────────────────────────────────────────────────

type ActiveTab = 'assigner' | 'encours' | 'termine'

export function FileAttentePage() {
  const { data: allDemandes = [], isLoading } = useFileAttente()
  const { sfAll } = useSfDisponibles()
  const [showSkeleton, setShowSkeleton] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [selectedDemande, setSelectedDemande] = useState<Demande | null>(null)
  const [editingDemande, setEditingDemande] = useState<Demande | null>(null)
  const [selectedTermineId, setSelectedTermineId] = useState<string | null>(null)
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set())
  const [activeTab, setActiveTab] = useState<ActiveTab>('assigner')
  const [searchParams, setSearchParams] = useSearchParams()
  const now = useNow()

  const { data: teleconseils4Demande = [] } = useTeleconseils4Demande(
    selectedDemande?.id ?? null,
  )

  useGestionTimeouts({ tick: now })

  // Lien direct depuis une notification push (?demande=<id>) — ouvre directement le bon
  // panneau de détail (DispatchPanel ou TermineDetailPanel selon le statut) plutôt que de
  // faire défiler une carte dans une colonne, ce qui montre déjà tous les détails utiles.
  useEffect(() => {
    const demandeId = searchParams.get('demande')
    if (!demandeId || isLoading) return

    const match = allDemandes.find((d) => d.id === demandeId)
    if (match) {
      if (match.statut === 'realise') setSelectedTermineId(match.id)
      else setSelectedDemande(match)
    }

    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.delete('demande')
      return next
    }, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, allDemandes])

  useEffect(() => {
    if (!isLoading) { setShowSkeleton(false); return }
    const timer = setTimeout(() => setShowSkeleton(true), 300)
    return () => clearTimeout(timer)
  }, [isLoading])

  // Suivis retirés de la file d'attente (Sophietall, 2026-11-04 : « en l'état, ça rend
  // difficile la lecture de la file ») : les suivis prescrits se gèrent sur la page Suivi.
  // Une demande de type suivi déjà créée reste dans « À assigner » (badge Suivi) pour ne
  // jamais disparaître de la file.
  const aAssigner = allDemandes
    .filter((d) => d.statut === 'a_faire')
    .sort((a, b) => {
      const am = waitMin(a, now), bm = waitMin(b, now)
      const au = am >= 15, bu = bm >= 15
      if (au !== bu) return au ? -1 : 1
      return parseISO(a.heure_arrivee_patiente).getTime() - parseISO(b.heure_arrivee_patiente).getTime()
    })

  const enCours = allDemandes
    .filter((d) => ['en_attente_sf', 'accepte', 'timeout_sf'].includes(d.statut))
    .sort((a, b) => {
      // Priorité : pas encore acceptée par la SF > attente longue (30+ min) > le reste
      const aNonAcceptee = a.statut === 'en_attente_sf', bNonAcceptee = b.statut === 'en_attente_sf'
      if (aNonAcceptee !== bNonAcceptee) return aNonAcceptee ? -1 : 1
      const am = waitMin(a, now), bm = waitMin(b, now)
      const aa = am >= 30, ba = bm >= 30
      if (aa !== ba) return aa ? -1 : 1
      return parseISO(a.heure_saisie_systeme).getTime() - parseISO(b.heure_saisie_systeme).getTime()
    })

  const termines = allDemandes
    .filter((d) => d.statut === 'realise' && !dismissedIds.has(d.id))
    .sort((a, b) =>
      parseISO(b.heure_saisie_systeme).getTime() - parseISO(a.heure_saisie_systeme).getTime(),
    )

  const liveSelected = selectedDemande
    ? (allDemandes.find((d) => d.id === selectedDemande.id) ?? null)
    : null

  const selectedTermine = termines.find((d) => d.id === selectedTermineId) ?? null

  function handleDismissTermine(id: string) {
    setDismissedIds((prev) => { const s = new Set(prev); s.add(id); return s })
  }

  const hasUrgentAssigner = aAssigner.some((d) => waitMin(d, now) >= 15)
  const hasNonAccepteeEnCours = enCours.some((d) => d.statut === 'en_attente_sf')
  const hasAlertEnCours = hasNonAccepteeEnCours || enCours.some((d) => waitMin(d, now) >= 30)

  // Compteur global (Sophietall, 2026-09-19 — "écran qui ne dépend d'aucune notification") :
  // avant, il fallait comparer 3 en-têtes de colonne pour savoir si quelque chose traîne.
  // Un seul chiffre en haut de page, avec les mêmes seuils que les notifications (15/30 min)
  // pour que l'écran raconte toujours la même histoire qu'un push, qu'il soit arrivé ou non.
  const nbUrgentsAssigner = aAssigner.filter((d) => waitMin(d, now) >= 15).length
  const nbUrgentsEnCours = enCours.filter((d) => d.statut === 'en_attente_sf' || waitMin(d, now) >= 30).length
  const nbTotalUrgents = nbUrgentsAssigner + nbUrgentsEnCours

  const tabs: { key: ActiveTab; label: string; count: number; accent?: string }[] = [
    { key: 'assigner', label: 'À assigner', count: aAssigner.length, accent: hasUrgentAssigner ? 'ring-2 ring-red-300' : '' },
    { key: 'encours', label: 'En consultation', count: enCours.length, accent: hasAlertEnCours ? `ring-2 ${hasNonAccepteeEnCours ? 'ring-red-300' : 'ring-amber-300'}` : '' },
    { key: 'termine', label: 'Terminé', count: termines.length },
  ]

  return (
    <div data-testid="file-attente-page">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <h1 className="font-display font-bold text-scale-xl text-text-primary">File d'attente</h1>
        <Button variant="primary" onClick={() => setModalOpen(true)}>
          Nouvelle demande
        </Button>
      </div>

      {/* Bandeau global — vue de secours qui ne dépend d'aucune notification pour être fiable */}
      {nbTotalUrgents > 0 && (
        <div
          className="flex items-center gap-2 mb-4 px-3 py-2 rounded-lg bg-red-50 border border-red-200"
          role="status"
        >
          <span className="text-red-700">⚡</span>
          <span className="font-body font-bold text-scale-sm text-red-700">
            {nbTotalUrgents} élément{nbTotalUrgents > 1 ? 's' : ''} nécessite{nbTotalUrgents > 1 ? 'nt' : ''} votre attention
          </span>
          <span className="font-body text-scale-xs text-red-700/70">
            ({[
              nbUrgentsAssigner > 0 ? `${nbUrgentsAssigner} à assigner` : null,
              nbUrgentsEnCours > 0 ? `${nbUrgentsEnCours} en consultation` : null,
            ].filter(Boolean).join(' · ')})
          </span>
        </div>
      )}

      {/* Mobile tabs */}
      <div className="flex gap-1.5 mb-4 md:hidden">
        {tabs.map(({ key, label, count, accent }) => (
          <button
            key={key}
            onClick={() => setActiveTab(key)}
            className={`flex-1 py-2 px-1 rounded-lg font-body text-scale-xs font-medium transition-colors ${
              activeTab === key
                ? 'bg-brand-primary text-white'
                : 'bg-surface-soft text-text-secondary hover:bg-surface-lavender'
            } ${accent ?? ''}`}
          >
            {label}
            {count > 0 && <span className="ml-1 font-bold">({count})</span>}
          </button>
        ))}
      </div>

      {/* Kanban columns */}
      {showSkeleton ? (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex flex-col gap-2">
              <Skeleton className="h-5 w-24 rounded" />
              <Skeleton className="h-28 rounded-lg" />
              <Skeleton className="h-28 rounded-lg" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
          {/* Column 1: À ASSIGNER */}
          <div className={activeTab !== 'assigner' ? 'hidden md:block' : ''}>
            <ColumnHeader
              title="À assigner"
              count={aAssigner.length}
              urgentColor={hasUrgentAssigner ? 'red' : undefined}
            />
            <div className="flex flex-col gap-2">
              {aAssigner.length === 0 ? (
                <p className="font-body text-scale-sm text-text-hint italic py-6 text-center">
                  Aucune demande en attente
                </p>
              ) : (
                aAssigner.map((d) => (
                  <AssignerCard
                    key={d.id}
                    demande={d}
                    now={now}
                    onDispatch={() => setSelectedDemande(d)}
                    onEdit={() => setEditingDemande(d)}
                  />
                ))
              )}
            </div>
          </div>

          {/* Column 2: EN COURS */}
          <div className={activeTab !== 'encours' ? 'hidden md:block' : ''}>
            <ColumnHeader
              title="En consultation"
              count={enCours.length}
              urgentColor={hasNonAccepteeEnCours ? 'red' : hasAlertEnCours ? 'amber' : undefined}
            />
            <div className="flex flex-col gap-2">
              {enCours.length === 0 ? (
                <p className="font-body text-scale-sm text-text-hint italic py-6 text-center">
                  Aucune consultation en cours
                </p>
              ) : (
                enCours.map((d) => (
                  <EnCoursCard
                    key={d.id}
                    demande={d}
                    now={now}
                    onClick={() => setSelectedDemande(d)}
                    onEdit={() => setEditingDemande(d)}
                  />
                ))
              )}
            </div>
          </div>

          {/* Column 3: TERMINÉ */}
          <div className={activeTab !== 'termine' ? 'hidden md:block' : ''}>
            <ColumnHeader
              title="Terminé"
              count={termines.length}
              urgentColor={termines.length > 0 ? 'green' : undefined}
            />
            <div className="flex flex-col gap-2">
              {termines.length === 0 ? (
                <p className="font-body text-scale-sm text-text-hint italic py-6 text-center">
                  Aucune consultation terminée aujourd'hui
                </p>
              ) : (
                termines.map((d) => (
                  <TermineCard
                    key={d.id}
                    demande={d}
                    onClick={() => setSelectedTermineId(d.id)}
                  />
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <NouvelleDemandeModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
      />

      <DispatchPanel
        demande={liveSelected}
        onClose={() => setSelectedDemande(null)}
        sfAll={sfAll}
        teleconseils={teleconseils4Demande}
      />

      <TermineDetailPanel
        demande={selectedTermine}
        onClose={() => setSelectedTermineId(null)}
        onTerminer={handleDismissTermine}
      />

      <EditDemandeModal
        demande={editingDemande}
        onClose={() => setEditingDemande(null)}
      />

    </div>
  )
}
