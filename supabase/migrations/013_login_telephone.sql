-- Migration 013 : Connexion par numéro de téléphone + code PIN 4 chiffres
-- Remplace l'email généré à partir du nom par {telephone}@amanii.app
-- Remplace le mot de passe aléatoire par un code PIN à 4 chiffres

-- Supprimer l'ancienne version (signature différente)
DROP FUNCTION IF EXISTS public.create_sf_user(TEXT, TEXT, TEXT, TEXT);

-- Nouvelle version : p_telephone obligatoire, p_contact supprimé, PIN 4 chiffres
CREATE OR REPLACE FUNCTION public.create_sf_user(
  p_nom        TEXT,
  p_prenom     TEXT,
  p_telephone  TEXT,
  p_diplome    TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public, auth
AS $$
DECLARE
  v_user_id   UUID := gen_random_uuid();
  v_email     TEXT;
  v_pin       TEXT;
  v_tel_clean TEXT;
BEGIN
  IF public.user_role() NOT IN ('coordinatrice', 'admin') THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  -- Garder seulement les chiffres du numéro de téléphone
  v_tel_clean := regexp_replace(p_telephone, '[^0-9]', '', 'g');
  IF length(v_tel_clean) < 8 THEN
    RAISE EXCEPTION 'TELEPHONE_INVALIDE';
  END IF;

  v_email := v_tel_clean || '@amanii.app';

  -- Vérifier que le numéro n'est pas déjà utilisé
  IF EXISTS (SELECT 1 FROM auth.users WHERE email = v_email) THEN
    RAISE EXCEPTION 'TELEPHONE_DEJA_UTILISE';
  END IF;

  -- Code PIN 4 chiffres
  v_pin := lpad((floor(random() * 10000))::INT::TEXT, 4, '0');

  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    is_super_admin, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new,
    email_change, phone_change
  ) VALUES (
    '00000000-0000-0000-0000-000000000000',
    v_user_id, 'authenticated', 'authenticated',
    v_email, extensions.crypt(v_pin, extensions.gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}',
    jsonb_build_object('role', 'sage_femme', 'prenom', p_prenom, 'nom', p_nom),
    false,
    now(), now(),
    '', '', '', '', ''
  );

  INSERT INTO public.users (id, role, nom, prenom, diplome, contact, actif)
  VALUES (v_user_id, 'sage_femme', p_nom, p_prenom, p_diplome, p_telephone, true);

  RETURN jsonb_build_object(
    'id',        v_user_id,
    'telephone', p_telephone,
    'pin',       v_pin
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_sf_user(TEXT, TEXT, TEXT, TEXT) TO authenticated;
