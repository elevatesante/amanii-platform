import { createClient } from '@supabase/supabase-js'

// Réutilise VITE_SUPABASE_URL (non secret) — Vercel expose toutes les variables d'env
// aux fonctions serverless via process.env, peu importe le préfixe VITE_. Seul le bundle
// client (Vite) ne garde que les variables préfixées VITE_.
const supabaseUrl = process.env.VITE_SUPABASE_URL
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error('VITE_SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont requis')
}

// Client admin — contourne RLS. Ne jamais importer ce fichier depuis src/ (bundle client).
export const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})
