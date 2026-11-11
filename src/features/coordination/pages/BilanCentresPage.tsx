import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { format, parseISO, subMonths, startOfMonth, endOfMonth } from 'date-fns'
import { fr } from 'date-fns/locale'
import { EmptyState, Skeleton } from '@/components/ui'
import { supabase } from '@/lib/supabase'
import { exportToExcelFeuilles } from '@/lib/exportTable'

// Bilan de partenariat par centre de santé (Sophietall, 2026-11-03) : document sérieux à
// présenter aux centres (SSSU-SAJ et autres structures) et à leurs parties prenantes —
// combien de jeunes Amanii leur a orientés, combien y sont allés, comment ils ont été reçus.
// Données anonymes et agrégées uniquement : jamais de mots, de numéro ni d'identifiant ; les
// détails sont masqués quand l'effectif est trop faible pour garantir l'anonymat.

const SEUIL_ANONYMAT = 3
const VIOLET = '#ab1d79'
const VIOLET_CLAIR = '#e9b6d5'
const VERT = '#2e8b57'
const GRIS = '#c9c4cc'

interface Orientation {
  date: string
  centres: string[]
  centreVisite: string | null
  questionPosee: boolean
  repondu: boolean
  allee: boolean | null
  bienRecu: boolean | null
  reponses: boolean | null
  motifs: string[]
  age: number | null
  sexe: string | null
}

function useOrientations() {
  return useQuery({
    queryKey: ['bilan-centres'] as const,
    queryFn: async (): Promise<Orientation[]> => {
      const depuis = subMonths(new Date(), 24).toISOString()
      const { data, error } = await supabase
        .from('rapports_conseil')
        .select('heure_completion, centres_orientes, orientation_relance_at, orientation_reponse, orientation_rendue, orientation_centre_visite, orientation_bien_recu, orientation_reponses_obtenues, motifs, age, sexe')
        .not('centres_orientes', 'is', null)
        .gte('heure_completion', depuis)
      if (error) throw error
      return (data ?? [])
        .map((r) => ({
          date: r.heure_completion as string,
          centres: ((r.centres_orientes as { nom?: string }[] | null) ?? []).map((c) => c.nom?.trim() ?? '').filter(Boolean),
          centreVisite: r.orientation_centre_visite as string | null,
          questionPosee: r.orientation_relance_at !== null,
          repondu: r.orientation_reponse !== null,
          allee: r.orientation_rendue as boolean | null,
          bienRecu: r.orientation_bien_recu as boolean | null,
          reponses: r.orientation_reponses_obtenues as boolean | null,
          motifs: (r.motifs as string[] | null) ?? [],
          age: r.age as number | null,
          sexe: r.sexe as string | null,
        }))
        .filter((o) => o.centres.length > 0)
    },
    retry: 0,
  })
}

// Centre auquel rattacher une visite : celui que la personne a nommé, sinon le premier conseillé.
function centreDeVisite(o: Orientation) {
  return o.centreVisite ?? o.centres[0]
}

interface Chiffres {
  orientes: number
  questionPosee: number
  repondu: number
  allees: number
  pasAllees: number
  bienRecu: number
  malRecu: number
  reponses: number
  sansReponses: number
}

function calculer(orientations: Orientation[], centre: string | null): Chiffres {
  const c: Chiffres = { orientes: 0, questionPosee: 0, repondu: 0, allees: 0, pasAllees: 0, bienRecu: 0, malRecu: 0, reponses: 0, sansReponses: 0 }
  for (const o of orientations) {
    if (centre && !o.centres.includes(centre)) continue
    c.orientes++
    if (o.questionPosee) c.questionPosee++
    if (o.repondu) c.repondu++
    if (o.allee === false) c.pasAllees++
    if (o.allee === true && (!centre || centreDeVisite(o) === centre)) {
      c.allees++
      if (o.bienRecu === true) c.bienRecu++
      if (o.bienRecu === false) c.malRecu++
      if (o.reponses === true) c.reponses++
      if (o.reponses === false) c.sansReponses++
    }
  }
  return c
}

