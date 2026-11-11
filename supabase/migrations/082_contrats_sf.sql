-- Migration 082 : contrats des sages-femmes dans l'appli (Sophietall, 2026-10-26).
--
-- Remplace le Google Form de septembre : la sage-femme lit et signe son contrat dans son appli
-- (rubrique « Mon contrat »), le PDF est généré à la demande à partir de cette ligne (rien à
-- stocker). La coordinatrice et l'admin voient qui a signé, et cochent elles-mêmes « message
-- envoyé » et « PDF partagé » (messages WhatsApp envoyés à la main depuis leur téléphone).

CREATE TABLE IF NOT EXISTS public.contrats_sf (
  id                 UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  sf_id              UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  periode            TEXT        NOT NULL,           -- ex. '2026-10-26_2026-12-15'
  nom_complet        TEXT,
  numero_ordre       TEXT,
  experience         TEXT,
  etablissement      TEXT,
  ville              TEXT,
  telephone          TEXT,
  signe_le           TIMESTAMPTZ,
  message_envoye_le  TIMESTAMPTZ,                    -- coché par la coordinatrice / l'admin
  pdf_partage_le     TIMESTAMPTZ,                    -- coché par la coordinatrice / l'admin
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (sf_id, periode)
);

ALTER TABLE public.contrats_sf ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS contrats_sf_lecture ON public.contrats_sf;
CREATE POLICY contrats_sf_lecture ON public.contrats_sf
  FOR SELECT TO authenticated
  USING (sf_id = auth.uid() OR COALESCE(user_role(), '') IN ('admin', 'coordinatrice'));

DROP POLICY IF EXISTS contrats_sf_equipe_ajout ON public.contrats_sf;
CREATE POLICY contrats_sf_equipe_ajout ON public.contrats_sf
  FOR INSERT TO authenticated
  WITH CHECK (COALESCE(user_role(), '') IN ('admin', 'coordinatrice'));

DROP POLICY IF EXISTS contrats_sf_equipe_maj ON public.contrats_sf;
CREATE POLICY contrats_sf_equipe_maj ON public.contrats_sf
  FOR UPDATE TO authenticated
  USING (COALESCE(user_role(), '') IN ('admin', 'coordinatrice'))
  WITH CHECK (COALESCE(user_role(), '') IN ('admin', 'coordinatrice'));

-- Signature par la sage-femme elle-même : seulement sa ligne, une seule fois.
CREATE OR REPLACE FUNCTION public.signer_contrat_sf(
  p_periode       TEXT,
  p_nom_complet   TEXT,
  p_numero_ordre  TEXT,
  p_experience    TEXT,
  p_etablissement TEXT,
  p_ville         TEXT,
  p_telephone     TEXT
)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_signe TIMESTAMPTZ;
BEGIN
  IF COALESCE(user_role(), '') <> 'sage_femme' THEN
    RAISE EXCEPTION 'Réservé aux sages-femmes';
  END IF;
  IF COALESCE(trim(p_nom_complet), '') = '' OR COALESCE(trim(p_numero_ordre), '') = ''
     OR COALESCE(trim(p_etablissement), '') = '' OR COALESCE(trim(p_ville), '') = ''
     OR COALESCE(trim(p_telephone), '') = '' OR COALESCE(trim(p_experience), '') = '' THEN
    RAISE EXCEPTION 'Merci de remplir tous les champs';
  END IF;

  INSERT INTO public.contrats_sf (sf_id, periode, nom_complet, numero_ordre, experience,
                                  etablissement, ville, telephone, signe_le)
  VALUES (auth.uid(), p_periode, trim(p_nom_complet), trim(p_numero_ordre), trim(p_experience),
          trim(p_etablissement), trim(p_ville), trim(p_telephone), now())
  ON CONFLICT (sf_id, periode) DO UPDATE
    SET nom_complet   = EXCLUDED.nom_complet,
        numero_ordre  = EXCLUDED.numero_ordre,
        experience    = EXCLUDED.experience,
        etablissement = EXCLUDED.etablissement,
        ville         = EXCLUDED.ville,
        telephone     = EXCLUDED.telephone,
        signe_le      = EXCLUDED.signe_le,
        updated_at    = now()
    WHERE public.contrats_sf.signe_le IS NULL
  RETURNING signe_le INTO v_signe;

  IF v_signe IS NULL THEN
    RAISE EXCEPTION 'Contrat déjà signé';
  END IF;
  RETURN v_signe;
END;
$$;

REVOKE ALL ON FUNCTION public.signer_contrat_sf(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.signer_contrat_sf(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
