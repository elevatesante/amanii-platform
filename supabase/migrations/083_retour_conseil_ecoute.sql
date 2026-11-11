-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 083 : retour des deux séances Conseil / Écoute (Sophietall, 2026-10-28)
-- ═══════════════════════════════════════════════════════
-- Fin de l'offre unique « Échange 20 min » (migration 080). Le bot choisit la séance selon le sujet :
--   - Conseil (santé sexuelle et reproductive), 15 min : patiente 1 000 F (900 F Carte Jeune), SF 900 F ;
--   - Écoute (bien-être mental), 30 min : patiente 2 000 F (1 800 F Carte Jeune), SF 1 800 F.
-- Les tarifs et liens Wave conseil/ecoute existent déjà dans config (migrations 067/069) : on les
-- remet à leur valeur au cas où. Les anciennes demandes « echange » restent payées 900 F à la SF.

INSERT INTO public.config (cle, valeur) VALUES
  ('tarif_patiente_conseil', '1000'),
  ('tarif_patiente_ecoute', '2000'),
  ('tarif_patiente_conseil_carte_jeune', '900'),
  ('tarif_patiente_ecoute_carte_jeune', '1800'),
  ('wave_lien_conseil', 'https://pay.wave.com/m/M_ci_CBCX7YCUlWTv/c/ci/?amount=1000'),
  ('wave_lien_ecoute', 'https://pay.wave.com/m/M_ci_CBCX7YCUlWTv/c/ci/?amount=2000'),
  ('wave_lien_conseil_carte_jeune', 'https://pay.wave.com/m/M_ci_CBCX7YCUlWTv/c/ci/?amount=900'),
  ('wave_lien_ecoute_carte_jeune', 'https://pay.wave.com/m/M_ci_CBCX7YCUlWTv/c/ci/?amount=1800')
ON CONFLICT (cle) DO UPDATE SET valeur = EXCLUDED.valeur;

-- Repris tel quel de la version en production (2026-10-28) ; seul l'ordre du calcul du gain change :
-- le service payé (Écoute 1 800 / Conseil 900) passe avant le tarif unique de l'échange.
CREATE OR REPLACE FUNCTION public.submit_rapport(p_teleconseil_id uuid, p_age integer, p_sexe text, p_profession text, p_statut_marital text, p_pays text, p_ville text, p_quartier text, p_service text, p_motifs text[], p_diagnostic text, p_type_echange text, p_duree_appel integer, p_resultat text, p_commentaires text, p_source_decouverte text, p_centres_orientes jsonb, p_suivi_recommande boolean, p_date_suivi_suggeree date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_rapport_id        UUID;
  v_demande_id        UUID;
  v_statut             TEXT;
  v_owner_sf_id        UUID;
  v_heure_arrivee     TIMESTAMPTZ;
  v_tel               TEXT;  -- @sensitive — jamais transmis au frontend
  v_service_type      service_patiente;
  v_duree_s           INT;
  v_sf_id             UUID;
  v_montant           INT;
BEGIN
  v_sf_id := auth.uid();

  -- Guard : le téléconseil existe et appartient à la SF connectée
  SELECT demande_id, statut, sf_id INTO v_demande_id, v_statut, v_owner_sf_id
  FROM public.teleconseils
  WHERE id = p_teleconseil_id;

  IF NOT FOUND OR v_owner_sf_id IS DISTINCT FROM v_sf_id THEN
    RAISE EXCEPTION 'Téléconseil introuvable ou non autorisé';
  END IF;

  -- Renvoi après succès déjà enregistré : idempotent, on renvoie le rapport existant.
  IF v_statut = 'realise' THEN
    SELECT id INTO v_rapport_id
    FROM public.rapports_conseil
    WHERE teleconseil_id = p_teleconseil_id;

    IF FOUND THEN
      RETURN v_rapport_id;
    END IF;

    RAISE EXCEPTION 'Téléconseil introuvable ou non autorisé';
  END IF;

  IF v_statut <> 'accepte' THEN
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
  -- Dès le lancement du payant (config paiement_actif = 'true', signal de Sophietall) :
  -- tarif unique tarif_sf_echange (900 F) quoi qu'il arrive, durée et service ignorés
  -- (décision du 2026-10-19).
  v_montant := CASE
    WHEN v_service_type = 'ecoute'  THEN 1800
    WHEN v_service_type = 'conseil' THEN 900
    WHEN (SELECT valeur FROM public.config WHERE cle = 'paiement_actif') = 'true'
      THEN COALESCE((SELECT NULLIF(valeur, '')::INT FROM public.config WHERE cle = 'tarif_sf_echange'), 900)
    WHEN p_duree_appel > 21         THEN 1800
    ELSE 900
  END;
  INSERT INTO public.gains (sf_id, teleconseil_id, montant, mois)
  VALUES (v_sf_id, p_teleconseil_id, v_montant, date_trunc('month', now())::date)
  ON CONFLICT (teleconseil_id) DO NOTHING;

  -- Ce téléconseil clôture-t-il un suivi (rendez-vous de rappel) en cours ? Si oui, on le
  -- marque réalisé — sans ça il restait affiché "Attribué" pour toujours (bug du 2026-08-18).
  UPDATE public.suivis
  SET statut     = 'realise',
      updated_at = now()
  WHERE teleconseil_id = p_teleconseil_id
    AND statut = 'attribue';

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
$function$;