function pct(n: number, sur: number) {
  return sur > 0 ? `${Math.round((100 * n) / sur)} %` : '—'
}

// ─── Graphiques (SVG, s'impriment proprement en PDF) ─────────────────────────────────────

function BarresHorizontales({ lignes, couleur = VIOLET }: { lignes: { libelle: string; valeur: number; note?: string }[]; couleur?: string }) {
  const max = Math.max(1, ...lignes.map((l) => l.valeur))
  const h = 30
  return (
    <svg viewBox={`0 0 600 ${lignes.length * h}`} className="w-full" role="img">
      {lignes.map((l, i) => (
        <g key={l.libelle} transform={`translate(0 ${i * h})`}>
          <text x="0" y={h / 2 + 4} fontSize="12" fill="#3d3640">{l.libelle}</text>
          <rect x="230" y="6" width={Math.max(2, (300 * l.valeur) / max)} height={h - 12} rx="3" fill={couleur} />
          <text x={236 + (300 * l.valeur) / max} y={h / 2 + 4} fontSize="12" fontWeight="bold" fill="#3d3640">
            {l.valeur}{l.note ? `  ${l.note}` : ''}
          </text>
        </g>
      ))}
    </svg>
  )
}

function BarresMensuelles({ mois }: { mois: { libelle: string; orientes: number; allees: number }[] }) {
  const max = Math.max(1, ...mois.map((m) => m.orientes))
  const largeur = 600
  const hauteur = 200
  const pas = largeur / mois.length
  const b = Math.min(28, pas / 3)
  return (
    <svg viewBox={`0 0 ${largeur} ${hauteur + 40}`} className="w-full" role="img">
      <line x1="0" y1={hauteur} x2={largeur} y2={hauteur} stroke={GRIS} />
      {mois.map((m, i) => {
        const x = i * pas + pas / 2
        const h1 = (hauteur - 20) * (m.orientes / max)
        const h2 = (hauteur - 20) * (m.allees / max)
        return (
          <g key={m.libelle}>
            <rect x={x - b - 1} y={hauteur - h1} width={b} height={h1} fill={VIOLET_CLAIR} rx="2" />
            <rect x={x + 1} y={hauteur - h2} width={b} height={h2} fill={VIOLET} rx="2" />
            {m.orientes > 0 && <text x={x - b / 2 - 1} y={hauteur - h1 - 4} fontSize="11" textAnchor="middle" fill="#3d3640">{m.orientes}</text>}
            {m.allees > 0 && <text x={x + b / 2 + 1} y={hauteur - h2 - 4} fontSize="11" textAnchor="middle" fill="#3d3640">{m.allees}</text>}
            <text x={x} y={hauteur + 18} fontSize="11" textAnchor="middle" fill="#6b6370">{m.libelle}</text>
          </g>
        )
      })}
      <rect x="0" y={hauteur + 28} width="10" height="10" fill={VIOLET_CLAIR} />
      <text x="15" y={hauteur + 37} fontSize="11" fill="#3d3640">Jeunes orientés</text>
      <rect x="130" y={hauteur + 28} width="10" height="10" fill={VIOLET} />
      <text x="145" y={hauteur + 37} fontSize="11" fill="#3d3640">Se sont rendus au centre</text>
    </svg>
  )
}

function Anneau({ oui, non, libelleOui, libelleNon }: { oui: number; non: number; libelleOui: string; libelleNon: string }) {
  const total = oui + non
  const r = 52
  const tour = 2 * Math.PI * r
  const part = total > 0 ? oui / total : 0
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 140 140" className="h-32 w-32 shrink-0" role="img">
        <circle cx="70" cy="70" r={r} fill="none" stroke={GRIS} strokeWidth="18" />
        <circle cx="70" cy="70" r={r} fill="none" stroke={VERT} strokeWidth="18" strokeDasharray={`${part * tour} ${tour}`} transform="rotate(-90 70 70)" />
        <text x="70" y="77" textAnchor="middle" fontSize="22" fontWeight="bold" fill="#3d3640">{total > 0 ? `${Math.round(part * 100)}%` : '—'}</text>
      </svg>
      <div className="font-body text-scale-sm">
        <p><span className="mr-2 inline-block h-3 w-3 rounded-sm" style={{ background: VERT }} />{libelleOui} : <b>{oui}</b></p>
        <p><span className="mr-2 inline-block h-3 w-3 rounded-sm" style={{ background: GRIS }} />{libelleNon} : <b>{non}</b></p>
      </div>
    </div>
  )
}

