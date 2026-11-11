import { supabaseAdmin } from './supabaseAdmin'

// Interrupteur unique du payant (Sophietall, 2026-10-19, migration 080) : config.paiement_actif.
// « Amanii n'est pas encore payant, c'est moi qui te donnerai le signal » — jamais de bascule
// par date. Le même interrupteur fait passer les sages-femmes au tarif unique (submit_rapport).
// Mis en cache 30 s par instance : un message WhatsApp lit la valeur plusieurs fois.
const DUREE_CACHE_MS = 30_000
let cache: { valeur: boolean; lu: number } | null = null

export async function paiementLance(): Promise<boolean> {
  if (cache && Date.now() - cache.lu < DUREE_CACHE_MS) return cache.valeur
  const { data, error } = await supabaseAdmin.from('config').select('valeur').eq('cle', 'paiement_actif').maybeSingle()
  // En cas d'erreur de lecture : on garde la dernière valeur connue, sinon PAYANT. Avant, une
  // simple erreur de lecture rebasculait le bot en gratuit et il créait des demandes dans la
  // file sans paiement (Sophietall, 2026-11-03 : « aucune mise en relation sans paiement »).
  if (error) {
    console.error('[modePaiement] lecture de paiement_actif impossible, on reste payant', error)
    return cache?.valeur ?? true
  }
  const valeur = data?.valeur === 'true'
  cache = { valeur, lu: Date.now() }
  return valeur
}
