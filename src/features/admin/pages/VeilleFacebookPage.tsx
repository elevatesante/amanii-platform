import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { format, formatDistanceToNowStrict, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { Button, EmptyState, toast } from '@/components/ui'
import { useAuth } from '@/features/auth/hooks/useAuth'
import {
  usePostsVeille, useMajPostVeille, useGroupesVeille, useDerniereCollecte,
  useAjouterGroupeVeille, useBasculerGroupeVeille, chargerMotifsVeille,
  type PostVeille, type StatutPostVeille,
} from '@/features/admin/hooks/useVeilleFacebook'
import { VeilleDashboard } from '@/features/admin/components/VeilleDashboard'
import { exportToExcelFeuilles } from '@/lib/exportTable'

// Veille des groupes Facebook (Sophietall, 2026-09-24) : partagée entre admin et
// coordinatrice (même page sur les deux routes, comme WhatsappConversationsPage). Les
// posts arrivent déjà triés, avec une réponse proposée : on copie, on ouvre le post, on
// colle depuis son propre profil, puis on marque "Commenté".

type Onglet = 'a_commenter' | 'a_lire' | 'commente' | 'ignore'

const ONGLETS: { cle: Onglet; label: string }[] = [
  { cle: 'a_commenter', label: 'À commenter' },
  { cle: 'a_lire', label: 'À lire' },
  { cle: 'commente', label: 'Commentés' },
  { cle: 'ignore', label: 'Ignorés' },
]

// Au-delà, une prise en main est considérée comme abandonnée et la carte redevient libre.
const PRISE_VALIDE_MS = 30 * 60 * 1000

// Téléphone : 44 px de haut et 16 px de texte (en dessous, iPhone zoome au toucher du champ),
// pleine largeur pour qu'un long nom de groupe ne fasse pas déborder la page. Dès sm : tailles d'origine.
const champClasses =
  'h-11 sm:h-9 w-full sm:w-auto min-w-0 max-w-full px-3 rounded-lg border border-border bg-surface-base font-body text-base sm:text-scale-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary'

const ongletClasses = (actif: boolean) =>
  `shrink-0 h-11 sm:h-9 px-4 rounded-full font-body text-scale-base sm:text-scale-sm whitespace-nowrap transition-colors ${
    actif
      ? 'bg-brand-primary text-white'
      : 'bg-surface-base border border-border text-text-secondary hover:text-text-primary'
  }`

function ilYa(iso: string | null): string {
  if (!iso) return ''
  return `il y a ${formatDistanceToNowStrict(parseISO(iso), { locale: fr })}`
}

export function VeilleFacebookPage() {
  const { data: posts, isLoading } = usePostsVeille()
  const { role } = useAuth()
  const [searchParams] = useSearchParams()
  // Onglet coûts réservé à l'admin ; ouvert directement depuis la notification de budget.
  const [dashboard, setDashboard] = useState(role === 'admin' && searchParams.get('onglet') === 'dashboard')
  const [onglet, setOnglet] = useState<Onglet>('a_commenter')
  const [groupe, setGroupe] = useState('')
  const [categorie, setCategorie] = useState('')

  const compteurs = useMemo(() => {
    const c: Record<Onglet, number> = { a_commenter: 0, a_lire: 0, commente: 0, ignore: 0 }
    for (const p of posts ?? []) if (p.statut in c) c[p.statut as Onglet]++
    return c
  }, [posts])

  const groupesPresents = useMemo(
    () => [...new Set((posts ?? []).map((p) => p.groupeNom).filter((g): g is string => !!g))].sort(),
    [posts],
  )
  const categoriesPresentes = useMemo(
    () => [...new Set((posts ?? []).map((p) => p.categorie).filter((c): c is string => !!c))].sort(),
    [posts],
  )

  const affiches = (posts ?? []).filter(
    (p) =>
      p.statut === onglet &&
      (!groupe || p.groupeNom === groupe) &&
      (!categorie || p.categorie === categorie),
  )

  return (
    // -mx-2 : la mise en page laisse 24 px de marge sur téléphone, on revient à 16 px.
    <div className="flex flex-col gap-5 sm:gap-6 -mx-2 sm:mx-0 min-w-0">
      <div>
        <h1 className="font-display font-bold text-scale-lg text-text-primary mb-1">Veille Facebook</h1>
        <p className="font-body text-scale-base sm:text-scale-sm text-text-secondary">
          Les posts des groupes suivis où Amanii peut aider, avec une réponse prête à copier. Copie, ouvre le post, colle depuis ton profil, puis marque « Commenté ».
        </p>
        <EtatCollecte />
      </div>

      {/* Téléphone : onglets sur une ligne qui défile à l'intérieur, au lieu de 3 lignes de pastilles */}
      <div className="flex gap-2 overflow-x-auto -mx-4 px-4 pb-1 sm:mx-0 sm:px-0 sm:pb-0 sm:flex-wrap sm:overflow-visible" role="tablist">
        {ONGLETS.map(({ cle, label }) => (
          <button
            key={cle}
            role="tab"
            aria-selected={onglet === cle && !dashboard}
            onClick={() => { setOnglet(cle); setDashboard(false) }}
            className={ongletClasses(onglet === cle && !dashboard)}
          >
            {label} ({compteurs[cle]})
          </button>
        ))}
        {role === 'admin' && (
          <button
            role="tab"
            aria-selected={dashboard}
            onClick={() => setDashboard(true)}
            className={ongletClasses(dashboard)}
          >
            📊 Dashboard
          </button>
        )}
      </div>

      {dashboard ? <VeilleDashboard /> : (<>

      <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2">
        <select className={champClasses} value={groupe} onChange={(e) => setGroupe(e.target.value)} aria-label="Filtrer par groupe">
          <option value="">Tous les groupes</option>
          {groupesPresents.map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
        <select className={champClasses} value={categorie} onChange={(e) => setCategorie(e.target.value)} aria-label="Filtrer par sujet">
          <option value="">Tous les sujets</option>
          {categoriesPresentes.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <BoutonExportMotifs />
      </div>

      {isLoading ? (
        <p className="font-body text-scale-base sm:text-scale-sm text-text-secondary">Chargement…</p>
      ) : affiches.length === 0 ? (
        <EmptyState
          title={onglet === 'a_commenter' ? 'Rien à commenter pour le moment' : 'Aucun post ici'}
          description={onglet === 'a_commenter' ? 'Les nouveaux posts arrivent automatiquement toutes les heures, de 8 h à 22 h.' : undefined}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {affiches.map((p) => <CartePost key={p.id} post={p} />)}
        </div>
      )}

      <GestionGroupes />
      </>)}
    </div>
  )
}

const LIBELLES_STATUT: Partial<Record<StatutPostVeille, string>> = {
  a_commenter: 'À commenter',
  a_lire: 'À lire',
  commente: 'Commenté',
  ignore: 'Ignoré',
}

// Demandé par Sophietall le 2026-09-26 : extraire tous les motifs relevés pour voir de
// quoi parlent les femmes dans les groupes. Une feuille détaillée + une feuille de totaux.
function BoutonExportMotifs() {
  const [enCours, setEnCours] = useState(false)

  async function exporter() {
    setEnCours(true)
    try {
      const motifs = await chargerMotifsVeille()
      if (motifs.length === 0) {
        toast.error('Aucun motif à exporter pour le moment.')
        return
      }
      const totaux: Record<string, number> = {}
      for (const m of motifs) {
        const cle = m.categorie ?? 'Sans catégorie'
        totaux[cle] = (totaux[cle] ?? 0) + 1
      }
      exportToExcelFeuilles(
        [
          {
            nom: 'Motifs',
            headers: ['Date du post', 'Groupe', 'Motif', 'Résumé', 'Texte du post', 'Suivi', 'Lien'],
            rows: motifs.map((m) => [
              m.publieAt ? format(parseISO(m.publieAt), 'dd/MM/yyyy HH:mm') : '',
              m.groupeNom ?? '',
              m.categorie ?? '',
              m.resume ?? '',
              m.texte,
              LIBELLES_STATUT[m.statut] ?? m.statut,
              m.url,
            ]),
          },
          {
            nom: 'Totaux par motif',
            headers: ['Motif', 'Nombre de posts', '% du total'],
            rows: Object.entries(totaux)
              .sort(([, a], [, b]) => b - a)
              .map(([motif, n]) => [motif, n, `${Math.round((n / motifs.length) * 100)} %`]),
          },
        ],
        `amanii-veille-facebook-motifs-${format(new Date(), 'yyyy-MM-dd')}`,
      )
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "L'export a échoué.")
    } finally {
      setEnCours(false)
    }
  }

  return (
    <Button size="sm" variant="ghost" className="h-11 sm:h-9 sm:ml-auto" loading={enCours} onClick={exporter}>
      📥 Exporter les motifs (Excel)
    </Button>
  )
}

function EtatCollecte() {
  const { data: collecte } = useDerniereCollecte()
  const { data: groupes } = useGroupesVeille()
  const nbActifs = (groupes ?? []).filter((g) => g.actif).length

  let texte: string
  if (nbActifs === 0) texte = 'Aucun groupe suivi pour le moment : ajoute un groupe en bas de la page.'
  else if (!collecte) texte = `${nbActifs} groupe(s) suivi(s). La première collecte va démarrer.`
  else if (collecte.statut === 'en_cours') texte = `${nbActifs} groupe(s) suivi(s). Collecte en cours (lancée ${ilYa(collecte.lanceeAt)}).`
  else if (collecte.statut === 'echec') texte = `${nbActifs} groupe(s) suivi(s). ⚠️ La dernière collecte a échoué (${ilYa(collecte.lanceeAt)}), nouvel essai automatique.`
  else texte = `${nbActifs} groupe(s) suivi(s). Dernière collecte ${ilYa(collecte.termineeAt)} : ${collecte.nbPosts ?? 0} nouveau(x) post(s).`

  return <p className="font-body text-scale-sm sm:text-scale-xs text-text-hint mt-2">{texte}</p>
}

// Sur téléphone (< md), la carte complète était illisible (texte 13 px, 5 boutons serrés,
// zone de réponse étroite) : on affiche une carte résumé, et un appui ouvre le post en
// plein écran avec un bouton Retour. Sur ordinateur, la carte complète reste dans la liste.
function CartePost({ post }: { post: PostVeille }) {
  const { session } = useAuth()
  const maj = useMajPostVeille()
  const [version, setVersion] = useState<0 | 1>(0)
  const versions = [post.reponse ?? '', post.reponseAlternative ?? '']
  const [textes, setTextes] = useState(versions)
  const [texteOuvert, setTexteOuvert] = useState(post.statut === 'a_lire')
  const [pleinEcran, setPleinEcran] = useState(false)

  const priseParAutre =
    post.statut === 'a_commenter' &&
    post.prisParId !== null &&
    post.prisParId !== session?.user.id &&
    post.prisAt !== null &&
    Date.now() - parseISO(post.prisAt).getTime() < PRISE_VALIDE_MS

  function prendre() {
    if (post.statut === 'a_commenter' && post.prisParId !== session?.user.id) {
      maj.mutate({ id: post.id, action: 'prendre' })
    }
  }

  async function copier() {
    try {
      await navigator.clipboard.writeText(textes[version])
      toast.success('Réponse copiée')
      prendre()
    } catch {
      toast.error('Copie impossible : sélectionne le texte et copie-le à la main.')
    }
  }

  function traiter(action: 'commente' | 'ignore' | 'remettre') {
    maj.mutate({ id: post.id, action })
    setPleinEcran(false)
  }

  const props: ContenuPostProps = {
    post, versions, textes, setTextes, version, setVersion, texteOuvert, setTexteOuvert,
    priseParAutre, prendre, copier, traiter,
  }

  return (
    <>
      {/* Ordinateur : carte complète, inchangée */}
      <div className={`hidden md:flex bg-surface-base border border-border rounded-lg shadow-level-1 p-4 flex-col gap-3 ${priseParAutre ? 'opacity-60' : ''}`}>
        <ContenuPost {...props} pleinEcran={false} />
      </div>

      {/* Téléphone : carte résumé, un appui ouvre le post en plein écran */}
      <button
        type="button"
        onClick={() => setPleinEcran(true)}
        className={`md:hidden w-full min-w-0 text-left bg-surface-base border border-border rounded-lg shadow-level-1 p-4 flex flex-col gap-2 active:bg-surface-soft ${priseParAutre ? 'opacity-60' : ''}`}
      >
        <EntetePost post={post} priseParAutre={priseParAutre} />
        {post.resume && (
          <p className="font-body font-medium text-scale-base text-text-primary break-words">{post.resume}</p>
        )}
        {post.texte && (
          <p className="font-body text-scale-base text-text-secondary line-clamp-3 break-words">{post.texte}</p>
        )}
        <span className="self-end inline-flex items-center min-h-11 font-body font-medium text-scale-base text-brand-primary">
          {post.statut === 'a_commenter' ? 'Lire et répondre ›' : 'Lire le post ›'}
        </span>
      </button>

      {pleinEcran && (
        <PostPleinEcran titre={post.groupeNom ?? 'Post Facebook'} onFermer={() => setPleinEcran(false)}>
          <ContenuPost {...props} pleinEcran />
        </PostPleinEcran>
      )}
    </>
  )
}

function EntetePost({ post, priseParAutre }: { post: PostVeille; priseParAutre: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        {post.categorie && (
          <span className="inline-flex px-2 py-0.5 rounded-full bg-brand-primary/10 text-brand-primary font-body text-scale-sm md:text-scale-xs font-bold">
            {post.categorie}
          </span>
        )}
        <span className="font-body text-scale-sm md:text-scale-xs text-text-hint break-words min-w-0">
          {post.groupeNom ?? 'Groupe'} · {ilYa(post.publieAt)}
          {post.nbCommentaires !== null && ` · ${post.nbCommentaires} commentaire(s) au relevé`}
        </span>
      </div>
      {priseParAutre && (
        <span className="font-body text-scale-sm md:text-scale-xs text-warning font-bold">
          Prise par {post.prisParPrenom ?? 'une collègue'} {ilYa(post.prisAt)}
        </span>
      )}
      {(post.statut === 'commente' || post.statut === 'ignore') && (
        <span className="font-body text-scale-sm md:text-scale-xs text-text-hint">
          {post.statut === 'commente' ? 'Commenté' : 'Ignoré'} par {post.traiteParPrenom ?? '—'} {ilYa(post.traiteAt)}
        </span>
      )}
    </div>
  )
}

function PostPleinEcran({ titre, onFermer, children }: { titre: string; onFermer: () => void; children: React.ReactNode }) {
  const retourRef = useRef<HTMLButtonElement>(null)
  // Ref : sans ça, chaque frappe dans la réponse relancerait l'effet et remettrait le focus sur Retour.
  const fermerRef = useRef(onFermer)
  fermerRef.current = onFermer

  useEffect(() => {
    retourRef.current?.focus()
    function surTouche(e: KeyboardEvent) {
      if (e.key === 'Escape') fermerRef.current()
    }
    document.addEventListener('keydown', surTouche)
    // La page derrière ne doit pas défiler pendant la lecture.
    const overflowAvant = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', surTouche)
      document.body.style.overflow = overflowAvant
    }
  }, [])

  return (
    <div
      className="md:hidden fixed inset-0 z-40 flex flex-col bg-surface-base"
      role="dialog"
      aria-modal="true"
      aria-label={`Post : ${titre}`}
    >
      <div className="flex items-center gap-1 h-14 px-2 border-b border-border shrink-0">
        <button
          ref={retourRef}
          type="button"
          onClick={onFermer}
          className="inline-flex items-center gap-1 h-11 px-2 rounded-full font-body font-medium text-scale-base text-brand-primary hover:bg-surface-lavender"
        >
          <span aria-hidden="true" className="text-scale-lg leading-none">‹</span> Retour
        </button>
        <p className="flex-1 min-w-0 truncate font-display font-bold text-scale-md text-text-primary">{titre}</p>
      </div>
      <div
        className="flex-1 overflow-y-auto overscroll-contain px-4 pt-4 flex flex-col gap-4"
        style={{ paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom, 0px))' }}
      >
        {children}
      </div>
    </div>
  )
}

interface ContenuPostProps {
  post: PostVeille
  versions: string[]
  textes: string[]
  setTextes: React.Dispatch<React.SetStateAction<string[]>>
  version: 0 | 1
  setVersion: React.Dispatch<React.SetStateAction<0 | 1>>
  texteOuvert: boolean
  setTexteOuvert: React.Dispatch<React.SetStateAction<boolean>>
  priseParAutre: boolean
  prendre: () => void
  copier: () => void
  traiter: (action: 'commente' | 'ignore' | 'remettre') => void
}

function ContenuPost({
  post, versions, textes, setTextes, version, setVersion, texteOuvert, setTexteOuvert,
  priseParAutre, prendre, copier, traiter, pleinEcran,
}: ContenuPostProps & { pleinEcran: boolean }) {
  const aReponse = post.statut !== 'a_lire' && !!versions[0]
  // Plein écran (téléphone) : texte 15 px et boutons de 44 px ; carte (ordinateur) : tailles d'origine.
  const taille = pleinEcran ? 'md' : 'sm'
  const lienClasses = pleinEcran
    ? 'inline-flex items-center justify-center h-11 px-4 rounded-full border border-border font-body font-medium text-scale-base text-text-primary hover:bg-surface-soft'
    : 'inline-flex items-center h-8 px-3 rounded-lg border border-border font-body text-scale-sm text-text-primary hover:bg-surface-soft'

  return (
    <>
      <EntetePost post={post} priseParAutre={priseParAutre} />

      {post.resume && (
        <p className={`font-body font-medium text-text-primary break-words ${pleinEcran ? 'text-scale-md' : 'text-scale-sm'}`}>{post.resume}</p>
      )}

      {pleinEcran ? (
        // Sur téléphone, le post est toujours affiché en entier : c'est ce qu'on vient lire.
        <div className="flex flex-col gap-1">
          <span className="font-body text-scale-sm text-text-hint">Le post</span>
          <p className="p-3 rounded-lg bg-surface-soft font-body text-scale-base leading-relaxed text-text-primary whitespace-pre-wrap break-words">
            {post.texte}
          </p>
        </div>
      ) : (
        <div>
          <button
            onClick={() => setTexteOuvert((o) => !o)}
            className="font-body text-scale-xs text-brand-primary underline"
          >
            {texteOuvert ? 'Masquer le post' : 'Voir le post complet'}
          </button>
          {texteOuvert && (
            <p className="mt-2 p-3 rounded-lg bg-surface-soft font-body text-scale-sm text-text-secondary whitespace-pre-wrap break-words">
              {post.texte}
            </p>
          )}
        </div>
      )}

      {aReponse && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            <span className={`font-body text-text-hint ${pleinEcran ? 'text-scale-sm' : 'text-scale-xs'}`}>
              Réponse proposée (version {version + 1}/2, modifiable)
            </span>
            {versions[1] && (
              <button
                onClick={() => setVersion((v) => (v === 0 ? 1 : 0))}
                className={`font-body text-brand-primary underline ${pleinEcran ? 'inline-flex items-center min-h-11 text-scale-base' : 'text-scale-xs'}`}
              >
                🔄 Autre version
              </button>
            )}
          </div>
          <textarea
            className={`w-full p-3 rounded-lg border border-border bg-surface-base font-body text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary ${
              // 16 px sur téléphone : en dessous, iPhone zoome la page au toucher du champ.
              pleinEcran ? 'min-h-48 text-base leading-relaxed' : 'min-h-24 text-scale-sm'
            }`}
            value={textes[version]}
            onChange={(e) => setTextes((t) => (version === 0 ? [e.target.value, t[1]] : [t[0], e.target.value]))}
            aria-label="Réponse à copier"
          />
          {textes[version].includes('@Amanii') && (
            <p className={`font-body text-text-hint ${pleinEcran ? 'text-scale-sm' : 'text-scale-xs'}`}>
              Pour taguer la page : après avoir collé, efface « @Amanii », retape « @Ama » et choisis la page Amanii dans la liste.
            </p>
          )}
        </div>
      )}

      <div className={pleinEcran ? 'flex flex-col gap-2' : 'flex flex-wrap gap-2'}>
        {aReponse && (
          <Button size={taille} fullWidth={pleinEcran} onClick={copier}>📋 Copier</Button>
        )}
        <a
          href={post.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={prendre}
          className={lienClasses}
        >
          ↗️ Ouvrir le post
        </a>
        {(post.statut === 'a_commenter' || post.statut === 'a_lire') && (
          <div className={pleinEcran ? 'grid grid-cols-2 gap-2' : 'contents'}>
            <Button size={taille} fullWidth={pleinEcran} variant="success" onClick={() => traiter('commente')}>
              ✅ Commenté
            </Button>
            <Button size={taille} fullWidth={pleinEcran} variant={pleinEcran ? 'secondary' : 'ghost'} onClick={() => traiter('ignore')}>
              Ignorer
            </Button>
          </div>
        )}
        {(post.statut === 'commente' || post.statut === 'ignore') && (
          <Button size={taille} fullWidth={pleinEcran} variant={pleinEcran ? 'secondary' : 'ghost'} onClick={() => traiter('remettre')}>
            Remettre à commenter
          </Button>
        )}
      </div>
    </>
  )
}

function GestionGroupes() {
  const { data: groupes } = useGroupesVeille()
  const ajouter = useAjouterGroupeVeille()
  const basculer = useBasculerGroupeVeille()
  const [ouvert, setOuvert] = useState(false)
  const [nom, setNom] = useState('')
  const [url, setUrl] = useState('')

  const urlValide = /facebook\.com\/groups\/[^/?#\s]+/i.test(url)

  function valider(e: React.FormEvent) {
    e.preventDefault()
    if (!nom.trim() || !urlValide) return
    ajouter.mutate(
      { nom: nom.trim(), url: url.trim() },
      { onSuccess: () => { setNom(''); setUrl('') } },
    )
  }

  return (
    <div className="border-t border-border pt-4">
      <button onClick={() => setOuvert((o) => !o)} className="min-h-11 text-left font-display font-bold text-scale-md text-text-primary">
        {ouvert ? '▾' : '▸'} Groupes suivis ({(groupes ?? []).filter((g) => g.actif).length})
      </button>

      {ouvert && (
        <div className="mt-3 flex flex-col gap-4">
          <ul className="flex flex-col gap-2">
            {(groupes ?? []).map((g) => (
              <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-border bg-surface-base">
                <div className="min-w-0">
                  <p className={`font-body text-scale-base sm:text-scale-sm break-words ${g.actif ? 'text-text-primary' : 'text-text-hint line-through'}`}>{g.nom}</p>
                  <a href={g.url} target="_blank" rel="noopener noreferrer" className="font-body text-scale-sm sm:text-scale-xs text-text-hint break-all underline">
                    {g.url}
                  </a>
                </div>
                <Button size="sm" variant="ghost" className="h-11 sm:h-9" onClick={() => basculer.mutate({ id: g.id, actif: !g.actif })}>
                  {g.actif ? 'Arrêter de suivre' : 'Suivre à nouveau'}
                </Button>
              </li>
            ))}
          </ul>

          <form onSubmit={valider} className="flex flex-col gap-2 p-3 rounded-lg bg-surface-soft">
            <p className="font-body font-medium text-scale-sm text-text-primary">Ajouter un groupe</p>
            <p className="font-body text-scale-sm sm:text-scale-xs text-text-secondary">
              Le groupe doit être public. Ouvre-le dans ton navigateur et copie l'adresse en haut de la page : elle doit contenir « facebook.com/groups/ ».
            </p>
            <input className={champClasses} placeholder="Nom du groupe" value={nom} onChange={(e) => setNom(e.target.value)} aria-label="Nom du groupe" />
            <input className={champClasses} placeholder="https://www.facebook.com/groups/…" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Adresse du groupe" />
            {url && !urlValide && (
              <p className="font-body text-scale-sm sm:text-scale-xs text-error">
                Cette adresse ne contient pas « facebook.com/groups/ ». Les liens de partage (« /share/g/… ») ne marchent pas : ouvre le groupe et copie l'adresse du navigateur.
              </p>
            )}
            <Button type="submit" size="sm" className="h-11 sm:h-9" loading={ajouter.isPending} disabled={!nom.trim() || !urlValide}>
              Ajouter
            </Button>
          </form>
        </div>
      )}
    </div>
  )
}
