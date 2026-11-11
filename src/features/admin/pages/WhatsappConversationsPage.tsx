import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { formatDistanceToNowStrict, format, parseISO, isToday, startOfMonth, endOfMonth, startOfWeek, startOfQuarter, endOfQuarter, startOfDay, endOfDay } from 'date-fns'
import { fr } from 'date-fns/locale'
import { Button } from '@/components/ui'
import { exportToText } from '@/lib/exportTable'
import { useAuth } from '@/features/auth/hooks/useAuth'
import {
  useAdminWhatsappConversations,
  useAdminWhatsappStats,
  usePrendreLaMain,
  useRendreAuBot,
  useTerminerConversation,
  useMarquerTraitee,
  useEnvoyerReponseManuelle,
} from '@/features/admin/hooks/useAdminWhatsappConversations'
import { MediasPatiente } from '@/components/MediasPatiente'
import { BoutonVocal } from '@/features/admin/components/BoutonVocal'
import type { AdminWhatsappConversation, StatutConversationWhatsapp, WhatsappMessage } from '@/features/admin/types'
import { etatSansIntervention, interventionPour, urgenceSignalee, type Intervention } from '@/features/admin/lib/interventionConversation'
import { useValiderPaiement } from '@/features/admin/hooks/usePaiementsAVerifier'
import { formatTelAffichage } from '@/lib/phone'
import { DispatchPanel } from '@/features/coordination/components/DispatchPanel'
import { useFileAttente } from '@/features/coordination/hooks/useFileAttente'
import { useSfDisponibles } from '@/features/coordination/hooks/useSfDisponibles'
import { useTeleconseils4Demande } from '@/features/coordination/hooks/useTeleconseils4Demande'

// @sensitive — même logique de masquage que PaiementsPatientesPage/DemandeCard.
function masquerTel(tel: string): string {
  if (!tel || tel.length < 6) return '••••••'
  return tel.slice(0, -4).replace(/\d/g, '•') + tel.slice(-2)
}

const STATUT_LABELS: Record<StatutConversationWhatsapp, string> = {
  bot: 'Le bot répond',
  a_prendre_en_charge: 'Besoin d\'une personne',
  assignee: 'Prise en main',
  en_cours: 'Prise en main',
  terminee: 'Terminée',
}

const STATUT_STYLES: Record<StatutConversationWhatsapp, string> = {
  bot: 'bg-surface-lavender text-text-secondary',
  a_prendre_en_charge: 'bg-amber-100 text-amber-700',
  assignee: 'bg-blue-100 text-blue-700',
  en_cours: 'bg-green-100 text-green-700',
  terminee: 'bg-surface-lavender text-text-hint',
}

type PeriodeFiltre = 'tout' | 'jour' | 'semaine' | 'mois' | 'trimestre' | 'personnalise'

const PERIODES: { value: PeriodeFiltre; label: string }[] = [
  { value: 'tout', label: 'Tout' },
  { value: 'jour', label: "Aujourd'hui" },
  { value: 'semaine', label: 'Cette semaine' },
  { value: 'mois', label: 'Ce mois-ci' },
  { value: 'trimestre', label: 'Ce trimestre' },
  { value: 'personnalise', label: 'Personnalisé' },
]

function getBounds(periode: PeriodeFiltre, customDebut: string, customFin: string): { start: string | null; end: string | null } {
  const now = new Date()
  if (periode === 'jour') return { start: startOfDay(now).toISOString(), end: endOfDay(now).toISOString() }
  if (periode === 'semaine') return { start: startOfWeek(now, { weekStartsOn: 1 }).toISOString(), end: endOfDay(now).toISOString() }
  if (periode === 'mois') return { start: startOfMonth(now).toISOString(), end: endOfMonth(now).toISOString() }
  if (periode === 'trimestre') return { start: startOfQuarter(now).toISOString(), end: endOfQuarter(now).toISOString() }
  if (periode === 'personnalise') {
    return {
      start: customDebut ? startOfDay(parseISO(customDebut)).toISOString() : null,
      end: customFin ? endOfDay(parseISO(customFin)).toISOString() : null,
    }
  }
  return { start: null, end: null }
}

function KpiTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-surface-base border border-border rounded-lg shadow-level-1 p-6">
      <p className="font-display font-bold text-scale-2xl text-brand-primary">{value}</p>
      <p className="font-body text-scale-sm text-text-secondary mt-1">{label}</p>
    </div>
  )
}