function Section({ titre, children, note }: { titre: string; children: React.ReactNode; note?: string }) {
  return (
    <section className="bilan-section mt-8">
      <h2 className="mb-1 font-display font-bold text-scale-base text-text-primary">{titre}</h2>
      {note && <p className="mb-3 font-body text-scale-xs text-text-hint">{note}</p>}
      {children}
    </section>
  )
}

function Tuile({ valeur, libelle, detail }: { valeur: string | number; libelle: string; detail?: string }) {
  return (
    <div className="rounded-lg border border-border px-4 py-3">
      <p className="font-display font-bold text-2xl" style={{ color: VIOLET }}>{valeur}</p>
      <p className="font-body text-scale-sm text-text-primary">{libelle}</p>
      {detail && <p className="font-body text-scale-xs text-text-hint">{detail}</p>}
    </div>
  )
}

// ─── Page ────────────────────────────────────────────────────────────────────────────────

type Periode = { cle: string; libelle: string; debut: Date; fin: Date }

function periodesDisponibles(): Periode[] {
  const maintenant = new Date()
  const mois: Periode[] = Array.from({ length: 12 }, (_, i) => {
    const d = subMonths(maintenant, i)
    return { cle: format(d, 'yyyy-MM'), libelle: format(d, 'MMMM yyyy', { locale: fr }), debut: startOfMonth(d), fin: endOfMonth(d) }
  })
  return [
    ...mois,
    { cle: '3m', libelle: '3 derniers mois', debut: startOfMonth(subMonths(maintenant, 2)), fin: endOfMonth(maintenant) },
    { cle: '6m', libelle: '6 derniers mois', debut: startOfMonth(subMonths(maintenant, 5)), fin: endOfMonth(maintenant) },
    { cle: '12m', libelle: '12 derniers mois', debut: startOfMonth(subMonths(maintenant, 11)), fin: endOfMonth(maintenant) },
  ]
}

