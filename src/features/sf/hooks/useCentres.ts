import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { getCentresCache, setCentresCache } from '@/lib/idb'
import { isSsuSaj } from '@/lib/utils'
import type { Centre } from '@/types/app'

function normalizeStr(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

// La base renvoie au plus 1 000 lignes par requête : avec ~3 000 centres, les SSU-SAJ
// (ajoutés en dernier, migration 084) n'étaient jamais chargés — l'appli SF affichait
// « 0 centres SSSU-SAJ » (Sophietall, 2026-11-05). On charge donc par pages de 1 000.
const TAILLE_PAGE = 1000

async function chargerTousLesCentres(): Promise<Centre[] | null> {
  const tous: Centre[] = []
  for (let debut = 0; debut < 20 * TAILLE_PAGE; debut += TAILLE_PAGE) {
    const { data, error } = await supabase
      .from('centres_sante')
      // '*' : les colonnes adresse/carte (migration 084) arrivent sans casser si elles manquent encore.
      .select('*')
      .eq('actif', true)
      .order('id')
      .range(debut, debut + TAILLE_PAGE - 1)
    if (error || !data) return null
    tous.push(...(data as Centre[]))
    if (data.length < TAILLE_PAGE) break
  }
  return tous
}

export function useCentres() {
  const [centres, setCentres] = useState<Centre[]>([])
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    // 1. Charger le cache IDB immédiatement (offline-first)
    getCentresCache().then(cached => {
      setCentres(cached)
      setIsLoading(false)
    })

    // 2. Si en ligne : rafraîchir depuis Supabase en arrière-plan
    if (!navigator.onLine) return

    chargerTousLesCentres().then(fresh => {
      if (!fresh) return  // Silencieux — pas de toast
      setCentresCache(fresh).catch(() => {})  // Échec IDB silencieux
      setCentres(fresh)
    })
  }, [])

  function filterCentres(query: string): Centre[] {
    return rechercherCentres(centres, query)
  }

  return { centres, isLoading, filterCentres }
}

// Recherche par ville, commune ou nom ; les SSU-SAJ (centres pour les jeunes) remontent en premier
// (Sophietall, 2026-10-29).
export function rechercherCentres(centres: Centre[], query: string): Centre[] {
  if (!query.trim()) return []
  const q = normalizeStr(query.trim())
  return centres
    .filter(c =>
      normalizeStr(c.ville).includes(q) || normalizeStr(c.nom).includes(q) || normalizeStr(c.localite ?? '').includes(q)
    )
    .sort((a, b) => {
      const aSaj = isSsuSaj(a.nom), bSaj = isSsuSaj(b.nom)
      if (aSaj !== bSaj) return aSaj ? -1 : 1
      return a.nom.localeCompare(b.nom, 'fr', { numeric: true })
    })
}
