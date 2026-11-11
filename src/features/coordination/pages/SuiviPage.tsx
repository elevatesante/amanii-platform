import { useState, useEffect, useMemo } from 'react'
import { format, parseISO } from 'date-fns'
import { Link, useLocation } from 'react-router-dom'
import { fr } from 'date-fns/locale'
import { EmptyState, Skeleton, toast } from '@/components/ui'
import { useSuivis, useRetoursOrientation } from '../hooks/useSuivis'
import { useSfDisponibles } from '../hooks/useSfDisponibles'
import { useMarquerRecontact } from '../hooks/useMarquerRecontact'
import { AttribuerSuiviPanel } from '../components/AttribuerSuiviPanel'
import type { Suivi, SfDisponible, RetourOrientation } from '../types'
import { useConversationPatiente } from '../hooks/useConversationPatiente'
import { numeroTelSuspect, formatTelAffichage } from '@/lib/phone'
import {
  echeance, estAbandonne, estOuvert, messageRecontact, messageSage, lienWhatsapp,
  type Echeance, type GroupeEcheance,
} from '../lib/suivisEcheance'

// Page Suivi refaite le 2026-10-19 (Sophietall) : l'ancienne s'ouvrait sur « Aujourd'hui » et
// cachait tous les suivis en retard. Puis simplifiée le même jour (« très difficile à lire ») :
// un onglet par échéance, une ligne par patiente, une seule action visible — l'étape suivante.

const ONGLETS: { cle: GroupeEcheance; titre: string }[] = [
  { cle: 'retard', titre: 'En retard' },
  { cle: 'aujourdhui', titre: "Aujourd'hui" },
  { cle: 'avenir', titre: 'À venir' },
  { cle: 'sans_date', titre: 'Sans date' },
]

function dateCourte(iso: string | null | undefined): string {
  return iso ? format(parseISO(iso), 'd MMM', { locale: fr }) : '—'
}

// ── Où en est le suivi : 3 étapes (patiente contactée → dispo → sage) ────────

function Etapes({ suivi }: { suivi: Suivi }) {
  const sage = suivi.statut === 'attribue'
    ? { fait: true, texte: `Sage ${suivi.sf_assignee?.nom ?? ''}` }
    : suivi.rappel_prevu_le && suivi.sf_prevue
      ? { fait: true, texte: `Sage ${suivi.sf_prevue.nom} le ${dateCourte(suivi.rappel_prevu_le)}` }
      : { fait: false, texte: 'Sage' }
  const accord = !suivi.accord_demande_at
    ? null
    : suivi.accord_patiente === true
      ? { fait: true, texte: "D'accord pour le suivi" }
      : suivi.accord_reponse
        ? { fait: false, texte: `Accord à lire : « ${suivi.accord_reponse} »` }
        : { fait: false, texte: 'Accord demandé, pas de réponse' }
  const etapes = suivi.nouvelles_demandees_at
    ? [
        ...(accord ? [accord] : []),
        { fait: true, texte: `Nouvelles demandées par écrit ${dateCourte(suivi.nouvelles_demandees_at)}` },
        { fait: false, texte: 'Réponse' },
      ]
    : [
        ...(accord ? [accord] : []),
        { fait: !!suivi.patiente_relancee_at, texte: suivi.patiente_relancee_at ? `Message ${dateCourte(suivi.patiente_relancee_at)}` : 'Message' },
        { fait: !!suivi.patiente_disponible_at, texte: 'Dispo' },
        sage,
      ]
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-body text-scale-xs">
      {etapes.map((e, i) => (
        <span key={i} className="inline-flex items-center gap-1.5">
          {i > 0 && <span className="text-border">→</span>}
          <span className={e.fait ? 'text-success font-medium' : 'text-text-hint'}>{e.fait ? '✓' : '○'} {e.texte}</span>
        </span>
      ))}
    </div>
  )
}

// ── Pastille de gauche : le retard en gros ───────────────────────────────────

