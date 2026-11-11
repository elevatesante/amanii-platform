-- Migration 062 : dispatch automatique (Sophietall, 2026-09-19 — feu vert donné après
-- l'audit du soir : le vrai goulot d'étranglement pour scaler n'était pas les
-- notifications mais l'absence totale d'auto-dispatch, tout reposait sur la coordinatrice).
--
-- Modèle retenu : diffusion à TOUTES les sages-femmes disponibles sur le créneau en cours
-- (14 SF connues — pas besoin d'un tirage séquentiel), premier arrivé accepte
-- (api/_lib/dispatch.ts calcule les candidates et insère un teleconseil 'en_attente_sf'
-- par SF). Cette migration adapte accept_teleconseil et refuse_teleconseil, jusqu'ici
-- pensées pour un dispatch à une seule SF à la fois :
--
-- - accept_teleconseil : réclame maintenant la demande de façon atomique
--   (UPDATE ... WHERE statut='en_attente_sf', 0 ligne affectée = une autre SF a été plus
--   rapide → la transaction entière échoue et rien n'est modifié) et annule tous les
--   autres téléconseils encore en attente pour la même demande (statut 'non_realise',
--   action_sf 'deja_prise_par_autre').
-- - refuse_teleconseil : ne touchait jusqu'ici QUE le téléconseil, jamais la demande —
--   avec un seul candidat, il fallait qu'un humain remarque le refus et relance à la main
--   (useReattributionAuto). Repasse maintenant la demande à 'a_faire' automatiquement,
--   mais seulement si c'était le DERNIER candidat encore en attente (les autres peuvent
--   encore accepter) — le cron (check-delais.ts::rebroadcastDemandesAFaire) la
--   rediffusera alors à toutes les SF disponibles.

CREATE OR REPLACE FUNCTION public.accept_teleconseil(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  rows_updated INT;
  v_demande_id UUID;
BEGIN
  UPDATE public.teleconseils
  SET    statut = 'accepte',
         action_sf = 'accepte',
         heure_action = now(),
         updated_at = now()
  WHERE  id = p_id
    AND  sf_id = auth.uid()
    AND  statut = 'en_attente_sf'
  RETURNING demande_id INTO v_demande_id;

  GET DIAGNOSTICS rows_updated = ROW_COUNT;
  IF rows_updated = 0 THEN
    RAISE EXCEPTION 'STALE_STATE: teleconseil introuvable, déjà traité ou expiré';
  END IF;

  -- Réclame la demande de façon atomique — si une autre SF a accepté une fraction de
  -- seconde avant (diffusion à plusieurs candidates), cette UPDATE n'affecte aucune ligne
  -- et l'exception fait tout annuler, y compris la mise à jour du téléconseil ci-dessus.
  UPDATE public.demandes
  SET statut = 'accepte', sf_assignee_id = auth.uid(), updated_at = now()
  WHERE id = v_demande_id
    AND statut = 'en_attente_sf';

  GET DIAGNOSTICS rows_updated = ROW_COUNT;
  IF rows_updated = 0 THEN
    RAISE EXCEPTION 'DEMANDE_DEJA_PRISE: une autre sage-femme a déjà accepté cette demande';
  END IF;

  -- Les autres candidates encore en attente pour cette demande ne sont plus concernées.
  UPDATE public.teleconseils
  SET statut = 'non_realise', action_sf = 'deja_prise_par_autre', heure_action = now(), updated_at = now()
  WHERE demande_id = v_demande_id
    AND statut = 'en_attente_sf'
    AND id != p_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.refuse_teleconseil(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  rows_updated       INT;
  v_demande_id       UUID;
  v_candidats_restants INT;
BEGIN
  UPDATE public.teleconseils
  SET    statut = 'timeout_sf',
         action_sf = 'refuse',
         heure_action = now(),
         updated_at = now()
  WHERE  id = p_id
    AND  sf_id = auth.uid()
    AND  statut = 'en_attente_sf'
  RETURNING demande_id INTO v_demande_id;

  GET DIAGNOSTICS rows_updated = ROW_COUNT;
  IF rows_updated = 0 THEN
    RAISE EXCEPTION 'STALE_STATE: teleconseil introuvable, déjà traité ou expiré';
  END IF;

  SELECT COUNT(*) INTO v_candidats_restants
  FROM public.teleconseils
  WHERE demande_id = v_demande_id AND statut = 'en_attente_sf';

  -- Dernière candidate à refuser : repasse la demande "à faire" pour rediffusion par le
  -- cron. Si d'autres candidates sont encore en attente, on ne touche à rien — l'une
  -- d'elles peut encore accepter.
  IF v_candidats_restants = 0 THEN
    UPDATE public.demandes
    SET statut = 'a_faire', updated_at = now()
    WHERE id = v_demande_id AND statut = 'en_attente_sf';
  END IF;
END;
$$;
