-- Permet à l'admin de supprimer entièrement une demande (et sa chaîne teleconseils/
-- rapport/suivi) pour corriger une erreur de saisie ou nettoyer une entrée de test.
-- Bloqué si un gain (rémunération SF) existe déjà sur la chaîne, pour ne jamais
-- effacer silencieusement un montant dû ou versé à une sage-femme.
CREATE OR REPLACE FUNCTION public.admin_delete_demande(p_demande_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_teleconseil_ids UUID[];
  v_rapport_ids UUID[];
BEGIN
  IF public.user_role() <> 'admin' THEN
    RAISE EXCEPTION 'Seul un administrateur peut supprimer une demande.';
  END IF;

  SELECT array_agg(id) INTO v_teleconseil_ids
  FROM public.teleconseils WHERE demande_id = p_demande_id;

  IF v_teleconseil_ids IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.gains WHERE teleconseil_id = ANY(v_teleconseil_ids)
  ) THEN
    RAISE EXCEPTION 'Impossible de supprimer : cette consultation a généré une rémunération pour la sage-femme. Utilisez la modification à la place.';
  END IF;

  IF v_teleconseil_ids IS NOT NULL THEN
    SELECT array_agg(id) INTO v_rapport_ids
    FROM public.rapports_conseil WHERE teleconseil_id = ANY(v_teleconseil_ids);

    IF v_rapport_ids IS NOT NULL THEN
      DELETE FROM public.suivis WHERE rapport_conseil_id = ANY(v_rapport_ids);
    END IF;

    DELETE FROM public.rapports_conseil WHERE teleconseil_id = ANY(v_teleconseil_ids);
  END IF;

  DELETE FROM public.teleconseils WHERE demande_id = p_demande_id;
  DELETE FROM public.demandes WHERE id = p_demande_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_delete_demande(UUID) TO authenticated;
