-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 038 : Pays de la patiente + correction submit_rapport
-- ═══════════════════════════════════════════════════════
--
-- 1) Complète le triplet Pays/Ville/Commune de l'étape "La patiente" du questionnaire SF.
--    Ville reste dans rapports_conseil.ville (inchangé), Commune réutilise la colonne
--    rapports_conseil.quartier déjà existante mais jamais remplie jusqu'ici.
--
-- 2) BUG DÉCOUVERT le 2026-08-14 en préparant cette migration : il existe deux versions
--    de submit_rapport() en prod avec des signatures différentes (une avec p_diagnostic,
--    une sans). CREATE OR REPLACE ne peut pas changer la liste de paramètres d'une
--    fonction existante — il crée un nouvel overload à côté au lieu de remplacer l'ancien.
--    La migration 036 (rémunération SF basée sur le service payé, Écoute=1800/Conseil=900)
--    a recréé l'overload SANS p_diagnostic (obsolète, ajouté après par la 030) au lieu de
--    la version AVEC p_diagnostic — qui est la seule que le client appelle réellement
--    (src/features/sf/hooks/useReportForm.ts envoie toujours p_diagnostic). Résultat :
--    la logique de rémunération par service payé n'a jamais été active en pratique,
--    tous les gains SF ont continué à être calculés uniquement sur la durée d'appel
--    (>21min = 1800, sinon 900) même pour les consultations payées via Wave.
--    Cette migration supprime l'overload orphelin et fusionne les deux logiques dans la
--    seule version réellement appelée.

ALTER TABLE public.rapports_conseil ADD COLUMN pays TEXT;

-- Supprime l'overload obsolète (sans p_diagnostic, jamais appelé par le client).
DROP FUNCTION IF EXISTS public.submit_rapport(
  UUID, INT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT[],
  TEXT, INT, TEXT, TEXT, TEXT, JSONB, BOOLEAN, DATE
);

-- Supprime aussi l'overload intermédiaire (avec p_diagnostic, sans p_pays) — ajouter
-- p_pays crée de nouveau un overload distinct plutôt que de remplacer celui-ci (même
-- piège qu'au-dessus, à ne pas reproduire une 3e fois).
DROP FUNCTION IF EXISTS public.submit_rapport(
  UUID, INT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT[],
  TEXT, TEXT, INT, TEXT, TEXT, TEXT, JSONB, BOOLEAN, DATE
);

CREATE OR REPLACE FUNCTION public.submit_rapport(
  p_teleconseil_id   UUID,
  p_age              INT,
  p_sexe             TEXT,
  p_profession       TEXT,
  p_statut_marital   TEXT,
  p_pays             TEXT,
  p_ville            TEXT,
  p_quartier         TEXT,
  p_service          TEXT,
  p_motifs           TEXT[],
  p_diagnostic       TEXT,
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
  v_service_type      service_patiente;
  v_duree_s           INT;
  v_sf_id             UUID;
  v_montant           INT;
BEGIN
  v_sf_id := auth.uid();

  -- Guard : le téléconseil appartient à la SF connectée et est en statut accepte
  SELECT demande_id INTO v_demande_id
  FROM public.teleconseils
  WHERE id = p_teleconseil_id
    AND sf_id = v_sf_id
    AND statut = 'accepte';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Téléconseil introuvable ou non autorisé';
  END IF;

  -- Récupérer heure_arrivee_patiente, tel et service_type depuis demandes (@sensitive)
  SELECT heure_arrivee_patiente, tel, service_type
  INTO v_heure_arrivee, v_tel, v_service_type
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
    age, sexe, profession, statut_marital, pays, ville, quartier,
    service, motifs, diagnostic, type_echange, duree_appel,
    resultat, commentaires, source_decouverte, centres_orientes,
    suivi_recommande, date_suivi_suggeree,
    heure_completion, duree_totale_prise_en_charge_s
  )
  VALUES (
    p_teleconseil_id, v_sf_id,
    p_age, p_sexe, p_profession, p_statut_marital, p_pays, p_ville, p_quartier,
    p_service, p_motifs, p_diagnostic, p_type_echange, p_duree_appel,
    p_resultat,
    p_commentaires,
    p_source_decouverte,
    p_centres_orientes,
    p_suivi_recommande, p_date_suivi_suggeree,
    now(), v_duree_s
  )
  ON CONFLICT (teleconseil_id) DO UPDATE
    SET heure_completion = now(),  -- rapports_conseil n'a pas de colonne updated_at ; on touche une colonne réelle
        diagnostic       = EXCLUDED.diagnostic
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

  -- Enregistrer le gain de la SF pour ce téléconseil (idempotent — un seul gain par téléconseil)
  -- Tarif : service payé par la patiente (Écoute = 1800, Conseil = 900) si connu,
  -- sinon fallback sur la durée d'appel (demandes créées manuellement par la CC).
  v_montant := CASE
    WHEN v_service_type = 'ecoute'  THEN 1800
    WHEN v_service_type = 'conseil' THEN 900
    WHEN p_duree_appel > 21         THEN 1800
    ELSE 900
  END;
  INSERT INTO public.gains (sf_id, teleconseil_id, montant, mois)
  VALUES (v_sf_id, p_teleconseil_id, v_montant, date_trunc('month', now())::date)
  ON CONFLICT (teleconseil_id) DO NOTHING;

  -- Créer le suivi si recommandé (@sensitive : tel vient de demandes)
  IF p_suivi_recommande THEN
    INSERT INTO public.suivis (
      rapport_conseil_id, sf_initiale_id,
      tel,  -- @sensitive — jamais retourné au frontend
      date_suivi_suggeree, statut
    )
    VALUES (
      v_rapport_id, v_sf_id,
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
  UUID, INT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT[],
  TEXT, TEXT, INT, TEXT, TEXT, TEXT, JSONB, BOOLEAN, DATE
) TO authenticated;
