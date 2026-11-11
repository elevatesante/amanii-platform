-- Migration 012 : Gestion des profils sages-femmes
-- RPCs : create_sf_user, deactivate_sf_user, reactivate_sf_user

-- 1.1 Activer pgcrypto (crypt + gen_salt pour bcrypt + gen_random_bytes pour password)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1.2 RPC create_sf_user (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.create_sf_user(
  p_nom     TEXT,
  p_prenom  TEXT,
  p_diplome TEXT DEFAULT NULL,
  p_contact TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
DECLARE
  v_user_id      UUID := gen_random_uuid();
  v_email        TEXT;
  v_password     TEXT;
  v_nom_clean    TEXT;
  v_prenom_clean TEXT;
  v_attempt      INT := 0;
  v_max_attempts INT := 5;
BEGIN
  IF public.user_role() NOT IN ('coordinatrice', 'admin') THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  -- Nettoyer les noms : garder lettres + accents, exclure × (U+00D7) et ÷ (U+00F7)
  v_nom_clean    := lower(regexp_replace(p_nom,    '[^a-zA-ZÀ-ÖØ-öø-ÿ]', '', 'g'));
  v_prenom_clean := lower(regexp_replace(p_prenom, '[^a-zA-ZÀ-ÖØ-öø-ÿ]', '', 'g'));

  -- Mot de passe 10 caractères : 6 hex CSPRNG + 4 chiffres
  v_password := upper(encode(gen_random_bytes(3), 'hex'))
             || lpad((floor(random() * 9999))::INT::TEXT, 4, '0');

  -- Email avec retry sur collision (max 5 tentatives)
  LOOP
    v_attempt := v_attempt + 1;
    v_email := 'sf.'
            || v_prenom_clean || '.' || v_nom_clean || '.'
            || lpad((floor(random() * 999999 + 1))::INT::TEXT, 6, '0')
            || '@amanii.app';

    BEGIN
      INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
        is_super_admin, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new,
        email_change, phone_change
      ) VALUES (
        '00000000-0000-0000-0000-000000000000',
        v_user_id, 'authenticated', 'authenticated',
        v_email, crypt(v_password, gen_salt('bf')),
        now(),
        '{"provider":"email","providers":["email"]}',
        jsonb_build_object('role', 'sage_femme', 'prenom', p_prenom, 'nom', p_nom),
        false,
        now(), now(),
        '', '', '', '', ''
      );
      EXIT; -- succès → sortir de la boucle
    EXCEPTION WHEN unique_violation THEN
      IF v_attempt >= v_max_attempts THEN
        RAISE EXCEPTION 'EMAIL_COLLISION_RETRY_EXHAUSTED';
      END IF;
      -- Réessayer avec un nouveau suffixe aléatoire
    END;
  END LOOP;

  INSERT INTO public.users (id, role, nom, prenom, diplome, contact, actif)
  VALUES (v_user_id, 'sage_femme', p_nom, p_prenom, p_diplome, p_contact, true);

  RETURN jsonb_build_object(
    'id',       v_user_id,
    'email',    v_email,
    'password', v_password
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_sf_user(TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- 1.3 RPC deactivate_sf_user (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.deactivate_sf_user(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
BEGIN
  IF public.user_role() NOT IN ('coordinatrice', 'admin') THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;
  -- Vérifie que c'est bien une SF (pas une coordinatrice)
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id AND role = 'sage_femme') THEN
    RAISE EXCEPTION 'NOT_SF';
  END IF;
  UPDATE public.users SET actif = false, updated_at = now() WHERE id = p_user_id;
  UPDATE auth.users SET banned_until = '2099-01-01 00:00:00+00' WHERE id = p_user_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.deactivate_sf_user(UUID) TO authenticated;

-- 1.4 RPC reactivate_sf_user (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.reactivate_sf_user(p_user_id UUID)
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
  UPDATE public.users SET actif = true, updated_at = now() WHERE id = p_user_id;
  UPDATE auth.users SET banned_until = NULL WHERE id = p_user_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.reactivate_sf_user(UUID) TO authenticated;
