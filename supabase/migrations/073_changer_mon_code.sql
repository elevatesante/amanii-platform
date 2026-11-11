-- Migration 073 : « Changer mon code » (2026-10-04)
-- RPC : changer_mon_code(p_ancien, p_nouveau)
--
-- Après l'incident VPS du 01/10/2026, tous les codes ont été régénérés par l'équipe : chaque
-- utilisateur doit pouvoir choisir le sien. Les SF se connectent avec un PIN à 4 chiffres utilisé
-- tel quel comme mot de passe, or GoTrue refuse les mots de passe < 6 caractères via
-- auth.updateUser — d'où cette RPC qui réécrit directement auth.users.encrypted_password
-- (même hachage bcrypt que create_sf_user / create_coord_user).
--
-- Règles :
--   - l'ancien code/mot de passe doit être correct (protège une session restée ouverte) ;
--   - SF : exactement 4 chiffres, pas un code trivial (0000, 1234…), différent de l'ancien ;
--   - coordinatrice / admin : 8 caractères minimum, différent de l'ancien.
-- auth.uid() est NULL pour un appelant anonyme : on le teste explicitement plutôt que de
-- compter sur une comparaison (cf. piège NULL NOT IN de la migration 013).

CREATE OR REPLACE FUNCTION public.changer_mon_code(p_ancien TEXT, p_nouveau TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, extensions
AS $$
DECLARE
  v_uid    UUID := auth.uid();
  v_role   TEXT;
  v_hash   TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NON_CONNECTE';
  END IF;

  SELECT u.role::text, a.encrypted_password INTO v_role, v_hash
  FROM auth.users a LEFT JOIN public.users u ON u.id = a.id
  WHERE a.id = v_uid;

  IF v_hash IS NULL OR v_hash <> extensions.crypt(coalesce(p_ancien, ''), v_hash) THEN
    RAISE EXCEPTION 'ANCIEN_CODE_INCORRECT';
  END IF;

  IF p_nouveau IS NULL OR p_nouveau = p_ancien THEN
    RAISE EXCEPTION 'NOUVEAU_IDENTIQUE';
  END IF;

  IF v_role = 'sage_femme' THEN
    IF p_nouveau !~ '^[0-9]{4}$' THEN
      RAISE EXCEPTION 'CODE_INVALIDE';
    END IF;
    IF p_nouveau ~ '^(.)\1{3}$'
       OR p_nouveau IN ('0123', '1234', '2345', '3456', '4567', '5678', '6789',
                        '9876', '8765', '7654', '6543', '5432', '4321', '3210') THEN
      RAISE EXCEPTION 'CODE_TROP_SIMPLE';
    END IF;
  ELSIF length(p_nouveau) < 8 THEN
    RAISE EXCEPTION 'MOT_DE_PASSE_TROP_COURT';
  END IF;

  UPDATE auth.users
  SET encrypted_password = extensions.crypt(p_nouveau, extensions.gen_salt('bf')),
      updated_at = now()
  WHERE id = v_uid;
END;
$$;

REVOKE ALL ON FUNCTION public.changer_mon_code(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.changer_mon_code(TEXT, TEXT) TO authenticated;
