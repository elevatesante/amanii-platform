-- Migration 022 : accept_teleconseil ne mettait à jour QUE teleconseils.statut, jamais
-- demandes.statut (qui restait bloqué à 'en_attente_sf'). Conséquence : côté coordinatrice,
-- impossible de distinguer dans « En consultation » une demande dont la SF a réellement
-- accepté (en train d'appeler la patiente) d'une demande où la SF n'a pas encore répondu —
-- les deux affichaient le même statut. Recrée la fonction pour synchroniser demandes.statut,
-- sur le même modèle que submit_rapport (migration 018) qui fait déjà ce pas pour 'realise'.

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
    AND  sf_id = auth.uid()        -- Sécurité : SF accède uniquement à ses propres dispatches
    AND  statut = 'en_attente_sf'  -- Idempotent : ne modifie rien si déjà traité
  RETURNING demande_id INTO v_demande_id;

  GET DIAGNOSTICS rows_updated = ROW_COUNT;
  IF rows_updated = 0 THEN
    RAISE EXCEPTION 'STALE_STATE: teleconseil introuvable, déjà traité ou expiré';
  END IF;

  -- Reflète l'acceptation côté demande pour que la coordinatrice distingue
  -- « en attente de réponse SF » de « SF en consultation » dans la file d'attente.
  UPDATE public.demandes
  SET statut = 'accepte', updated_at = now()
  WHERE id = v_demande_id;
END;
$$;