function NuageDeMots({ motsCles }: { motsCles: Array<{ mot: string; freq: number }> }) {
  if (motsCles.length === 0) {
    return <p className="font-body text-scale-sm text-text-secondary">Pas assez de données sur cette période.</p>
  }
  const max = Math.max(...motsCles.map(m => m.freq))
  const min = Math.min(...motsCles.map(m => m.freq))
  const scale = (freq: number) => {
    if (max === min) return 1.3
    return 0.9 + ((freq - min) / (max - min)) * 1.4 // rem, de 0.9 à 2.3
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {motsCles.map(({ mot, freq }) => (
        <span
          key={mot}
          title={`${freq} conversation${freq > 1 ? 's' : ''}`}
          style={{ fontSize: `${scale(freq)}rem` }}
          className="font-display font-bold text-brand-primary leading-none"
        >
          {mot}
        </span>
      ))}
    </div>
  )
}

function messageText(m: WhatsappMessage): string {
  if (typeof m.content === 'string') return m.content
  return m.content
    .filter(b => b.type === 'text' && b.text)
    .map(b => b.text)
    .join('\n')
}

function dernierApercu(conv: AdminWhatsappConversation): string {
  const dernier = [...conv.messages].reverse().find(m => messageText(m).trim() !== '')
  if (!dernier) return '(pas encore de message)'
  const texte = messageText(dernier).replace(/\n+/g, ' ')
  return texte.length > 70 ? texte.slice(0, 70) + '…' : texte
}

// Export "juste les conversations" (Sophietall, 2026-09-20) — pour relire/partager le
// contenu réel des échanges avec le bot (calibrage du ton, repérage de trous dans le
// prompt) sans passer par des captures d'écran une par une. Numéros masqués comme
// partout ailleurs sur cette page (@sensitive).
function buildConversationsExport(conversations: AdminWhatsappConversation[]): string {
  return conversations
    .map(conv => {
      const entete = `=== Conversation ${masquerTel(conv.tel)} — statut : ${STATUT_LABELS[conv.statut]} — dernière activité ${format(parseISO(conv.updatedAt), 'd MMM yyyy HH:mm', { locale: fr })} ===`
      const lignes = conv.messages
        .map(m => {
          const texte = messageText(m).trim()
          if (!texte) return null
          return `[${m.role === 'assistant' ? 'Amanii' : 'Patiente'}] ${texte}`
        })
        .filter((l): l is string => l !== null)
      return [entete, ...lignes].join('\n')
    })
    .join('\n\n')
}

