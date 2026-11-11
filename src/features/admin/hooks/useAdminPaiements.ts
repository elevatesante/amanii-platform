import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { toast } from '@/components/ui'
import { mapErrorToFrench } from '@/lib/errorMessages'
import type { StatutPaiement } from '@/features/admin/types'

interface UseAdminPaiementsParams {
  // Fenêtre du CYCLE DE PAIE, au jour près (ex. 2026-08-03 → 2026-09-03). null/null = tout.
  dateDebut: string | null   // ISO 'YYYY-MM-DD' inclus, comparé à rapports_conseil.heure_completion
  dateFin: string | null     // ISO 'YYYY-MM-DD' inclus
}

// ── Modèle « cycle de paie » ───────────────────────────────────────────────────
// Pour une fenêtre choisie : gagné = consultations réalisées DANS la fenêtre (date réelle) ;
// versé = versements rattachés à cette fenêtre (colonnes periode_debut / periode_fin, migr. 056).
// reste = max(0, gagné − versé).

// Tarif Amanii : > 21 min = Écoute (1800 FCFA), <= 21 min = Conseil (900 FCFA) — voir
// migration 026. On déduit le type du montant du gain plutôt que de rejouer la règle sur la
// durée, pour rester fidèle à ce qui a réellement été payé (au cas où le tarif changerait).
export type TypeEchange = 'conseil' | 'ecoute' | 'autre'

function typeEchange(montant: number): TypeEchange {
  if (montant === 900) return 'conseil'
  if (montant === 1800) return 'ecoute'
  return 'autre'
}

export interface CycleConsultation {
  date: string                // heure_completion ISO
  montant: number
  service: string
  type: TypeEchange
}

export interface SfCycleSolde {
  sfId: string
  sfNom: string
  sfPrenom: string
  gagne: number
  verse: number
  reste: number               // max(0, gagne − verse)
  avance: number              // max(0, verse − gagne)
  nbConsultations: number
  nbConseil: number            // consultations à 900 FCFA (<= 21 min)
  nbEcoute: number             // consultations à 1800 FCFA (> 21 min)
  premiereConsultation: string | null   // date de la plus ancienne consultation de la fenêtre
  consultations: CycleConsultation[]     // triées par date
}

export interface VersementLigne {
  id: string
  sfId: string
  sfNom: string
  sfPrenom: string
  datePaiement: string        // 'YYYY-MM-DD'
  montant: number
  mois: string                // legacy (1er du mois) — utilisé si periodeDebut absent
  periodeDebut: string | null
  periodeFin: string | null
  notes: string | null
}

export interface AdminPaiementsData {
  soldes: SfCycleSolde[]
  versements: VersementLigne[]  // journal des versements rattachés à la fenêtre, date décroissante
}

function moisPremierJour(iso: string): string {
  return `${iso.slice(0, 7)}-01`
}

// PostgREST plafonne toute requête sans pagination explicite à 1000 lignes (renvoyées sans
// erreur — juste un HTTP 206 tronqué que le client Supabase ignore) : `gains` et
// `rapports_conseil` ont franchi ce seuil, ce qui faisait disparaître des consultations bien
// réelles au hasard. On repage donc systématiquement jusqu'à tout récupérer.
const TAILLE_PAGE = 1000

export async function recupererTout<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const tout: T[] = []
  let from = 0
  for (;;) {
    const { data, error } = await page(from, from + TAILLE_PAGE - 1)
    if (error) throw error
    const lignes = data ?? []
    tout.push(...lignes)
    if (lignes.length < TAILLE_PAGE) break
    from += TAILLE_PAGE
  }
  return tout
}

