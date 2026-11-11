import { createClient } from '@supabase/supabase-js'
// import type { Database } from '@/types/database'  // décommenter après npm run gen:types

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY sont requis')
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
