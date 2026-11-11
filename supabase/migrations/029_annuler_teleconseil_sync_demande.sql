-- Migration 029 : annuler_teleconseil (SF annule une consultation déjà acceptée) ne mettait
-- à jour QUE teleconseils.statut ('non_realise'), jamais demandes.statut — qui restait
-- bloqué à 'accepte' indéfiniment. Conséquence : côté coordinatrice, la demande restait
-- affichée en « Consultation en cours » avec la SF (partie) toujours indiquée comme
-- assignée, sans aucun signal que la SF avait annulé de son côté (parfois des dizaines
-- d'heures plus tard). Recrée la fonction pour repasser la demande à 'a_faire' (comme le
-- fait déjà useReattributionAuto pour un timeout/refus), sur le même modèle que
-- accept_teleconseil (migration 022) et submit_rapport (migration 018).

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
  v_demande_id UUID;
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
    AND statut = 'accepte'
  RETURNING demande_id INTO v_demande_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TELECONSEIL_NON_TROUVE';
  END IF;

  -- Libère la demande pour qu'elle réapparaisse « à assigner » côté coordinatrice au lieu
  -- de rester bloquée en « Consultation en cours » avec une SF qui ne la traite plus.
  UPDATE public.demandes
  SET statut = 'a_faire', sf_assignee_id = NULL, updated_at = now()
  WHERE id = v_demande_id
    AND statut = 'accepte';
END;
$$;

GRANT EXECUTE ON FUNCTION public.annuler_teleconseil(UUID, TEXT) TO authenticated;