export function useAdminPaiements({ dateDebut, dateFin }: UseAdminPaiementsParams) {
  return useQuery({
    queryKey: ['admin', 'paiements', { dateDebut, dateFin }] as const,
    staleTime: 60_000,
    retry: 2,               // le réseau (Côte d'Ivoire) est parfois instable — on retente
    retryDelay: 800,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<AdminPaiementsData> => {
      // Les 4 lectures sont indépendantes → en parallèle, et chacune repagine jusqu'à tout
      // récupérer (voir recupererTout). `rapports_conseil` : on récupère TOUS les rapports (pas
      // de filtre date SQL) pour pouvoir distinguer « consultation hors fenêtre » (à exclure au
      // jour près) de « gain sans rapport » (repli sur le mois). Le filtre de fenêtre est
      // appliqué en JS plus bas. `users` : sages-femmes ACTIVES uniquement.
      const [rapData, gains, paiements, usersData] = await Promise.all([
        recupererTout<{ teleconseil_id: string; sf_id: string; heure_completion: string; service: string | null }>(
          (from, to) => supabase
            .from('rapports_conseil')
            .select('teleconseil_id, sf_id, heure_completion, service')
            .range(from, to),
        ),
        recupererTout<{ sf_id: string; teleconseil_id: string; montant: number; mois: string }>(
          (from, to) => supabase.from('gains').select('sf_id, teleconseil_id, montant, mois').range(from, to),
        ),
        recupererTout<{
          id: string; sf_id: string; montant: number; mois: string; statut: string
          date_paiement: string; notes: string | null; periode_debut: string | null; periode_fin: string | null
        }>(
          (from, to) => supabase
            .from('paiements')
            .select('id, sf_id, montant, mois, statut, date_paiement, notes, periode_debut, periode_fin')
            .order('date_paiement', { ascending: false })
            .range(from, to),
        ),
        recupererTout<{ id: string; nom: string; prenom: string }>(
          (from, to) => supabase
            .from('users')
            .select('id, nom, prenom')
            .eq('role', 'sage_femme')
            .eq('actif', true)
            .range(from, to),
        ),
      ])

      const tcInfo = new Map<string, { date: string; service: string }>()
      for (const r of rapData) {
        tcInfo.set(r.teleconseil_id, {
          date: r.heure_completion,
          service: r.service ?? '—',
        })
      }

      const nomParSf = new Map<string, { nom: string; prenom: string }>()
      for (const u of usersData) {
        nomParSf.set(u.id, { nom: u.nom ?? '—', prenom: u.prenom ?? '—' })
      }

      // 5) Agrégation par sage-femme
      type Agg = { gagne: number; verse: number; nb: number; nbConseil: number; nbEcoute: number; consultations: CycleConsultation[] }
      const agg = new Map<string, Agg>()
      const get = (sfId: string): Agg => {
        let a = agg.get(sfId)
        if (!a) { a = { gagne: 0, verse: 0, nb: 0, nbConseil: 0, nbEcoute: 0, consultations: [] }; agg.set(sfId, a) }
        return a
      }

      // Borne basse ramenée au 1er du mois — sert UNIQUEMENT de repli quand on n'a qu'un mois,
      // pas une date exacte (gains sans rapport détaillé, versements antérieurs à la migr. 056).
      const debutMois = dateDebut ? moisPremierJour(dateDebut) : null

      for (const g of gains) {
        if (!nomParSf.has(g.sf_id as string)) continue // SF inactive / de test
        const info = tcInfo.get(g.teleconseil_id as string)
        const montant = (g.montant as number) ?? 0
        let date: string
        let service: string
        if (info) {
          // Consultation avec date réelle → on applique la fenêtre AU JOUR PRÈS.
          const jour = info.date.slice(0, 10) // 'YYYY-MM-DD'
          if (dateDebut && jour < dateDebut) continue
          if (dateFin && jour > dateFin) continue
          date = info.date
          service = info.service
        } else {
          // Gain SANS rapport détaillé du tout (import historique / saisie manuelle, ex. les
          // "+17 non renseignées" du récap d'avril pour une SF, +5 pour une autre) : aucune date exacte,
          // on retombe sur le mois du gain et on l'inclut si ce mois touche la fenêtre.
          const mois = g.mois as string
          if (!((!debutMois || mois >= debutMois) && (!dateFin || mois <= dateFin))) continue
          date = mois
          service = 'Consultation (import historique)'
        }
        const a = get(g.sf_id as string)
        const type = typeEchange(montant)
        a.gagne += montant
        a.nb += 1
        if (type === 'conseil') a.nbConseil += 1
        else if (type === 'ecoute') a.nbEcoute += 1
        a.consultations.push({ date, montant, service, type })
      }

      // Un versement est rattaché à la fenêtre s'il est CONTENU dedans (periode_debut/fin) ;
      // pour les versements historiques (avant migr. 056, periode NULL) on retombe sur `mois`
      // ramené au 1er de son mois pour ne pas exclure un mois à cheval sur la borne.
      const dansFenetre = (pd: string | null, pf: string | null, mois: string): boolean => {
        if (pd && pf) {
          return (!dateDebut || pd >= dateDebut) && (!dateFin || pf <= dateFin)
        }
        return (!debutMois || mois >= debutMois) && (!dateFin || mois <= dateFin)
      }

      const versements: VersementLigne[] = []
      for (const p of paiements) {
        if ((p.statut as StatutPaiement) !== 'paye') continue
        const nom = nomParSf.get(p.sf_id as string)
        if (!nom) continue // SF inactive / de test
        const pd = (p.periode_debut as string | null) ?? null
        const pf = (p.periode_fin as string | null) ?? null
        if (!dansFenetre(pd, pf, p.mois as string)) continue
        get(p.sf_id as string).verse += (p.montant as number) ?? 0
        versements.push({
          id: p.id as string,
          sfId: p.sf_id as string,
          sfNom: nom.nom,
          sfPrenom: nom.prenom,
          datePaiement: p.date_paiement as string,
          montant: (p.montant as number) ?? 0,
          mois: p.mois as string,
          periodeDebut: pd,
          periodeFin: pf,
          notes: (p.notes as string | null) ?? null,
        })
      }
      versements.sort((a, b) =>
        b.datePaiement.localeCompare(a.datePaiement) ||
        `${a.sfPrenom} ${a.sfNom}`.localeCompare(`${b.sfPrenom} ${b.sfNom}`),
      )

      const soldes: SfCycleSolde[] = [...agg.entries()].map(([sfId, a]) => {
        const nom = nomParSf.get(sfId) ?? { nom: '—', prenom: '—' }
        const consultations = [...a.consultations].sort((x, y) => x.date.localeCompare(y.date))
        const solde = a.gagne - a.verse
        return {
          sfId,
          sfNom: nom.nom,
          sfPrenom: nom.prenom,
          gagne: a.gagne,
          verse: a.verse,
          reste: Math.max(0, solde),
          avance: Math.max(0, -solde),
          nbConsultations: a.nb,
          nbConseil: a.nbConseil,
          nbEcoute: a.nbEcoute,
          premiereConsultation: consultations[0]?.date ?? null,
          consultations,
        }
      }).sort((x, y) =>
        y.reste - x.reste ||
        y.gagne - x.gagne ||
        x.sfPrenom.localeCompare(y.sfPrenom),
      )

      return { soldes, versements }
    },
  })
}

