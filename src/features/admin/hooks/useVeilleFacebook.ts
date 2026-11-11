import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { toast } from '@/components/ui'
import { mapErrorToFrench } from '@/lib/errorMessages'
import { useAuth } from '@/features/auth/hooks/useAuth'

// Veille des groupes Facebook (migration 064) : les posts sont relevés, triés et
// rédigés côté serveur (api/_lib/veilleFacebook.ts) ; ici l'équipe (admin et
// coordinatrice) les lit, copie la réponse et note ce qu'elle en a fait.

export type StatutPostVeille =
  | 'a_analyser' | 'a_commenter' | 'a_lire' | 'ecarte' | 'expire' | 'commente' | 'ignore'

export interface PostVeille {
  id: string
  url: string
  texte: string
  publieAt: string | null
  nbCommentaires: number | null
  statut: StatutPostVeille
  categorie: string | null
  resume: string | null
  reponse: string | null
  reponseAlternative: string | null
  groupeNom: string | null
  prisParId: string | null
  prisParPrenom: string | null
  prisAt: string | null
  traiteParPrenom: string | null
  traiteAt: string | null
}

export interface GroupeVeille {
  id: string
  nom: string
  url: string
  actif: boolean
}

export interface DerniereCollecte {
  statut: 'en_cours' | 'terminee' | 'echec'
  lanceeAt: string
  termineeAt: string | null
  nbPosts: number | null
}

const POSTS_KEY = ['veille-facebook', 'posts'] as const
const GROUPES_KEY = ['veille-facebook', 'groupes'] as const
const COLLECTE_KEY = ['veille-facebook', 'collecte'] as const

interface PostRow {
  id: string
  url: string
  texte: string
  publie_at: string | null
  nb_commentaires: number | null
  statut: StatutPostVeille
  categorie: string | null
  resume: string | null
  reponse: string | null
  reponse_alternative: string | null
  pris_par: string | null
  pris_at: string | null
  traite_at: string | null
  groupe: { nom: string } | null
  preneuse: { prenom: string } | null
  traiteuse: { prenom: string } | null
}

export function usePostsVeille() {
  return useQuery({
    queryKey: POSTS_KEY,
    // Les nouveaux posts arrivent toutes les 5 minutes environ côté serveur.
    refetchInterval: 60_000,
    queryFn: async (): Promise<PostVeille[]> => {
      const { data, error } = await supabase
        .from('veille_facebook_posts')
        .select(`
          id, url, texte, publie_at, nb_commentaires, statut, categorie, resume, reponse,
          reponse_alternative, pris_par, pris_at, traite_at,
          groupe:veille_facebook_groupes(nom),
          preneuse:users!veille_facebook_posts_pris_par_fkey(prenom),
          traiteuse:users!veille_facebook_posts_traite_par_fkey(prenom)
        `)
        .in('statut', ['a_commenter', 'a_lire', 'commente', 'ignore'])
        .order('publie_at', { ascending: false, nullsFirst: false })
        .limit(500)
      if (error) throw new Error(mapErrorToFrench(error))

      return (data as unknown as PostRow[]).map((r) => ({
        id: r.id,
        url: r.url,
        texte: r.texte,
        publieAt: r.publie_at,
        nbCommentaires: r.nb_commentaires,
        statut: r.statut,
        categorie: r.categorie,
        resume: r.resume,
        reponse: r.reponse,
        reponseAlternative: r.reponse_alternative,
        groupeNom: r.groupe?.nom ?? null,
        prisParId: r.pris_par,
        prisParPrenom: r.preneuse?.prenom ?? null,
        prisAt: r.pris_at,
        traiteParPrenom: r.traiteuse?.prenom ?? null,
        traiteAt: r.traite_at,
      }))
    },
  })
}

// Export des motifs : tous les posts analysés (hors écartés), sans la limite de 500 de
// l'affichage. Les posts étant purgés après 30 jours, l'export couvre ce mois glissant.
export interface MotifVeille {
  publieAt: string | null
  groupeNom: string | null
  categorie: string | null
  resume: string | null
  texte: string
  statut: StatutPostVeille
  url: string
}

export async function chargerMotifsVeille(): Promise<MotifVeille[]> {
  const PAGE = 1000
  const tous: MotifVeille[] = []
  for (let debut = 0; ; debut += PAGE) {
    const { data, error } = await supabase
      .from('veille_facebook_posts')
      .select('publie_at, categorie, resume, texte, statut, url, groupe:veille_facebook_groupes(nom)')
      .in('statut', ['a_commenter', 'a_lire', 'commente', 'ignore'])
      .order('publie_at', { ascending: false, nullsFirst: false })
      .range(debut, debut + PAGE - 1)
    if (error) throw new Error(mapErrorToFrench(error))
    const lignes = data as unknown as (Omit<PostRow, 'groupe'> & { groupe: { nom: string } | null })[]
    for (const r of lignes) {
      tous.push({
        publieAt: r.publie_at,
        groupeNom: r.groupe?.nom ?? null,
        categorie: r.categorie,
        resume: r.resume,
        texte: r.texte,
        statut: r.statut,
        url: r.url,
      })
    }
    if (lignes.length < PAGE) return tous
  }
}

