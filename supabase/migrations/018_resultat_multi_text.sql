-- Migration 018 : le résultat du rapport est multi-sélection côté SF
-- (codes : resolu, orientation_centre, necessite_suivi, non_resolu — joints par ' | ')
-- L'enum resultat_rapport ne connaît que conseil_donne / orientation_centre / sans_suite,
-- donc le cast p_resultat::resultat_rapport faisait échouer TOUT envoi de rapport
-- (sauf le cas unique « orientation_centre »). On passe la colonne en TEXT.

ALTER TABLE public.rapports_conseil
  ALTER COLUMN resultat TYPE TEXT USING resultat::TEXT;

-- La migration 009 (contrainte unique sur suivis.rapport_conseil_id) n'avait pas été
-- appliquée en prod ; sans elle, le ON CONFLICT (rapport_conseil_id) de submit_rapport
-- échoue dès que la SF coche « Nécessite un suivi ». On la (r)ajoute ici, idempotent.
DO $$
BEGIN
  ALTER TABLE public.suivis
    ADD CONSTRAINT suivis_rapport_conseil_unique UNIQUE (rapport_conseil_id);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END
$$;

-- Recrée submit_rapport sans le cast enum sur p_resultat.
CREATE OR REPLACE FUNCTION public.submit_rapport(
  p_teleconseil_id   UUID,
  p_age              INT,
  p_sexe             TEXT,
  p_profession       TEXT,
  p_statut_marital   TEXT,
  p_ville            TEXT,
  p_quartier         TEXT,
  p_service          TEXT,
  p_motifs           TEXT[],
  p_type_echange     TEXT,
  p_duree_appel      INT,
  p_resultat         TEXT,
  p_commentaires     TEXT,
  p_source_decouverte TEXT,
  p_centres_orientes JSONB,
  p_suivi_recommande BOOLEAN,
  p_date_suivi_suggeree DATE
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rapport_id        UUID;
  v_demande_id        UUID;
  v_heure_arrivee     TIMESTAMPTZ;
  v_tel               TEXT;  -- @sensitive — jamais transmis au frontend
  v_duree_s           INT;
BEGIN
  -- Guard : le téléconseil appartient à la SF connectée et est en statut accepte
  SELECT demande_id INTO v_demande_id
  FROM public.teleconseils
  WHERE id = p_teleconseil_id
    AND sf_id = auth.uid()
    AND statut = 'accepte';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Téléconseil introuvable ou non autorisé';
  END IF;

  -- Récupérer heure_arrivee_patiente et tel depuis demandes (@sensitive)
  SELECT heure_arrivee_patiente, tel
  INTO v_heure_arrivee, v_tel
  FROM public.demandes
  WHERE id = v_demande_id;

  IF NOT FOUND OR v_heure_arrivee IS NULL THEN
    RAISE EXCEPTION 'Demande introuvable pour ce téléconseil';
  END IF;

  -- Calculer la durée totale de prise en charge (floor à 0 si heure_arrivee incohérente)
  v_duree_s := GREATEST(0, EXTRACT(EPOCH FROM (now() - v_heure_arrivee))::INT);

  -- Insérer le rapport — idempotent via ON CONFLICT
  INSERT INTO public.rapports_conseil (
    teleconseil_id, sf_id,
    age, sexe, profession, statut_marital, ville, quartier,
    service, motifs, type_echange, duree_appel,
    resultat, commentaires, source_decouverte, centres_orientes,
    suivi_recommande, date_suivi_suggeree,
    heure_completion, duree_totale_prise_en_charge_s
  )
  VALUES (
    p_teleconseil_id, auth.uid(),
    p_age, p_sexe, p_profession, p_statut_marital, p_ville, p_quartier,
    p_service, p_motifs, p_type_echange, p_duree_appel,
    p_resultat,
    p_commentaires,
    p_source_decouverte::source_decouverte,
    p_centres_orientes,
    p_suivi_recommande, p_date_suivi_suggeree,
    now(), v_duree_s
  )
  ON CONFLICT (teleconseil_id) DO UPDATE
    SET heure_completion = now()   -- rapports_conseil n'a pas de colonne updated_at ; on touche une colonne réelle
  RETURNING id INTO v_rapport_id;

  -- Mettre à jour le statut du téléconseil à realise
  UPDATE public.teleconseils
  SET statut       = 'realise',
      heure_action = now(),
      updated_at   = now()
  WHERE id = p_teleconseil_id
    AND statut = 'accepte';

  -- Faire passer la DEMANDE en "réalisé" pour qu'elle bascule dans « Terminé »
  -- côté coordinatrice (le tableau se base sur le statut de la demande).
  UPDATE public.demandes
  SET statut     = 'realise',
      updated_at = now()
  WHERE id = v_demande_id;

  -- Créer le suivi si recommandé (@sensitive : tel vient de demandes)
  IF p_suivi_recommande THEN
    INSERT INTO public.suivis (
      rapport_conseil_id, sf_initiale_id,
      tel,  -- @sensitive — jamais retourné au frontend
      date_suivi_suggeree, statut
    )
    VALUES (
      v_rapport_id, auth.uid(),
      v_tel,
      p_date_suivi_suggeree,
      'a_attribuer'
    )
    ON CONFLICT (rapport_conseil_id) DO NOTHING;
  END IF;

  RETURN v_rapport_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_rapport(
  UUID, INT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT,
  TEXT[], TEXT, INT, TEXT, TEXT, TEXT, JSONB,
  BOOLEAN, DATE
) TO authenticated;