function Pastille({ ech }: { ech: Echeance }) {
  const [valeur, legende, style] =
    ech.groupe === 'retard' ? [`${ech.jours} j`, 'de retard', 'bg-error/10 text-error']
    : ech.groupe === 'aujourdhui' ? ['Auj.', '', 'bg-amber-100 text-amber-700']
    : ech.groupe === 'avenir' ? [ech.jours === 1 ? 'Demain' : `${ech.jours} j`, ech.jours === 1 ? '' : 'restants', 'bg-surface-soft text-text-secondary']
    : [`${ech.jours} j`, 'sans date', 'bg-surface-soft text-text-hint']
  return (
    <div className={`w-16 shrink-0 rounded-lg py-1.5 text-center ${style}`}>
      <div className="font-display font-bold text-scale-md leading-tight">{valeur}</div>
      {legende && <div className="font-body text-[11px] leading-tight">{legende}</div>}
    </div>
  )
}

// ── Bloc message (patiente ou sage) ──────────────────────────────────────────

const BOUTON = 'shrink-0 px-3 py-2 rounded-lg font-body font-medium text-scale-sm whitespace-nowrap disabled:opacity-50'

function BlocMessage({ titre, message, lien, onEnvoye, absent }: {
  titre: string; message: string; lien: string | null; onEnvoye?: () => void; absent?: string
}) {
  function copier() {
    navigator.clipboard
      .writeText(message)
      .then(() => toast.success('Message copié, collez-le dans WhatsApp.'))
      .catch(() => toast.error('Impossible de copier le message.'))
  }
  return (
    <div className="flex flex-col">
      <p className="mb-1 font-medium text-text-primary">{titre}</p>
      <p className="flex-1 whitespace-pre-line rounded-lg border border-border bg-surface-base p-3">{message}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {lien && (
          <a href={lien} target="_blank" rel="noreferrer" onClick={onEnvoye} className={`${BOUTON} bg-[#25D366] text-white hover:opacity-90`}>
            Ouvrir dans WhatsApp
          </a>
        )}
        <button type="button" onClick={copier} className={`${BOUTON} border border-border text-text-primary hover:bg-surface-base`}>Copier</button>
        {absent && <span className="text-scale-xs text-text-hint">{absent}</span>}
      </div>
    </div>
  )
}

function Echanges({ tel }: { tel: string }) {
  const { data: messages, isLoading } = useConversationPatiente(tel, true)
  const derniers = (messages ?? []).slice(-4)
  return (
    <div>
      <p className="mb-1 font-medium text-text-primary">Déjà échangé avec le bot WhatsApp</p>
      {isLoading ? (
        <p className="text-text-hint">Chargement…</p>
      ) : derniers.length === 0 ? (
        <p className="text-text-hint">Aucun échange avec le bot.</p>
      ) : (
        <div className="flex flex-col gap-1.5">
          {(messages?.length ?? 0) > derniers.length && <p className="text-scale-xs text-text-hint">… {messages!.length - derniers.length} messages plus anciens</p>}
          {derniers.map((m, i) => (
            <div key={i} className={`flex ${m.deBot ? 'justify-start' : 'justify-end'}`}>
              <p className={`max-w-[85%] whitespace-pre-line rounded-lg px-3 py-1.5 text-scale-xs line-clamp-4 ${m.deBot ? 'border border-border bg-surface-base' : 'bg-brand-primary text-white'}`}>
                {m.texte}
              </p>
            </div>
          ))}
        </div>
      )}
      <p className="mt-1 text-scale-xs text-text-hint">Les messages envoyés depuis le 05 85 ne sont pas visibles ici.</p>
    </div>
  )
}

// ── Ligne d'un suivi ─────────────────────────────────────────────────────────

