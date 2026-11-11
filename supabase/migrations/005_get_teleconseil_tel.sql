-- @sensitive : accès contrôlé au numéro patiente pour les SF
CREATE OR REPLACE FUNCTION public.get_teleconseil_tel(p_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tel    TEXT;
  v_statut statut_teleconseil;
  v_sf_id  UUID;
BEGIN
  SELECT tc.sf_id, tc.statut, d.tel
  INTO   v_sf_id, v_statut, v_tel
  FROM   public.teleconseils tc
  JOIN   public.demandes d ON d.id = tc.demande_id
  WHERE  tc.id = p_id;

  -- Sécurité : SF accède uniquement à ses propres dispatch
  IF v_sf_id IS DISTINCT FROM auth.uid() THEN
    RETURN NULL;
  END IF;

  IF v_tel IS NULL THEN RETURN NULL; END IF;

  -- Rapport soumis → numéro définitivement masqué (NFR-4)
  IF v_statut = 'realise' THEN RETURN '•• •• •• ••'; END IF;

  -- Statut accepte → numéro complet visible temporairement
  IF v_statut = 'accepte' THEN RETURN v_tel; END IF; -- @sensitive

  -- Autres statuts → masqué partiellement (+225 07 •• •• 42)
  -- Si le format ne correspond pas au pattern, masquer complètement par sécurité (NFR-4)
  IF v_tel ~ '^(\+?\d{1,4}\s?\d{2})\s?\d{2}\s?\d{2}\s?(\d{2})$' THEN
    RETURN regexp_replace(
      v_tel,
      '^(\+?\d{1,4}\s?\d{2})\s?\d{2}\s?\d{2}\s?(\d{2})$',
      '\1 •• •• \2'
    );
  END IF;
  RETURN '•• •• •• ••';
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_teleconseil_tel(UUID) TO authenticated;