function StatutBadge({ statut }: { statut: StatutConversationWhatsapp }) {
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full font-body text-scale-xs ${STATUT_STYLES[statut]}`}>
      {STATUT_LABELS[statut]}
    </span>
  )
}

function depuis(iso: string): string {
  return formatDistanceToNowStrict(parseISO(iso), { locale: fr })
}

// Guide pendant la phase de test du bot (Sophietall, 2026-10-22) : comment travailler avec.
function GuideBot() {
  return (
    <details className="bg-surface-base border border-border rounded-lg shadow-level-1">
      <summary className="cursor-pointer select-none px-4 py-3 min-h-[44px] font-body font-medium text-scale-sm text-brand-primary">
        Comment travailler avec le bot ?
      </summary>
      <div className="px-4 pb-4 flex flex-col gap-3 font-body text-[15px] lg:text-scale-sm text-text-primary">
        <p><strong>Le bot répond seul</strong> à toutes les conversations. Tu n'interviens que quand une conversation apparaît dans <strong>« À traiter maintenant »</strong> : la raison et quoi faire sont écrits dessus.</p>
        <ul className="list-disc pl-5 flex flex-col gap-1">
          <li><strong>Prendre la main</strong> : le bot se tait, c'est toi qui réponds (zone en bas de la conversation, envoyé sur WhatsApp).</li>
          <li><strong>Rendre au bot</strong> : le bot reprend la conversation là où tu l'as laissée.</li>
          <li><strong>Terminer</strong> : la conversation est close ; si la patiente réécrit, le bot lui répond.</li>
        </ul>
        <p>Le bot ne sait pas écouter les vocaux ni regarder les photos : il répond « je l'écoute et je reviens vers toi » et te les passe.</p>
        <p><strong>Tu vois une mauvaise réponse du bot ?</strong> Fais une capture de la conversation et envoie-la pour qu'on corrige ses consignes.</p>
      </div>
    </details>
  )
}

// Valider sans changer de page (Sophietall, 2026-10-25) : même action que « Paiements à vérifier ».
function ValiderPaiementIci({ paiement }: { paiement: NonNullable<AdminWhatsappConversation['paiement']> }) {
  const valider = useValiderPaiement()
  return (
    <div className="flex flex-col gap-2 rounded-md bg-white border border-amber-200 p-3">
      <p className="font-body text-[15px] lg:text-scale-sm text-amber-900">
        <strong>{paiement.montant.toLocaleString('fr-FR')} F</strong>
        {paiement.telPaiement ? <> payés avec le numéro Wave <strong>{formatTelAffichage(paiement.telPaiement)}</strong></> : ' payés avec son numéro WhatsApp'}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={valider.isPending}
          onClick={() => valider.mutate({ id: paiement.id, recu: true })}
          className="min-h-[44px] lg:min-h-0 lg:py-1.5 px-3 rounded-md bg-green-600 text-white font-body font-semibold text-scale-sm disabled:opacity-50"
        >
          ✓ Reçu dans Wave : valider
        </button>
        <button
          type="button"
          disabled={valider.isPending}
          onClick={() => {
            if (window.confirm('Avant de dire « pas reçu » : as-tu attendu 15 minutes et cherché aussi avec le numéro qu’elle a donné ? Si tu as un doute, demande-lui plutôt la capture du reçu Wave.\n\nConfirmer que ce paiement n’est PAS arrivé ? La patiente sera prévenue, et tu ne pourras plus lui dire le contraire.')) {
              valider.mutate({ id: paiement.id, recu: false })
            }
          }}
          className="min-h-[44px] lg:min-h-0 lg:py-1.5 px-3 rounded-md border border-red-300 text-red-700 font-body font-medium text-scale-sm disabled:opacity-50"
        >
          ✗ Pas reçu
        </button>
      </div>
    </div>
  )
}

function ConsigneIntervention({ intervention, conv, onAttribuer }: {
  intervention: Intervention | null
  conv: AdminWhatsappConversation
  onAttribuer: (demandeId: string) => void
}) {
  if (!intervention) {
    return (
      <p className="px-4 py-2 border-b border-border bg-surface-base font-body text-[14px] lg:text-scale-xs text-text-secondary">
        {etatSansIntervention(conv)}
      </p>
    )
  }
  return (
    <div className="px-4 py-3 border-b border-amber-200 bg-amber-50 flex flex-col gap-2">
      <p className="font-body font-semibold text-[15px] lg:text-scale-sm text-amber-900">{intervention.titre}</p>
      <ol className="list-decimal pl-5 font-body text-[15px] lg:text-scale-sm text-amber-900 flex flex-col gap-1">
        {intervention.etapes.map(e => <li key={e}>{e}</li>)}
      </ol>
      {intervention.cle === 'paiement' && conv.paiement && <ValiderPaiementIci paiement={conv.paiement} />}
      {intervention.cle === 'demande_a_attribuer' && conv.demandeId ? (
        // Attribuer sans quitter la conversation (Sophietall, 2026-10-25 : « on peut rien faire ici »).
        <button
          type="button"
          onClick={() => onAttribuer(conv.demandeId!)}
          className="self-start inline-flex items-center min-h-[44px] lg:min-h-0 lg:py-1.5 px-3 rounded-md bg-amber-600 text-white font-body font-semibold text-scale-sm"
        >
          Attribuer à une sage-femme ›
        </button>
      ) : intervention.lien && (
        <Link
          to={intervention.lien.chemin}
          className="self-start inline-flex items-center min-h-[44px] lg:min-h-0 lg:py-1.5 px-3 rounded-md bg-amber-600 text-white font-body font-medium text-scale-sm"
        >
          {intervention.lien.libelle} ›
        </Link>
      )}
    </div>
  )
}

export function WhatsappConversationsPage() {
  const { session } = useAuth()
  const [periode, setPeriode] = useState<PeriodeFiltre>('mois')
  const [customDebut, setCustomDebut] = useState('')
  const [customFin, setCustomFin] = useState('')
  const { start, end } = getBounds(periode, customDebut, customFin)

  const { data: stats, isLoading: statsLoading } = useAdminWhatsappStats({ dateDebut: start, dateFin: end })
  const { data: conversations, isLoading } = useAdminWhatsappConversations()
  // ?tel= : ouverture directe depuis la notification « Nouvelle conversation ».
  const [searchParams] = useSearchParams()
  const [telSelectionne, setTelSelectionne] = useState<string | null>(searchParams.get('tel'))
  const [reponse, setReponse] = useState('')

  const prendreLaMain = usePrendreLaMain()
  const rendreAuBot = useRendreAuBot()
  const terminer = useTerminerConversation()
  const marquerTraitee = useMarquerTraitee()

  // Panneau d'attribution de la file d'attente, ouvert ici même.
  const { data: demandesFile = [] } = useFileAttente()
  const { sfAll } = useSfDisponibles()
  const [demandeAAttribuerId, setDemandeAAttribuerId] = useState<string | null>(null)
  const demandeAAttribuer = demandesFile.find(d => d.id === demandeAAttribuerId) ?? null
  const { data: teleconseilsDemande = [] } = useTeleconseils4Demande(demandeAAttribuerId)
  function ouvrirAttribution(demandeId: string) {
    // Téléphone : la conversation est en plein écran par-dessus, on la referme pour voir le panneau.
    if (!window.matchMedia('(min-width: 1024px)').matches) setTelSelectionne(null)
    setDemandeAAttribuerId(demandeId)
  }
  const envoyerReponse = useEnvoyerReponseManuelle()
  const [vocalOuvert, setVocalOuvert] = useState(false)

  const selection = useMemo(
    () => {
      if (!telSelectionne) return null
      const exacte = conversations?.find(c => c.tel === telSelectionne)
      if (exacte) return exacte
      // Lien depuis un téléconseil : le numéro de la demande n'a pas toujours le même format
      // que celui capté par WhatsApp (indicatif, numéro corrigé) → 8 derniers chiffres.
      const fin = telSelectionne.replace(/\D/g, '').slice(-8)
      return fin.length === 8 ? conversations?.find(c => c.tel.replace(/\D/g, '').endsWith(fin)) ?? null : null
    },
    [conversations, telSelectionne],
  )

  const priseEnMainParMoi = selection?.assigneeId === session?.user.id
  const base = useLocation().pathname.startsWith('/coordination') ? '/coordination' : '/admin'
  const moiId = session?.user.id

  const interventions = useMemo(() => {
    const parTel = new Map<string, Intervention>()
    for (const conv of conversations ?? []) {
      const i = interventionPour(conv, base, moiId)
      if (i) parTel.set(conv.tel, i)
    }
    return parTel
  }, [conversations, base, moiId])

  // Ordre d'arrivée dans la liste, la plus ancienne en haut (Sophietall, 2026-11-02 puis
  // 2026-11-05 : trier sur le dernier message faisait redescendre une patiente qui attendait
  // depuis le matin dès qu'elle réécrivait). Heure d'entrée selon la situation (migration 093),
  // updated_at seulement à défaut.
  const arriveeParTel = useMemo(() => {
    const parTel = new Map<string, string>()
    for (const c of conversations ?? []) {
      const cle = interventions.get(c.tel)?.cle
      if (!cle) continue
      const iso = cle === 'paiement' ? c.paiement?.creeLe
        : cle === 'attend_reponse' ? c.attenteDepuis
        : cle === 'demande_a_attribuer' ? c.demandeCreeeLe
        : c.aPrendreEnChargeAt
      parTel.set(c.tel, iso && !Number.isNaN(Date.parse(iso)) ? iso : c.updatedAt)
    }
    return parTel
  }, [conversations, interventions])
  const aTraiter = useMemo(
    () => (conversations ?? [])
      .filter(c => arriveeParTel.has(c.tel))
      .sort((a, b) => Date.parse(arriveeParTel.get(a.tel)!) - Date.parse(arriveeParTel.get(b.tel)!)),
    [conversations, arriveeParTel],
  )
  const [onglet, setOnglet] = useState<'a_traiter' | 'toutes'>('a_traiter')
  const listeAffichee = onglet === 'a_traiter' ? aTraiter : conversations ?? []

  // Téléphone : la page derrière la conversation ouverte en plein écran ne défile plus.
  useEffect(() => {
    if (!selection || window.matchMedia('(min-width: 1024px)').matches) return
    const avant = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = avant }
  }, [selection])

  // Verrou immédiat : un double appui (fréquent sur téléphone) partait avant que le bouton
  // ne se grise, et la patiente recevait le message deux fois (Sophietall, 2026-10-26).
  const envoiEnCours = useRef(false)
  function handleEnvoyer() {
    if (!selection || !reponse.trim() || envoiEnCours.current) return
    envoiEnCours.current = true
    envoyerReponse.mutate(
      { tel: selection.tel, texte: reponse.trim() },
      {
        onSuccess: () => setReponse(''),
        onSettled: () => { envoiEnCours.current = false },
      },
    )
  }

  function handleExporterConversations() {
    if (!conversations || conversations.length === 0) return
    exportToText(
      buildConversationsExport(conversations),
      `amanii-conversations-whatsapp-${format(new Date(), 'yyyy-MM-dd')}`,
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="font-display font-bold text-scale-lg text-text-primary mb-1">Conversations WhatsApp</h1>
          <p className="font-body text-scale-sm text-text-secondary">
            Échanges entre la confidente virtuelle (bot) et les patientes — conservés 5 jours, statistiques anonymisées au-delà.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={handleExporterConversations}
          disabled={isLoading || !conversations || conversations.length === 0}
        >
          Exporter les conversations
        </Button>
      </div>

      <GuideBot />

      {/* Liste + détail (conversations en cours, 5 derniers jours) */}
      {isLoading ? (
        <p className="font-body text-scale-sm text-text-secondary">Chargement…</p>
      ) : !conversations || conversations.length === 0 ? (
        <p className="font-body text-scale-sm text-text-secondary">Aucune conversation active pour l'instant.</p>
      ) : (
        <div className="flex flex-col lg:flex-row gap-4 min-h-[60vh]">
          {/* Liste */}
          <div className="lg:w-80 shrink-0 bg-surface-soft rounded-lg border border-border overflow-y-auto max-h-[75vh]">
            <div className="sticky top-0 z-10 flex bg-surface-soft border-b border-border">
              {([['a_traiter', `À traiter (${aTraiter.length})`], ['toutes', `Toutes (${conversations.length})`]] as const).map(([valeur, libelle]) => (
                <button
                  key={valeur}
                  type="button"
                  onClick={() => setOnglet(valeur)}
                  className={`flex-1 min-h-[44px] font-body font-medium text-scale-sm border-b-2 ${
                    onglet === valeur ? 'border-brand-primary text-brand-primary' : 'border-transparent text-text-secondary'
                  }`}
                >
                  {libelle}
                </button>
              ))}
            </div>
            {listeAffichee.length === 0 && (
              <p className="p-4 font-body text-[15px] lg:text-scale-sm text-text-secondary">
                ✅ Rien à traiter : le bot gère toutes les conversations.
              </p>
            )}
            {listeAffichee.map(conv => (
              <button
                key={conv.tel}
                onClick={() => setTelSelectionne(conv.tel)}
                className={`w-full text-left px-4 py-3 min-h-[64px] border-b border-border last:border-b-0 transition-colors ${
                  telSelectionne === conv.tel ? 'bg-brand-lavender' : 'hover:bg-surface-base'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-body font-medium text-scale-sm text-text-primary">
                    {urgenceSignalee(conv) && <span role="img" aria-label="Urgence signalée par le bot" title="Urgence signalée par le bot" className="mr-1">🚨</span>}
                    {masquerTel(conv.tel)}
                  </span>
                  <span className="font-body text-scale-xs text-text-hint">
                    {onglet === 'a_traiter' ? `il y a ${depuis(arriveeParTel.get(conv.tel) ?? conv.updatedAt)}` : format(parseISO(conv.updatedAt), 'd MMM HH:mm', { locale: fr })}
                  </span>
                </div>
                {conv.demandeIdentifiant && (
                  <p className="font-body text-scale-xs text-brand-primary font-medium mb-1">{conv.demandeIdentifiant}</p>
                )}
                {interventions.has(conv.tel) && (
                  <p className="font-body font-semibold text-[14px] lg:text-scale-xs text-amber-800 mb-1">{interventions.get(conv.tel)!.titre}</p>
                )}
                <p className="font-body text-[14px] lg:text-scale-xs text-text-secondary line-clamp-2 lg:truncate mb-1">{dernierApercu(conv)}</p>
                <StatutBadge statut={conv.statut} />
              </button>
            ))}
          </div>

          {/* Détail — sur téléphone, plein écran par-dessus la liste (sinon il s'affichait
              sous toute la liste et il fallait le chercher en faisant défiler). */}
          <div
            className={`${selection ? 'fixed inset-0 z-[60] flex' : 'hidden lg:flex'} lg:static lg:z-auto flex-1 flex-col bg-surface-soft lg:rounded-lg lg:border border-border lg:max-h-[75vh]`}
          >
            {!selection ? (
              <p className="font-body text-scale-sm text-text-secondary p-4">
                {aTraiter.length > 0
                  ? `${aTraiter.length} conversation${aTraiter.length > 1 ? 's' : ''} à traiter : commence par la première de la liste.`
                  : 'Sélectionne une conversation à gauche pour voir les messages.'}
              </p>
            ) : (
              <>
                {/* Barre d'action */}
                <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-border">
                  <button
                    type="button"
                    onClick={() => setTelSelectionne(null)}
                    className="lg:hidden -ml-2 px-2 h-11 font-body font-medium text-[15px] text-brand-primary"
                  >
                    ‹ Retour
                  </button>
                  <span className="font-body font-medium text-scale-sm text-text-primary">{masquerTel(selection.tel)}</span>
                  {urgenceSignalee(selection) && (
                    <span className="font-body text-scale-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded px-2 py-0.5">🚨 Urgence signalée par le bot</span>
                  )}
                  {selection.demandeIdentifiant && (
                    <span className="font-body text-scale-xs text-brand-primary font-medium">{selection.demandeIdentifiant}</span>
                  )}
                  <StatutBadge statut={selection.statut} />
                  <div className="w-full lg:w-auto lg:ml-auto flex gap-2">
                    {selection.statut === 'a_prendre_en_charge' && (
                      // « Quand on a traité on fait quoi ? » (Sophietall, 2026-10-25) : la
                      // conversation sort de « À traiter » et le bot reprend, sans lui écrire.
                      <Button
                        variant="success"
                        size="sm"
                        onClick={() => marquerTraitee.mutate(selection.tel)}
                        disabled={marquerTraitee.isPending}
                      >
                        ✓ C'est traité
                      </Button>
                    )}
                    {(selection.statut === 'bot' || selection.statut === 'a_prendre_en_charge') && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => prendreLaMain.mutate(selection.tel)}
                        disabled={prendreLaMain.isPending}
                      >
                        Prendre la main
                      </Button>
                    )}
                    {(selection.statut === 'assignee' || selection.statut === 'en_cours') && (
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => rendreAuBot.mutate(selection.tel)}
                          disabled={rendreAuBot.isPending}
                        >
                          Rendre au bot
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => terminer.mutate(selection.tel)}
                          disabled={terminer.isPending}
                        >
                          Terminer
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                <ConsigneIntervention intervention={interventions.get(selection.tel) ?? null} conv={selection} onAttribuer={ouvrirAttribution} />

                {/* Messages */}
                <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
                  <MediasPatiente tel={selection.tel} titre="Photos et audios reçus de cette patiente" />
                  {selection.messages.map((m, i) => {
                    const estBot = m.role === 'assistant'
                    // Anciens messages du bot avec des « ** » (retirés à l'envoi depuis le 2026-11-04).
                    const texte = estBot ? messageText(m).replace(/\*{1,2}([^*\n]+?)\*{1,2}/g, '$1').replace(/\*\*/g, '') : messageText(m)
                    if (!texte.trim()) return null
                    return (
                      <div key={i} className={`flex ${estBot ? 'justify-start' : 'justify-end'}`}>
                        <div
                          className={`max-w-[88%] lg:max-w-[80%] rounded-lg px-3 py-2 font-body text-[15px] lg:text-scale-sm whitespace-pre-wrap break-words ${
                            estBot
                              ? 'bg-white text-text-primary border border-border'
                              : 'bg-brand-primary text-white'
                          }`}
                        >
                          {texte}
                          {m.at && !Number.isNaN(Date.parse(m.at)) && (
                            <div className={`mt-1 text-right text-[11px] ${estBot ? 'text-text-secondary' : 'text-white/75'}`}>
                              {format(parseISO(m.at), isToday(parseISO(m.at)) ? 'HH:mm' : 'd MMM HH:mm', { locale: fr })}
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* Réponse manuelle */}
                {(selection.statut === 'assignee' || selection.statut === 'en_cours') && (
                  <div className="border-t border-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                    {!priseEnMainParMoi && (
                      <p className="font-body text-scale-xs text-amber-700 mb-2">
                        Prise en charge par une autre personne — tu peux quand même répondre si besoin.
                      </p>
                    )}
                    <div className="flex gap-2 items-end">
                      {!vocalOuvert && (
                      <textarea
                        value={reponse}
                        onChange={e => setReponse(e.target.value)}
                        placeholder="Écrire une réponse à envoyer sur WhatsApp…"
                        rows={2}
                        className="flex-1 px-3 py-2 bg-white border border-border rounded-lg font-body text-[16px] lg:text-scale-sm text-text-primary focus:outline-none focus:border-brand-primary resize-none"
                      />
                      )}
                      {!reponse.trim() && <BoutonVocal key={selection.tel} tel={selection.tel} onOuvert={setVocalOuvert} />}
                      {!vocalOuvert && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={handleEnvoyer}
                        disabled={envoyerReponse.isPending || !reponse.trim()}
                      >
                        Envoyer
                      </Button>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Statistiques — en bas, repliées : pendant les tests, l'important est ce qu'il y a à faire. */}
      <details className="bg-surface-base border border-border rounded-lg shadow-level-1">
        <summary className="cursor-pointer select-none px-4 py-3 min-h-[44px] font-body font-medium text-scale-sm text-text-primary">
          📊 Statistiques et thèmes abordés
        </summary>
        <div className="px-4 pb-4 flex flex-col gap-6">
      {/* Filtres période */}
      <div className="flex gap-2 overflow-x-auto -mx-4 px-4 lg:mx-0 lg:px-0 lg:flex-wrap">
        {PERIODES.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            onClick={() => { setPeriode(value); if (value !== 'personnalise') { setCustomDebut(''); setCustomFin('') } }}
            className={`shrink-0 px-4 h-11 lg:h-9 rounded-full font-body text-scale-sm transition-colors ${
              periode === value
                ? 'bg-brand-primary text-white'
                : 'bg-surface-lavender text-text-secondary hover:bg-surface-lavender/70'
            }`}
          >
            {label}
          </button>
        ))}
        {periode === 'personnalise' && (
          <div className="flex items-center gap-2">
            <input type="date" value={customDebut} onChange={e => setCustomDebut(e.target.value)}
              className="h-9 px-2 bg-surface-base border border-border rounded-md font-body text-scale-sm" />
            <span className="font-body text-scale-sm text-text-secondary">→</span>
            <input type="date" value={customFin} onChange={e => setCustomFin(e.target.value)}
              className="h-9 px-2 bg-surface-base border border-border rounded-md font-body text-scale-sm" />
          </div>
        )}
      </div>

      {/* KPIs */}
      {statsLoading || !stats ? (
        <p className="font-body text-scale-sm text-text-secondary">Chargement des statistiques…</p>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiTile label="Conversations" value={String(stats.totalConversations)} />
          <KpiTile label="Mises en relation SF" value={`${stats.avecDemande} (${stats.tauxConversion}%)`} />
          <KpiTile label="À prendre en charge (en ce moment)" value={String(stats.aPrendreEnCharge)} />
          <KpiTile
            label="Durée moyenne d'échange"
            value={stats.dureeMoyenneMin === null ? '—' : `${Math.round(stats.dureeMoyenneMin)} min`}
          />
        </div>
      )}

      {/* Nuage de mots */}
      <div className="p-0">
        <h2 className="font-display font-semibold text-scale-base text-text-primary mb-3">Thèmes abordés</h2>
        {statsLoading || !stats ? (
          <p className="font-body text-scale-sm text-text-secondary">Chargement…</p>
        ) : (
          <NuageDeMots motsCles={stats.motsCles} />
        )}
      </div>

        </div>
      </details>
      <DispatchPanel
        demande={demandeAAttribuer}
        onClose={() => setDemandeAAttribuerId(null)}
        sfAll={sfAll}
        teleconseils={teleconseilsDemande}
      />
    </div>
  )
}