function LigneSuivi({ suivi, ech, sfAll, ouverte, onBasculer, onAttribuer }: {
  suivi: Suivi; ech: Echeance; sfAll: SfDisponible[]; ouverte: boolean; onBasculer: () => void; onAttribuer: (s: Suivi) => void
}) {
  const { mutate: marquer, isPending } = useMarquerRecontact()
  const messagePatiente = messageRecontact(suivi)
  const lienPatiente = lienWhatsapp(suivi.tel, messagePatiente)

  // La sage à qui écrire : celle qui a le rappel, sinon celle réservée, sinon l'initiale.
  const sageCible = suivi.sf_assignee ?? suivi.sf_prevue ?? suivi.sf_initiale
  const contactSage = sfAll.find((sf) => sf.id === sageCible.id)?.contact ?? null
  const messagePourSage = messageSage(suivi, sageCible)
  const lienSage = contactSage ? lienWhatsapp(contactSage, messagePourSage) : null

  function patienteContactee() {
    if (!suivi.patiente_relancee_at) marquer({ suiviId: suivi.id, etape: 'message_envoye' })
  }

  // Toujours une action : l'étape suivante.
  const reserveAVenir = suivi.statut !== 'attribue' && !!suivi.rappel_prevu_le && ech.groupe === 'avenir'
  const action =
    suivi.statut === 'attribue' ? (
      lienSage
        ? <a href={lienSage} target="_blank" rel="noreferrer" className={`${BOUTON} border border-[#25D366] text-[#128C7E] hover:bg-green-50`}>Relancer la sage</a>
        : <button type="button" onClick={() => onAttribuer(suivi)} className={`${BOUTON} bg-brand-primary text-white hover:opacity-90`}>Réattribuer</button>
    ) : reserveAVenir ? (
      lienSage
        ? <a href={lienSage} target="_blank" rel="noreferrer" className={`${BOUTON} border border-border text-text-primary hover:bg-surface-soft`}>Prévenir la sage</a>
        : <button type="button" onClick={() => onAttribuer(suivi)} className={`${BOUTON} border border-border text-text-primary hover:bg-surface-soft`}>Modifier</button>
    ) : !suivi.patiente_relancee_at ? (
      <a href={lienPatiente} target="_blank" rel="noreferrer" onClick={patienteContactee} className={`${BOUTON} bg-[#25D366] text-white hover:opacity-90`}>Écrire à la patiente</a>
    ) : !suivi.patiente_disponible_at && !suivi.rappel_prevu_le ? (
      <button type="button" disabled={isPending} onClick={() => marquer({ suiviId: suivi.id, etape: 'patiente_disponible' })} className={`${BOUTON} border border-border text-text-primary hover:bg-surface-soft`}>Elle est dispo</button>
    ) : (
      <button type="button" onClick={() => onAttribuer(suivi)} className={`${BOUTON} bg-brand-primary text-white hover:opacity-90`}>Attribuer</button>
    )

  return (
    <li className="border-b border-border last:border-0">
      <div className="flex items-center gap-3 px-3 py-3 sm:px-4">
        <Pastille ech={ech} />
        <div className="min-w-0 flex-1">
          <button type="button" onClick={onBasculer} className="block w-full min-w-0 text-left" aria-expanded={ouverte}>
            <div className="font-display font-bold text-scale-base text-text-primary truncate">
              {formatTelAffichage(suivi.tel)}
              {numeroTelSuspect(suivi.tel) && <span className="ml-1 text-error" title="Numéro à vérifier">⚠️</span>}
            </div>
            <div className="font-body text-scale-sm text-text-secondary truncate">
              Demandé par la sage {suivi.sf_initiale.nom}{suivi.service ? ` · ${suivi.service}` : ''}
            </div>
            <Etapes suivi={suivi} />
          </button>
          <div className="mt-2 sm:hidden">{action}</div>
        </div>
        <div className="hidden sm:block">{action}</div>
        <button type="button" onClick={onBasculer} className="shrink-0 p-1 text-text-hint hover:text-brand-primary" aria-label={ouverte ? 'Masquer le détail' : 'Voir le détail'}>
          <span className={`inline-block transition-transform ${ouverte ? 'rotate-180' : ''}`}>▾</span>
        </button>
      </div>

      {ouverte && (
        <div className="mx-3 mb-3 rounded-lg bg-surface-soft p-3 sm:mx-4 space-y-4 font-body text-scale-sm text-text-secondary">
          <div>
            <p>Consultation du {dateCourte(suivi.date_consultation ?? suivi.created_at)} ({suivi.identifiant_consultation})</p>
            <p>{suivi.date_suivi_suggeree ? `Suivi demandé pour le ${dateCourte(suivi.date_suivi_suggeree)}` : 'Pas de date de suivi indiquée'}</p>
            {suivi.statut === 'attribue' && <p className="text-brand-primary">Envoyé à la sage {suivi.sf_assignee?.nom}, rappel pas encore fait.</p>}
            {suivi.notes_sf && <p className="mt-1 italic">« {suivi.notes_sf} »</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <BlocMessage titre="Message pour la patiente" message={messagePatiente} lien={lienPatiente} onEnvoye={patienteContactee} />
            <BlocMessage
              titre={`Message pour la sage ${sageCible.nom}`}
              message={messagePourSage}
              lien={lienSage}
              absent={contactSage ? undefined : 'Numéro de la sage non renseigné'}
            />
          </div>

          <Echanges tel={suivi.tel} />

          <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-2 text-scale-xs">
            {suivi.patiente_relancee_at && !suivi.patiente_disponible_at && (
              <button type="button" disabled={isPending} onClick={() => marquer({ suiviId: suivi.id, etape: 'patiente_disponible' })} className="text-success hover:underline">
                Elle est dispo
              </button>
            )}
            {suivi.patiente_relancee_at && (
              <button type="button" disabled={isPending} onClick={() => marquer({ suiviId: suivi.id, etape: 'message_envoye', annuler: true })} className="text-text-hint hover:underline">
                Annuler « message envoyé »
              </button>
            )}
            <button type="button" onClick={() => onAttribuer(suivi)} className="text-brand-primary hover:underline">
              {suivi.statut === 'attribue' ? 'Réattribuer ou annuler le suivi' : 'Attribuer, réserver ou annuler le suivi'}
            </button>
          </div>
        </div>
      )}
    </li>
  )
}

// ── Retours après orientation ────────────────────────────────────────────────

// Bilan par centre pour les partenaires (SSSU-SAJ et autres structures), partageable :
// chiffres seulement, jamais les mots des jeunes, petits effectifs masqués (moins de 3).
interface BilanCentre { allees: number; bienRecu: number; malRecu: number; reponses: number; sansReponse: number }

function bilanParCentre(retours: RetourOrientation[]): Map<string, BilanCentre> {
  const parCentre = new Map<string, BilanCentre>()
  for (const r of retours) {
    if (r.rendue !== true) continue
    const nom = r.centre_visite ?? r.centre
    const b = parCentre.get(nom) ?? { allees: 0, bienRecu: 0, malRecu: 0, reponses: 0, sansReponse: 0 }
    b.allees++
    if (r.bien_recu === true) b.bienRecu++
    if (r.bien_recu === false) b.malRecu++
    if (r.reponses_obtenues === true) b.reponses++
    if (r.reponses_obtenues === false) b.sansReponse++
    parCentre.set(nom, b)
  }
  return parCentre
}

function cleMois(iso: string) { return iso.slice(0, 7) }
function libelleMois(cle: string) {
  return format(parseISO(`${cle}-01`), 'MMMM yyyy', { locale: fr })
}

function RetoursOrientation() {
  const { data: tous = [] } = useRetoursOrientation()
  const [ouvert, setOuvert] = useState(false)
  const moisDispo = [...new Set(tous.map((r) => cleMois(r.relance_at)))].sort().reverse()
  const [mois, setMois] = useState<string>('')
  const { pathname } = useLocation()
  if (tous.length === 0) return null
  const retours = mois ? tous.filter((r) => cleMois(r.relance_at) === mois) : tous.filter((r) => Date.now() - Date.parse(r.relance_at) < 60 * 86400000)
  const allees = retours.filter((r) => r.rendue === true).length
  const repondues = retours.filter((r) => r.reponse !== null).length
  const parCentre = bilanParCentre(retours)
  return (
    <section className="mt-6">
      <button type="button" onClick={() => setOuvert((o) => !o)} className="font-display font-bold text-scale-base text-text-primary hover:text-brand-primary">
        {ouvert ? '▾' : '▸'} Après une orientation : la personne est-elle allée au centre ?
      </button>
      <p className="font-body text-scale-xs text-text-hint">
        Le bot pose la question 7 jours après la consultation · {repondues} réponse{repondues > 1 ? 's' : ''} sur {retours.length} · {allees} y {allees > 1 ? 'sont allés' : 'est allé'} · puis il demande si l'accueil s'est bien passé
      </p>
      {ouvert && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select value={mois} onChange={(e) => setMois(e.target.value)} className="rounded-md border border-border bg-surface-base px-2 py-1 font-body text-scale-sm">
            <option value="">60 derniers jours</option>
            {moisDispo.map((m) => <option key={m} value={m}>{libelleMois(m)}</option>)}
          </select>
          <Link to={pathname.startsWith('/admin') ? '/admin/bilan-centres' : '/coordination/bilan-centres'} className="rounded-md border border-brand-primary px-3 py-1 font-body text-scale-sm text-brand-primary hover:bg-brand-primary hover:text-white">
            📊 Bilan à présenter aux centres (PDF / Excel)
          </Link>
        </div>
      )}
      {ouvert && parCentre.size > 0 && (
        <div className="mt-2 overflow-x-auto rounded-lg border border-border bg-surface-base">
          <table className="w-full font-body text-scale-xs">
            <thead className="text-left text-text-hint">
              <tr><th className="px-3 py-2">Centre</th><th className="px-3 py-2">Y sont allés</th><th className="px-3 py-2">Bien reçus</th><th className="px-3 py-2">Ont eu des réponses</th></tr>
            </thead>
            <tbody className="divide-y divide-border text-text-primary">
              {[...parCentre.entries()].sort((a, b) => b[1].allees - a[1].allees).map(([nom, b]) => (
                <tr key={nom}>
                  <td className="px-3 py-2">{nom}</td>
                  <td className="px-3 py-2">{b.allees}</td>
                  <td className="px-3 py-2">{b.bienRecu}{b.malRecu > 0 && <span className="text-error"> · {b.malRecu} mal reçu{b.malRecu > 1 ? 's' : ''}</span>}</td>
                  <td className="px-3 py-2">{b.reponses}{b.sansReponse > 0 && <span className="text-error"> · {b.sansReponse} sans réponse</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {ouvert && (
        <ul className="mt-2 divide-y divide-border rounded-lg border border-border bg-surface-base font-body text-scale-sm">
          {retours.map((r) => (
            <li key={r.id} className="px-4 py-2">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="text-text-primary">{r.centre}</span>
                <span className={r.rendue === true ? 'text-success font-medium' : r.rendue === false ? 'text-error font-medium' : 'text-text-hint'}>
                  {r.reponse === null ? 'Pas encore répondu' : r.rendue === true ? '✓ Y est allé·e' : r.rendue === false ? '✗ Pas allé·e' : 'À lire'}
                </span>
              </div>
              <p className="text-scale-xs text-text-hint">{r.identifiant_consultation} · sage {r.sage} · question posée le {dateCourte(r.relance_at)}</p>
              {r.reponse && <p className="mt-1 italic text-text-secondary">« {r.reponse} »</p>}
              {r.experience && (
                <p className="mt-1 text-scale-xs text-text-secondary">
                  Au centre{r.centre_visite ? ` (${r.centre_visite})` : ''} :{' '}
                  {r.bien_recu === true ? '✓ bien reçu·e' : r.bien_recu === false ? '✗ mal reçu·e' : 'accueil ?'} ·{' '}
                  {r.reponses_obtenues === true ? '✓ a eu des réponses' : r.reponses_obtenues === false ? '✗ sans réponses' : 'réponses ?'}
                  <span className="italic"> — « {r.experience} »</span>
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export function SuiviPage() {
  const { data: suivis = [], isLoading } = useSuivis()
  const { sfAll } = useSfDisponibles()
  const [showSkeleton, setShowSkeleton] = useState(false)
  const [selectedSuivi, setSelectedSuivi] = useState<Suivi | null>(null)
  const [onglet, setOnglet] = useState<GroupeEcheance | null>(null)
  const [ouverte, setOuverte] = useState<string | null>(null)
  const [voirHistorique, setVoirHistorique] = useState(false)
  const [filtreSf, setFiltreSf] = useState('')

  useEffect(() => {
    if (!isLoading) { setShowSkeleton(false); return }
    const t = setTimeout(() => setShowSkeleton(true), 300)
    return () => clearTimeout(t)
  }, [isLoading])

  const { parGroupe, historique, abandonnes, sagesInitiales } = useMemo(() => {
    const maintenant = new Date()
    const parGroupe: Record<GroupeEcheance, { suivi: Suivi; ech: Echeance }[]> = { retard: [], aujourdhui: [], avenir: [], sans_date: [] }
    const historique: Suivi[] = []
    let abandonnes = 0
    const sages = new Map<string, string>()
    for (const s of suivis) {
      if (!estOuvert(s)) { historique.push(s); continue }
      if (estAbandonne(s)) { abandonnes++; continue }
      sages.set(s.sf_initiale.id, `${s.sf_initiale.nom} ${s.sf_initiale.prenom}`)
      if (filtreSf && s.sf_initiale.id !== filtreSf) continue
      const ech = echeance(s, maintenant)
      parGroupe[ech.groupe].push({ suivi: s, ech })
    }
    parGroupe.retard.sort((a, b) => b.ech.jours - a.ech.jours)
    parGroupe.aujourdhui.sort((a, b) => a.suivi.created_at.localeCompare(b.suivi.created_at))
    parGroupe.avenir.sort((a, b) => a.ech.jours - b.ech.jours)
    parGroupe.sans_date.sort((a, b) => b.ech.jours - a.ech.jours)
    historique.sort((a, b) => b.created_at.localeCompare(a.created_at))
    const sagesInitiales = [...sages.entries()].sort((a, b) => a[1].localeCompare(b[1]))
    return { parGroupe, historique, abandonnes, sagesInitiales }
  }, [suivis, filtreSf])

  // Onglet par défaut : le premier qui a des patientes (en retard d'abord).
  const ongletActif = onglet ?? ONGLETS.find((o) => parGroupe[o.cle].length > 0)?.cle ?? 'retard'
  const liste = parGroupe[ongletActif]
  const totalOuverts = ONGLETS.reduce((n, o) => n + parGroupe[o.cle].length, 0)

  return (
    <div data-testid="suivi-page" className="max-w-3xl">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h1 className="font-display font-bold text-scale-xl text-text-primary">Suivis</h1>
          <p className="font-body text-scale-sm text-text-secondary">Patientes que la sage-femme a demandé de revoir.</p>
        </div>
        {sagesInitiales.length > 1 && (
          <select
            value={filtreSf}
            onChange={(e) => setFiltreSf(e.target.value)}
            className="h-9 px-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-primary"
            aria-label="Filtrer par sage-femme qui a demandé le suivi"
          >
            <option value="">Toutes les sages-femmes</option>
            {sagesInitiales.map(([id, nom]) => <option key={id} value={id}>Sage {nom}</option>)}
          </select>
        )}
      </div>

      {showSkeleton ? (
        <div className="flex flex-col gap-2">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-16 rounded-lg" />)}
        </div>
      ) : isLoading ? null : totalOuverts === 0 ? (
        <EmptyState title="Aucun suivi à recontacter" description="Tous les suivis demandés par les sages-femmes ont été traités." />
      ) : (
        <>
          {/* Onglets */}
          <div className="flex gap-1 overflow-x-auto border-b border-border mb-2" role="tablist">
            {ONGLETS.map((o) => {
              const n = parGroupe[o.cle].length
              const actif = o.cle === ongletActif
              return (
                <button
                  key={o.cle}
                  type="button"
                  role="tab"
                  aria-selected={actif}
                  onClick={() => { setOnglet(o.cle); setOuverte(null) }}
                  className={`shrink-0 px-3 py-2 -mb-px border-b-2 font-body text-scale-sm whitespace-nowrap ${
                    actif ? 'border-brand-primary text-brand-primary font-bold' : 'border-transparent text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {o.titre}
                  <span className={`ml-1.5 inline-flex min-w-[1.5rem] justify-center rounded-full px-1.5 text-scale-xs font-bold ${
                    o.cle === 'retard' && n > 0 ? 'bg-error text-white' : 'bg-surface-soft text-text-secondary'
                  }`}>
                    {n}
                  </span>
                </button>
              )
            })}
          </div>

          {liste.length === 0 ? (
            <p className="py-8 text-center font-body text-scale-sm text-text-hint">Personne dans cet onglet.</p>
          ) : (
            <ul className="rounded-lg border border-border bg-surface-base">
              {liste.map(({ suivi, ech }) => (
                <LigneSuivi
                  key={suivi.id}
                  suivi={suivi}
                  ech={ech}
                  sfAll={sfAll}
                  ouverte={ouverte === suivi.id}
                  onBasculer={() => setOuverte((o) => (o === suivi.id ? null : suivi.id))}
                  onAttribuer={setSelectedSuivi}
                />
              ))}
            </ul>
          )}
        </>
      )}

      {!isLoading && (abandonnes > 0 || historique.length > 0) && (
        <div className="mt-4 font-body text-scale-xs text-text-hint space-y-2">
          {abandonnes > 0 && <p>{abandonnes} suivi{abandonnes > 1 ? 's' : ''} d'avant le 1er août ne {abandonnes > 1 ? 'sont' : 'est'} plus affiché{abandonnes > 1 ? 's' : ''}.</p>}
          {historique.length > 0 && (
            <>
              <button type="button" onClick={() => setVoirHistorique((v) => !v)} className="text-brand-primary hover:underline">
                {voirHistorique ? 'Masquer' : 'Voir'} les suivis faits ou annulés ({historique.length})
              </button>
              {voirHistorique && (
                <ul className="divide-y divide-border rounded-lg border border-border text-scale-sm">
                  {historique.map((s) => (
                    <li key={s.id} className="px-4 py-2 text-text-secondary">
                      <div className="flex flex-wrap justify-between gap-2">
                        <span>{formatTelAffichage(s.tel)} · sage {s.sf_initiale.nom}</span>
                        <span>
                          {s.accord_patiente === false
                            ? '❌ Ne souhaite pas de suivi'
                            : s.reponse_patiente
                            ? `✍️ Réponse écrite${s.reponse_patiente_at ? ` le ${dateCourte(s.reponse_patiente_at)}` : ''}`
                            : s.statut === 'realise' ? `Fait${s.sf_assignee ? ` par la sage ${s.sf_assignee.nom}` : ''}` : 'Annulé'}
                        </span>
                      </div>
                      {s.accord_patiente === false && s.accord_reponse && <p className="mt-1 italic text-text-primary">« {s.accord_reponse} »</p>}
                      {s.reponse_patiente && <p className="mt-1 italic text-text-primary">« {s.reponse_patiente} »</p>}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}

      <RetoursOrientation />

      <AttribuerSuiviPanel suivi={selectedSuivi} onClose={() => setSelectedSuivi(null)} sfAll={sfAll} />
    </div>
  )
}
