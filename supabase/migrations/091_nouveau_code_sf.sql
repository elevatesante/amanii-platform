-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 091 : bouton « Nouveau code » pour les sages-femmes (Sophietall, 2026-11-02)
-- ═══════════════════════════════════════════════════════
-- Une SF qui a oublié son code (une sage-femme, 02/11) ne pouvait être débloquée que par une
-- commande sur le serveur. La coordinatrice ou l'admin tire maintenant un nouveau code à 4
-- chiffres depuis la fiche de la sage-femme ; la SF le change ensuite elle-même (Profil →
-- Changer mon code, migration 073).
--
-- Sécurité : réservé coordinatrice / admin, et seulement sur un compte sage-femme (jamais un
-- compte coordinatrice ou admin). COALESCE : un appelant anonyme a un rôle NULL, et
-- « NULL NOT IN (...) » n'est pas vrai (piège de la migration 013).

CREATE OR REPLACE FUNCTION public.nouveau_code_sf(p_user_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions
AS $$
DECLARE
  v_code TEXT;
BEGIN
  IF COALESCE(public.user_role()::text, '') NOT IN ('coordinatrice', 'admin') THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id AND role = 'sage_femme') THEN
    RAISE EXCEPTION 'NOT_SF';
  END IF;

  -- 4 chiffres au hasard, sans code trivial (mêmes règles que changer_mon_code).
  LOOP
    v_code := lpad((floor(random() * 10000))::int::text, 4, '0');
    EXIT WHEN v_code !~ '^(.)\1{3}$'
      AND v_code NOT IN ('0123', '1234', '2345', '3456', '4567', '5678', '6789',
                         '9876', '8765', '7654', '6543', '5432', '4321', '3210');
  END LOOP;

  UPDATE auth.users
  SET encrypted_password = extensions.crypt(v_code, extensions.gen_salt('bf')),
      updated_at = now()
  WHERE id = p_user_id;

  RETURN v_code;
END;
$$;

REVOKE ALL ON FUNCTION public.nouveau_code_sf(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nouveau_code_sf(UUID) TO authenticated;
