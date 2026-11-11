-- Migration 044 : Suppression définitive d'un profil sage-femme
-- RPC : delete_sf_user
--
-- Contrairement à deactivate_sf_user (qui masque le compte sans toucher aux données),
-- delete_sf_user efface réellement la ligne users (et son compte auth). Ce n'est possible
-- que si la SF n'a aucun historique lié (téléconseils, rapports, gains, paiements,
-- formations complétées, demandes/suivis assignés) : ces tables référencent users(id)
-- sans ON DELETE CASCADE, donc Postgres bloque la suppression (foreign_key_violation)
-- si la SF a déjà été active. On traduit ce blocage en message clair côté RPC plutôt
-- que de laisser échouer avec une erreur SQL brute.

CREATE OR REPLACE FUNCTION public.delete_sf_user(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
BEGIN
  IF public.user_role() NOT IN ('coordinatrice', 'admin') THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id AND role = 'sage_femme') THEN
    RAISE EXCEPTION 'NOT_SF';
  END IF;

  BEGIN
    -- public.users(id) REFERENCES auth.users(id) ON DELETE CASCADE : ce DELETE suffit.
    DELETE FROM auth.users WHERE id = p_user_id;
  EXCEPTION WHEN foreign_key_violation THEN
    RAISE EXCEPTION 'SF_A_DE_L_HISTORIQUE';
  END;
END;
$$;

GRANT EXECUTE ON FUNCTION public.delete_sf_user(UUID) TO authenticated;
