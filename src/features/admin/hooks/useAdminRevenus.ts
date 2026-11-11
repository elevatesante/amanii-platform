import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

interface UseAdminRevenusParams {
  dateDebut: string | null   // ISO 'YYYY-MM-DD' inclus, comparé au jour de la consultation
  dateFin: string | null
}

export interface RevenuParSf {
  sfId: string
  sfNom: string
  sfPrenom: string
  nbConsultations: number
  revenu: number
}

export interface RevenuParMois {
  mois: string               // 'YYYY-MM-DD'
  nbConsultations: number
  revenu: number
}

export interface GainRow {
  sfId: string
  mois: string
  montant: number
}

export interface AdminRevenusData {
  parSf: RevenuParSf[]        // trié par revenu décroissant
  parMois: RevenuParMois[]    // chronologique — tous SF confondus
  gains: GainRow[]            // lignes brutes, pour recalculer l'histogramme filtré par SF
  totalRevenu: number
  totalConsultations: number
  nbSfActives: number
  revenuMoyenParSf: number
}

// PostgREST plafonne toute requête sans pagination explicite à 1000 lignes, sans erreur (juste
// un HTTP 206 tronqué que le client Supabase ignore). `gains` a franchi ce seuil : on repagine
// donc systématiquement jusqu'à tout récupérer, sinon des consultations bien réelles
// disparaissent du calcul au hasard.
const TAILLE_PAGE = 1000

async function recupererTout<T>(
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

export function useAdminRevenus({ dateDebut, dateFin }: UseAdminRevenusParams) {
  return useQuery({
    queryKey: ['admin', 'revenus', { dateDebut, dateFin }] as const,
    staleTime: 60_000,
    retry: 2,
    retryDelay: 800,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<AdminRevenusData> => {
      // Même règle que l'écran Paiements (useAdminPaiements) : la fenêtre s'applique AU JOUR
      // PRÈS sur rapports_conseil.heure_completion, sinon les deux écrans divergent sur un cycle
      // qui ne commence pas le 1er (ex. 03/09 → 30/09 comptait aussi les 1er et 2 sept.).
      const [rows, rapData, usersData] = await Promise.all([
        recupererTout<{ sf_id: string; teleconseil_id: string; mois: string; montant: number }>((from, to) =>
          supabase.from('gains').select('sf_id, teleconseil_id, mois, montant').range(from, to)),
        recupererTout<{ teleconseil_id: string; heure_completion: string }>((from, to) =>
          supabase.from('rapports_conseil').select('teleconseil_id, heure_completion').range(from, to)),
        // Sages-femmes actives uniquement — les comptes de test / désactivés sont exclus.
        recupererTout<{ id: string; nom: string; prenom: string }>((from, to) => supabase
          .from('users')
          .select('id, nom, prenom')
          .eq('role', 'sage_femme')
          .eq('actif', true)
          .range(from, to)),
      ])

      const nomParSf = new Map<string, { nom: string; prenom: string }>()
      for (const u of usersData) {
        nomParSf.set(u.id, { nom: u.nom ?? '—', prenom: u.prenom ?? '—' })
      }

      const jourParTc = new Map<string, string>()
      for (const r of rapData) jourParTc.set(r.teleconseil_id, r.heure_completion.slice(0, 10))

      // Repli pour les gains sans rapport détaillé (imports historiques) : seul le mois est
      // connu, on les inclut si ce mois touche la fenêtre.
      const debutMois = dateDebut ? `${dateDebut.slice(0, 7)}-01` : null

      const gains: GainRow[] = []
      for (const g of rows) {
        if (!nomParSf.has(g.sf_id)) continue
        const jour = jourParTc.get(g.teleconseil_id)
        if (jour) {
          if (dateDebut && jour < dateDebut) continue
          if (dateFin && jour > dateFin) continue
        } else {
          if (debutMois && g.mois < debutMois) continue
          if (dateFin && g.mois > dateFin) continue
        }
        gains.push({
          sfId: g.sf_id,
          mois: jour ? `${jour.slice(0, 7)}-01` : g.mois,
          montant: g.montant ?? 0,
        })
      }

      // Par sage-femme
      const sfMap = new Map<string, { nb: number; revenu: number }>()
      for (const g of gains) {
        const cur = sfMap.get(g.sfId) ?? { nb: 0, revenu: 0 }
        cur.nb += 1
        cur.revenu += g.montant
        sfMap.set(g.sfId, cur)
      }
      const parSf: RevenuParSf[] = [...sfMap.entries()].map(([sfId, v]) => {
        const nom = nomParSf.get(sfId) ?? { nom: '—', prenom: '—' }
        return { sfId, sfNom: nom.nom, sfPrenom: nom.prenom, nbConsultations: v.nb, revenu: v.revenu }
      }).sort((a, b) => b.revenu - a.revenu || a.sfPrenom.localeCompare(b.sfPrenom))

      // Par mois (tous SF)
      const moisMap = new Map<string, { nb: number; revenu: number }>()
      for (const g of gains) {
        const cur = moisMap.get(g.mois) ?? { nb: 0, revenu: 0 }
        cur.nb += 1
        cur.revenu += g.montant
        moisMap.set(g.mois, cur)
      }
      const parMois: RevenuParMois[] = [...moisMap.entries()]
        .map(([mois, v]) => ({ mois, nbConsultations: v.nb, revenu: v.revenu }))
        .sort((a, b) => a.mois.localeCompare(b.mois))

      const totalRevenu = parSf.reduce((s, r) => s + r.revenu, 0)
      const totalConsultations = gains.length
      const nbSfActives = parSf.length

      return {
        parSf,
        parMois,
        gains,
        totalRevenu,
        totalConsultations,
        nbSfActives,
        revenuMoyenParSf: nbSfActives > 0 ? totalRevenu / nbSfActives : 0,
      }
    },
  })
}
