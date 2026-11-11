-- Migration 015 : RPC pour qu'une SF annule une consultation acceptée
CREATE OR REPLACE FUNCTION public.annuler_teleconseil(
  p_id     UUID,
  p_raison TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
DECLARE
  v_raisons TEXT[] := ARRAY[
    'patiente_ne_repond_pas',
    'numero_incorrect',
    'deja_prise_en_charge'
  ];
BEGIN
  IF p_raison != ALL(v_raisons) THEN
    RAISE EXCEPTION 'RAISON_INVALIDE';
  END IF;

  UPDATE public.teleconseils
  SET
    statut    = 'non_realise',
    action_sf = p_raison
  WHERE id = p_id
    AND sf_id = auth.uid()
    AND statut = 'accepte';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TELECONSEIL_NON_TROUVE';
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.annuler_teleconseil(UUID, TEXT) TO authenticated;
