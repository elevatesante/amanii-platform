-- supabase/migrations/009_suivis_unique_rapport.sql
-- Ajoute une contrainte unique sur rapport_conseil_id dans suivis
-- Nécessaire pour que ON CONFLICT (rapport_conseil_id) DO NOTHING soit effectif dans submit_rapport

DO $$
BEGIN
  ALTER TABLE public.suivis
    ADD CONSTRAINT suivis_rapport_conseil_unique UNIQUE (rapport_conseil_id);
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;