export function BilanCentresPage() {
  const { data: toutes = [], isLoading } = useOrientations()
  const periodes = useMemo(periodesDisponibles, [])
  const [clePeriode, setClePeriode] = useState(periodes[1].cle) // par défaut : le mois dernier
  const [centre, setCentre] = useState<string>('')
  const periode = periodes.find((p) => p.cle === clePeriode) ?? periodes[1]

  const dansPeriode = toutes.filter((o) => {
    const d = parseISO(o.date)
    return d >= periode.debut && d <= periode.fin
  })
  const centres = useMemo(() => {
    const n = new Map<string, number>()
    for (const o of toutes) for (const c of o.centres) n.set(c, (n.get(c) ?? 0) + 1)
    return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([nom]) => nom)
  }, [toutes])

  const c = calculer(dansPeriode, centre || null)
  const concernes = dansPeriode.filter((o) => !centre || o.centres.includes(centre))
  const tropPeu = c.orientes < SEUIL_ANONYMAT

  const evolution = Array.from({ length: 6 }, (_, i) => {
    const d = subMonths(periode.fin, 5 - i)
    const debut = startOfMonth(d)
    const fin = endOfMonth(d)
    const duMois = toutes.filter((o) => { const x = parseISO(o.date); return x >= debut && x <= fin })
    const cm = calculer(duMois, centre || null)
    return { libelle: format(d, 'MMM yy', { locale: fr }), orientes: cm.orientes, allees: cm.allees }
  })

  const motifs = (() => {
    const n = new Map<string, number>()
    for (const o of concernes) for (const m of o.motifs) n.set(m, (n.get(m) ?? 0) + 1)
    return [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([libelle, valeur]) => ({ libelle, valeur }))
  })()

  const tranches = [
    { libelle: 'Moins de 15 ans', min: 0, max: 14 },
    { libelle: '15 – 19 ans', min: 15, max: 19 },
    { libelle: '20 – 24 ans', min: 20, max: 24 },
    { libelle: '25 – 29 ans', min: 25, max: 29 },
    { libelle: '30 ans et plus', min: 30, max: 200 },
  ].map((t) => ({ libelle: t.libelle, valeur: concernes.filter((o) => o.age !== null && o.age >= t.min && o.age <= t.max).length }))
  const filles = concernes.filter((o) => o.sexe === 'Féminin').length
  const garcons = concernes.filter((o) => o.sexe === 'Masculin').length

  // Vue d'ensemble : un tableau par centre (quand aucun centre n'est choisi).
  const parCentre = centres
    .map((nom) => ({ nom, ...calculer(dansPeriode, nom) }))
    .filter((x) => x.orientes > 0)

  const titreCentre = centre || 'Ensemble des centres partenaires'
  const nomFichier = `Bilan Amanii - ${centre || 'tous les centres'} - ${periode.libelle}`.replace(/[\\/:*?"<>|]/g, '-')

  const exporterExcel = () => {
    const masque = (n: number) => (tropPeu ? 'masqué' : n)
    exportToExcelFeuilles(
      [
        {
          nom: 'Synthèse',
          headers: ['Indicateur', 'Valeur'],
          rows: [
            ['Centre', titreCentre],
            ['Période', periode.libelle],
            ['Jeunes orientés vers le centre par une sage-femme Amanii', c.orientes],
            ['Jeunes à qui la question « es-tu allé·e au centre ? » a été posée', c.questionPosee],
            ['Ont répondu', c.repondu],
            ['Se sont rendus au centre', masque(c.allees)],
            ['Ne s\'y sont pas rendus', masque(c.pasAllees)],
            ['Se disent bien accueillis', masque(c.bienRecu)],
            ['Se disent mal accueillis', masque(c.malRecu)],
            ['Ont eu des réponses à leurs questions', masque(c.reponses)],
            ['N\'ont pas eu de réponses', masque(c.sansReponses)],
          ],
        },
        { nom: 'Évolution mensuelle', headers: ['Mois', 'Jeunes orientés', 'Se sont rendus au centre'], rows: evolution.map((m) => [m.libelle, m.orientes, m.allees]) },
        ...(tropPeu ? [] : [
          { nom: 'Motifs', headers: ['Motif de consultation', 'Nombre de jeunes'], rows: motifs.map((m) => [m.libelle, m.valeur]) },
          { nom: 'Profil', headers: ['Catégorie', 'Nombre de jeunes'], rows: [...tranches.map((t) => [t.libelle, t.valeur] as (string | number)[]), ['Filles', filles], ['Garçons', garcons]] },
        ]),
        ...(!centre ? [{
          nom: 'Par centre',
          headers: ['Centre', 'Jeunes orientés', 'Se sont rendus', 'Bien accueillis', 'Mal accueillis', 'Ont eu des réponses', 'Sans réponses'],
          rows: parCentre.map((x) => x.orientes < SEUIL_ANONYMAT
            ? [x.nom, x.orientes, 'masqué', 'masqué', 'masqué', 'masqué', 'masqué']
            : [x.nom, x.orientes, x.allees, x.bienRecu, x.malRecu, x.reponses, x.sansReponses]),
        }] : []),
      ],
      nomFichier,
    )
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #bilan-centre, #bilan-centre * { visibility: visible; }
          #bilan-centre { position: absolute; left: 0; top: 0; width: 100%; padding: 0 12mm; }
          .bilan-section { break-inside: avoid; }
          @page { size: A4; margin: 14mm 0; }
        }
      `}</style>

      <div className="mb-6 print:hidden">
        <h1 className="font-display font-bold text-scale-lg text-text-primary">Bilan des centres partenaires</h1>
        <p className="font-body text-scale-sm text-text-secondary">
          Un document à présenter aux centres de santé (SSSU-SAJ et autres structures) : les jeunes que les sages-femmes Amanii leur ont orientés, et ce qu'ils disent de leur accueil. Données anonymes.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select value={centre} onChange={(e) => setCentre(e.target.value)} className="rounded-md border border-border bg-surface-base px-2 py-1.5 font-body text-scale-sm">
            <option value="">Tous les centres (vue d'ensemble)</option>
            {centres.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
          <select value={clePeriode} onChange={(e) => setClePeriode(e.target.value)} className="rounded-md border border-border bg-surface-base px-2 py-1.5 font-body text-scale-sm">
            {periodes.map((p) => <option key={p.cle} value={p.cle}>{p.libelle}</option>)}
          </select>
          <button type="button" onClick={() => window.print()} className="rounded-md px-3 py-1.5 font-body text-scale-sm font-medium text-white" style={{ background: VIOLET }}>
            📄 Télécharger en PDF
          </button>
          <button type="button" onClick={exporterExcel} className="rounded-md border px-3 py-1.5 font-body text-scale-sm font-medium" style={{ borderColor: VIOLET, color: VIOLET }}>
            📊 Télécharger en Excel
          </button>
        </div>
        <p className="mt-1 font-body text-scale-xs text-text-hint">PDF : dans la fenêtre d'impression, choisissez « Enregistrer au format PDF ».</p>
      </div>

      {isLoading ? (
        <Skeleton className="h-96 rounded-lg" />
      ) : toutes.length === 0 ? (
        <EmptyState title="Pas encore d'orientation" description="Le bilan se remplira dès que les sages-femmes orienteront des jeunes vers des centres." />
      ) : (
        <article id="bilan-centre" className="rounded-xl border border-border bg-white p-8 text-text-primary">
          <header className="flex items-start justify-between gap-4 border-b pb-4" style={{ borderColor: VIOLET }}>
            <div>
              <p className="font-body text-scale-xs font-bold uppercase tracking-widest" style={{ color: VIOLET }}>Bilan de partenariat</p>
              <h1 className="font-display font-bold text-2xl">{titreCentre}</h1>
              <p className="font-body text-scale-sm text-text-secondary">Période : {periode.libelle} · édité le {format(new Date(), 'd MMMM yyyy', { locale: fr })}</p>
            </div>
            <img src="/amanii-logo.png" alt="Amanii" className="h-14 w-auto" />
          </header>

          <p className="mt-4 font-body text-scale-sm text-text-secondary">
            Amanii accompagne les jeunes sur leur santé sexuelle et reproductive par WhatsApp, avec des sages-femmes. Quand c'est utile, la sage-femme oriente le ou la jeune vers un centre de santé. Une semaine plus tard, Amanii lui demande s'il ou elle s'y est rendu·e, puis comment l'accueil s'est passé.
          </p>

          <Section titre="Chiffres clés">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Tuile valeur={c.orientes} libelle="jeunes orientés" detail="par une sage-femme Amanii" />
              <Tuile valeur={tropPeu ? '—' : c.allees} libelle="se sont rendus au centre" detail={tropPeu ? undefined : `${pct(c.allees, c.allees + c.pasAllees)} de ceux qui ont répondu`} />
              <Tuile valeur={tropPeu ? '—' : pct(c.bienRecu, c.bienRecu + c.malRecu)} libelle="se disent bien accueillis" detail={tropPeu ? undefined : `${c.bienRecu} sur ${c.bienRecu + c.malRecu} avis`} />
              <Tuile valeur={tropPeu ? '—' : pct(c.reponses, c.reponses + c.sansReponses)} libelle="ont eu des réponses" detail={tropPeu ? undefined : `${c.reponses} sur ${c.reponses + c.sansReponses} avis`} />
            </div>
            {tropPeu && (
              <p className="mt-3 rounded-md bg-surface-soft px-3 py-2 font-body text-scale-xs text-text-secondary">
                Moins de {SEUIL_ANONYMAT} jeunes sur cette période : les résultats détaillés ne sont pas affichés, pour protéger leur anonymat. Choisissez une période plus longue.
              </p>
            )}
          </Section>

          {!tropPeu && (
            <>
              <Section titre="Le parcours des jeunes orientés" note="De l'orientation par la sage-femme jusqu'à l'avis sur l'accueil au centre.">
                <BarresHorizontales lignes={[
                  { libelle: 'Orientés vers le centre', valeur: c.orientes },
                  { libelle: 'Question posée une semaine après', valeur: c.questionPosee },
                  { libelle: 'Ont répondu', valeur: c.repondu },
                  { libelle: 'Se sont rendus au centre', valeur: c.allees },
                  { libelle: 'Se disent bien accueillis', valeur: c.bienRecu },
                  { libelle: 'Ont eu des réponses', valeur: c.reponses },
                ]} />
              </Section>

              <div className="grid gap-6 md:grid-cols-2">
                <Section titre="Qualité de l'accueil">
                  <Anneau oui={c.bienRecu} non={c.malRecu} libelleOui="Bien accueillis" libelleNon="Mal accueillis" />
                </Section>
                <Section titre="Réponses à leurs questions">
                  <Anneau oui={c.reponses} non={c.sansReponses} libelleOui="Ont eu des réponses" libelleNon="Sans réponses" />
                </Section>
              </div>
            </>
          )}

          <Section titre="Évolution sur 6 mois">
            <BarresMensuelles mois={evolution} />
          </Section>

          {!tropPeu && motifs.length > 0 && (
            <Section titre="Pour quels sujets les jeunes ont été orientés" note="Motifs de la consultation avec la sage-femme (plusieurs possibles par jeune).">
              <BarresHorizontales lignes={motifs} couleur={VIOLET_CLAIR} />
            </Section>
          )}

          {!tropPeu && (
            <Section titre="Profil des jeunes orientés">
              <div className="grid gap-6 md:grid-cols-2">
                <BarresHorizontales lignes={tranches} />
                <Anneau oui={filles} non={garcons} libelleOui="Filles" libelleNon="Garçons" />
              </div>
            </Section>
          )}

          {!centre && parCentre.length > 0 && (
            <Section titre="Détail par centre">
              <table className="w-full font-body text-scale-xs">
                <thead>
                  <tr className="text-left text-white" style={{ background: VIOLET }}>
                    <th className="px-2 py-1.5">Centre</th><th className="px-2 py-1.5">Orientés</th><th className="px-2 py-1.5">Rendus</th><th className="px-2 py-1.5">Bien accueillis</th><th className="px-2 py-1.5">Ont eu des réponses</th>
                  </tr>
                </thead>
                <tbody>
                  {parCentre.map((x, i) => (
                    <tr key={x.nom} className={i % 2 ? 'bg-surface-soft' : ''}>
                      <td className="px-2 py-1.5">{x.nom}</td>
                      <td className="px-2 py-1.5">{x.orientes}</td>
                      {x.orientes < SEUIL_ANONYMAT
                        ? <td colSpan={3} className="px-2 py-1.5 text-text-hint">effectif trop faible</td>
                        : <>
                            <td className="px-2 py-1.5">{x.allees}</td>
                            <td className="px-2 py-1.5">{pct(x.bienRecu, x.bienRecu + x.malRecu)}</td>
                            <td className="px-2 py-1.5">{pct(x.reponses, x.reponses + x.sansReponses)}</td>
                          </>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>
          )}

          <Section titre="Méthode et confidentialité">
            <p className="font-body text-scale-xs text-text-secondary">
              Orientations enregistrées par les sages-femmes Amanii dans leur rapport de consultation. Retours recueillis par WhatsApp auprès des jeunes, environ 7 jours après la consultation (« Est-ce que tu as pu aller au centre ? », puis « On t'a bien reçu ? Tu as eu des réponses à tes questions ? »), et lus de façon automatique puis vérifiable par l'équipe. Les pourcentages portent sur les jeunes qui ont répondu. Données entièrement anonymes et agrégées : aucun nom, numéro ni propos individuel n'est partagé ; les résultats ne sont pas détaillés en dessous de {SEUIL_ANONYMAT} jeunes.
            </p>
          </Section>

          <footer className="mt-8 border-t border-border pt-3 font-body text-scale-xs text-text-hint">
            Amanii · amanii.chat · Document produit à partir des données de la plateforme Amanii.
          </footer>
        </article>
      )}
    </div>
  )
}