export function useMajPostVeille() {
  const queryClient = useQueryClient()
  const { session } = useAuth()
  const moi = session?.user.id ?? null

  return useMutation({
    mutationFn: async ({ id, action }: { id: string; action: 'prendre' | 'commente' | 'ignore' | 'remettre' }) => {
      const maintenant = new Date().toISOString()
      const maj =
        action === 'prendre' ? { pris_par: moi, pris_at: maintenant }
        : action === 'remettre' ? { statut: 'a_commenter', traite_par: null, traite_at: null }
        : { statut: action, traite_par: moi, traite_at: maintenant }
      const { error } = await supabase.from('veille_facebook_posts').update(maj).eq('id', id)
      if (error) throw new Error(mapErrorToFrench(error))
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: POSTS_KEY }),
    onError: (error) => toast.error(error instanceof Error ? error.message : 'La mise à jour a échoué.'),
  })
}

export function useGroupesVeille() {
  return useQuery({
    queryKey: GROUPES_KEY,
    queryFn: async (): Promise<GroupeVeille[]> => {
      const { data, error } = await supabase
        .from('veille_facebook_groupes')
        .select('id, nom, url, actif')
        .order('created_at')
      if (error) throw new Error(mapErrorToFrench(error))
      return data as GroupeVeille[]
    },
  })
}

export function useDerniereCollecte() {
  return useQuery({
    queryKey: COLLECTE_KEY,
    refetchInterval: 60_000,
    queryFn: async (): Promise<DerniereCollecte | null> => {
      const { data, error } = await supabase
        .from('veille_facebook_collectes')
        .select('statut, lancee_at, terminee_at, nb_posts')
        .order('lancee_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (error) throw new Error(mapErrorToFrench(error))
      return data
        ? { statut: data.statut, lanceeAt: data.lancee_at, termineeAt: data.terminee_at, nbPosts: data.nb_posts }
        : null
    },
  })
}

export function useAjouterGroupeVeille() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ nom, url }: { nom: string; url: string }) => {
      const { error } = await supabase.from('veille_facebook_groupes').insert({ nom, url })
      if (error) throw new Error(mapErrorToFrench(error))
    },
    onSuccess: () => {
      toast.success('Groupe ajouté. Ses posts arriveront à la prochaine collecte.')
      return queryClient.invalidateQueries({ queryKey: GROUPES_KEY })
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "L'ajout a échoué."),
  })
}

export function useBasculerGroupeVeille() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, actif }: { id: string; actif: boolean }) => {
      const { error } = await supabase.from('veille_facebook_groupes').update({ actif }).eq('id', id)
      if (error) throw new Error(mapErrorToFrench(error))
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: GROUPES_KEY }),
    onError: (error) => toast.error(error instanceof Error ? error.message : 'La mise à jour a échoué.'),
  })
}

// ── Onglet Dashboard (coûts IA et Apify, migrations 065-066) ─────────────────

export interface StatsVeille {
  parJour: { jour: string; apify: number; ia: number }[]
  entonnoir: { releves: number; utiles: number; commentes: number }
  parGroupe: { nom: string; releves: number; utiles: number; commentes: number }[]
  iaMois: number
  ia24h: number
  apify24h: number
}

export interface BudgetsVeille {
  apify: { usage: number; limite: number; debutCycle: string; finCycle: string } | null
  apifyMisAJour: string | null
  budgetIaMensuel: number
}

export function useStatsVeille(debutIso: string) {
  return useQuery({
    queryKey: ['veille-facebook', 'stats', debutIso],
    refetchInterval: 5 * 60_000,
    queryFn: async (): Promise<StatsVeille> => {
      const { data, error } = await supabase.rpc('veille_facebook_stats', { p_debut: debutIso })
      if (error) throw new Error(mapErrorToFrench(error))
      return data as StatsVeille
    },
  })
}

export function useBudgetsVeille() {
  return useQuery({
    queryKey: ['veille-facebook', 'budgets'],
    refetchInterval: 5 * 60_000,
    queryFn: async (): Promise<BudgetsVeille> => {
      const { data, error } = await supabase
        .from('config')
        .select('cle, valeur, updated_at')
        .in('cle', ['veille_apify_compte', 'veille_budget_ia_mensuel_usd'])
      if (error) throw new Error(mapErrorToFrench(error))
      const apifyRow = data?.find((r) => r.cle === 'veille_apify_compte')
      const iaRow = data?.find((r) => r.cle === 'veille_budget_ia_mensuel_usd')
      return {
        apify: apifyRow ? JSON.parse(apifyRow.valeur) : null,
        apifyMisAJour: apifyRow?.updated_at ?? null,
        budgetIaMensuel: iaRow ? parseFloat(iaRow.valeur) : 30,
      }
    },
  })
}

export function useModifierBudgetIa() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (montant: number) => {
      const { error } = await supabase
        .from('config')
        .update({ valeur: String(montant), updated_at: new Date().toISOString() })
        .eq('cle', 'veille_budget_ia_mensuel_usd')
      if (error) throw new Error(mapErrorToFrench(error))
    },
    onSuccess: () => {
      toast.success('Budget IA mis à jour.')
      return queryClient.invalidateQueries({ queryKey: ['veille-facebook', 'budgets'] })
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'La mise à jour a échoué.'),
  })
}
