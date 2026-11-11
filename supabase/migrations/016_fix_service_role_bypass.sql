-- Migration 016 : supprime le besoin d'exposer SERVICE_ROLE_KEY côté client
--
-- Le frontend utilisait un client Supabase avec la clé service_role (contournant RLS)
-- pour plusieurs opérations qui ont en réalité déjà une RPC SECURITY DEFINER équivalente
-- (get_teleconseil_tel, accept_teleconseil, refuse_teleconseil, annuler_teleconseil,
-- submit_rapport, create_sf_user). Il ne manquait que deux opérations : que la SF bascule
-- son propre indisponible, et que l'admin crée un compte coordinatrice.

-- RPC : la SF bascule sa propre disponibilité (indisponible)
CREATE OR REPLACE FUNCTION public.set_indisponible(p_value BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.users
  SET indisponible = p_value, updated_at = now()
  WHERE id = auth.uid() AND role = 'sage_femme';
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_indisponible(BOOLEAN) TO authenticated;

-- RPC : l'admin crée un compte coordinatrice (même schéma que create_sf_user, migration 012/013)
CREATE OR REPLACE FUNCTION public.create_coord_user(
  p_nom      TEXT,
  p_prenom   TEXT,
  p_email    TEXT,
  p_password TEXT,
  p_contact  TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public, auth
AS $$
DECLARE
  v_user_id UUID := gen_random_uuid();
BEGIN
  IF public.user_role() != 'admin' THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  IF length(p_password) < 8 THEN
    RAISE EXCEPTION 'MOT_DE_PASSE_TROP_COURT';
  END IF;

  IF EXISTS (SELECT 1 FROM auth.users WHERE email = p_email) THEN
    RAISE EXCEPTION 'EMAIL_DEJA_UTILISE';
  END IF;

  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    is_super_admin, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new,
    email_change, phone_change
  ) VALUES (
    '00000000-0000-0000-0000-000000000000',
    v_user_id, 'authenticated', 'authenticated',
    p_email, extensions.crypt(p_password, extensions.gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}',
    jsonb_build_object('role', 'coordinatrice', 'prenom', p_prenom, 'nom', p_nom),
    false,
    now(), now(),
    '', '', '', '', ''
  );

  INSERT INTO public.users (id, role, nom, prenom, contact, actif)
  VALUES (v_user_id, 'coordinatrice', p_nom, p_prenom, p_contact, true);

  RETURN v_user_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_coord_user(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
