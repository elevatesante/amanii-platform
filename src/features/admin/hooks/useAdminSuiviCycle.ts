import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { toast } from '@/components/ui'
import { mapErrorToFrench } from '@/lib/errorMessages'

export type TypeRappelCycle =
  | 'fenetre_fertilite'
  | 'j_moins_3'
  | 'jour_j'
  | 'pendant_regles'
  | 'phase_folliculaire'
  | 'fin_regles'

export interface PatienteSuiviCycle {
  tel: string
  dernierDebutRegles: string
  nombreCyclesEnregistres: number
  dureeCycleEstimeeJours: number | null
  dureeReglesJours: number | null
  rappelsActives: boolean | null
  age: number | null
  regularite: 'reguliers' | 'irreguliers' | 'inconnu' | null
  flux: 'leger' | 'normal' | 'abondant' | null
  douleur: 'aucune' | 'legere' | 'moyenne' | 'forte' | null
  autresSymptomes: string[] | null
  saignementHorsRegles: 'oui' | 'non' | 'ne_sait_pas' | null
  grossessePossible: 'oui' | 'non' | 'ne_sait_pas' | 'prefere_ne_pas_dire' | null
  contraception: 'aucune' | 'pilule_ou_hormonal' | 'diu' | 'autre' | 'prefere_ne_pas_dire' | null
  dernierRappelType: TypeRappelCycle | null
  dernierRappelEnvoyeAt: string | null
}

export interface SuiviCycleData {
  patientes: PatienteSuiviCycle[]
  nbRappelsEnvoyes7j: number
}

interface CyclesJournalRow {
  tel: string
  date_debut_regles: string
  duree_regles_jours: number | null
  duree_cycle_estimee_jours: number | null
  rappels_actives: boolean | null
  created_at: string
}

interface CyclesProfilRow {
  tel: string
  age: number | null
  regularite: PatienteSuiviCycle['regularite']
  flux: PatienteSuiviCycle['flux']
  douleur: PatienteSuiviCycle['douleur']
  autres_symptomes: string[] | null
  saignement_hors_regles: PatienteSuiviCycle['saignementHorsRegles']
  grossesse_possible: PatienteSuiviCycle['grossessePossible']
  contraception: PatienteSuiviCycle['contraception']
}

interface CyclesRappelRow {
  tel: string
  type_rappel: TypeRappelCycle
  envoye_at: string
}

// Suivi du produit "compagnon de cycle" (lancé le 2026-09-19) — jusqu'ici aucune
// visibilité admin n'existait sur ce parcours (voir migrations 049/053 : "pas d'UI
// dédiée"). Trois tables jointes côté client (volume attendu faible, pas la peine
// d'un RPC dédié pour l'instant) : cycles_journal (une ligne par date de règles
// déclarée), cycles_profil (snapshot du questionnaire d'accueil) et
// cycles_rappels_envoyes (traçabilité des rappels proactifs réellement partis).
export function useAdminSuiviCycle() {
  return useQuery({
    queryKey: ['admin', 'suivi-cycle'] as const,
    staleTime: 60_000,
    retry: 0,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<SuiviCycleData> => {
      const [journalRes, profilRes, rappelsRes] = await Promise.all([
        supabase
          .from('cycles_journal')
          .select('tel, date_debut_regles, duree_regles_jours, duree_cycle_estimee_jours, rappels_actives, created_at')
          .order('date_debut_regles', { ascending: false }),
        supabase
          .from('cycles_profil')
          .select('tel, age, regularite, flux, douleur, autres_symptomes, saignement_hors_regles, grossesse_possible, contraception'),
        supabase
          .from('cycles_rappels_envoyes')
          .select('tel, type_rappel, envoye_at')
          .order('envoye_at', { ascending: false }),
      ])

      for (const res of [journalRes, profilRes, rappelsRes]) {
        if (res.error) {
          toast.error(mapErrorToFrench(res.error))
          throw res.error
        }
      }

      const journal = (journalRes.data ?? []) as CyclesJournalRow[]
      const profils = (profilRes.data ?? []) as CyclesProfilRow[]
      const rappels = (rappelsRes.data ?? []) as CyclesRappelRow[]

      const profilParTel = new Map(profils.map(p => [p.tel, p]))
      const dernierRappelParTel = new Map<string, CyclesRappelRow>()
      for (const r of rappels) {
        if (!dernierRappelParTel.has(r.tel)) dernierRappelParTel.set(r.tel, r) // déjà trié envoye_at desc
      }

      // Regroupe par tel (journal trié date_debut_regles desc → la 1re ligne rencontrée
      // pour un tel est la plus récente).
      const parTel = new Map<string, CyclesJournalRow[]>()
      for (const row of journal) {
        const liste = parTel.get(row.tel) ?? []
        liste.push(row)
        parTel.set(row.tel, liste)
      }

      const patientes: PatienteSuiviCycle[] = Array.from(parTel.entries()).map(([tel, rows]) => {
        const plusRecente = rows[0]
        // rappels_actives est demandé une seule fois à l'accueil (1re ligne créée) mais
        // peut être présent sur n'importe quelle ligne selon l'historique — on prend la
        // valeur la plus récente non nulle.
        const rappelsActives = rows.find(r => r.rappels_actives != null)?.rappels_actives ?? null
        const profil = profilParTel.get(tel)
        const dernierRappel = dernierRappelParTel.get(tel)
        return {
          tel,
          dernierDebutRegles: plusRecente.date_debut_regles,
          nombreCyclesEnregistres: rows.length,
          dureeCycleEstimeeJours: plusRecente.duree_cycle_estimee_jours,
          dureeReglesJours: plusRecente.duree_regles_jours,
          rappelsActives,
          age: profil?.age ?? null,
          regularite: profil?.regularite ?? null,
          flux: profil?.flux ?? null,
          douleur: profil?.douleur ?? null,
          autresSymptomes: profil?.autres_symptomes ?? null,
          saignementHorsRegles: profil?.saignement_hors_regles ?? null,
          grossessePossible: profil?.grossesse_possible ?? null,
          contraception: profil?.contraception ?? null,
          dernierRappelType: dernierRappel?.type_rappel ?? null,
          dernierRappelEnvoyeAt: dernierRappel?.envoye_at ?? null,
        }
      })

      patientes.sort((a, b) => b.dernierDebutRegles.localeCompare(a.dernierDebutRegles))

      const il7jours = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
      const nbRappelsEnvoyes7j = rappels.filter(r => r.envoye_at >= il7jours).length

      return { patientes, nbRappelsEnvoyes7j }
    },
  })
}