// Enregistre un versement rattaché à un cycle de paie (fenêtre de dates).
export function useEnregistrerVersement() {
  const queryClient = useQueryClient()
  return useMutation<void, Error, { sfId: string; montant: number; periodeDebut: string; periodeFin: string; notes?: string | null }>({
    mutationFn: async ({ sfId, montant, periodeDebut, periodeFin, notes }) => {
      const note = notes && notes.trim() !== '' ? notes.trim() : null
      const { error } = await supabase.from('paiements').insert({
        sf_id: sfId,
        montant,
        mois: moisPremierJour(periodeDebut), // colonne NOT NULL héritée — 1er du mois du cycle
        statut: 'paye',
        date_paiement: new Date().toISOString().slice(0, 10),
        periode_debut: periodeDebut,
        periode_fin: periodeFin,
        notes: note,
      })
      if (error) throw error
    },
    onSuccess: (_, { sfId }) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'paiements'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'revenus'] })
      queryClient.invalidateQueries({ queryKey: ['sf', 'gains', sfId] })
      queryClient.invalidateQueries({ queryKey: ['gains'] })
      toast.success('Versement enregistré.')
    },
    onError: (err) => toast.error(mapErrorToFrench(err as Error)),
  })
}

// Corrige ou annule un versement du journal (montant, date, ou statut → « en_attente » pour
// le neutraliser sans le supprimer).
export function useUpdatePaiement() {
  const queryClient = useQueryClient()
  return useMutation<void, Error, { id: string; sfId: string; montant: number; statut: StatutPaiement; datePaiement: string }>({
    mutationFn: async ({ id, montant, statut, datePaiement }) => {
      const { error } = await supabase
        .from('paiements')
        .update({ montant, statut, date_paiement: datePaiement })
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: (_, { sfId }) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'paiements'] })
      queryClient.invalidateQueries({ queryKey: ['sf', 'gains', sfId] })
      queryClient.invalidateQueries({ queryKey: ['gains'] })
      toast.success('Versement modifié.')
    },
    onError: (err) => toast.error(mapErrorToFrench(err as Error)),
  })
}
