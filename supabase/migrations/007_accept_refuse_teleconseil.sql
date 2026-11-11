-- Migration 007 : RPCs SECURITY DEFINER pour acceptation et refus d'un téléconseil
-- La SF n'a que SELECT sur teleconseils (RLS 002), ces fonctions contournent en tant que SECURITY DEFINER

CREATE OR REPLACE FUNCTION public.accept_teleconseil(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  rows_updated INT;
BEGIN
  UPDATE public.teleconseils
  SET    statut = 'accepte',
         action_sf = 'accepte',
         heure_action = now(),
         updated_at = now()
  WHERE  id = p_id
    AND  sf_id = auth.uid()        -- Sécurité : SF accède uniquement à ses propres dispatches
    AND  statut = 'en_attente_sf'; -- Idempotent : ne modifie rien si déjà traité

  GET DIAGNOSTICS rows_updated = ROW_COUNT;
  IF rows_updated = 0 THEN
    RAISE EXCEPTION 'STALE_STATE: teleconseil introuvable, déjà traité ou expiré';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.refuse_teleconseil(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  rows_updated INT;
BEGIN
  UPDATE public.teleconseils
  SET    statut = 'timeout_sf',    -- SF refusé → même état qu'un timeout (Story 4.3 gère la réattribution)
         action_sf = 'refuse',     -- Distingue refus explicite du timeout automatique
         heure_action = now(),
         updated_at = now()
  WHERE  id = p_id
    AND  sf_id = auth.uid()
    AND  statut = 'en_attente_sf';

  GET DIAGNOSTICS rows_updated = ROW_COUNT;
  IF rows_updated = 0 THEN
    RAISE EXCEPTION 'STALE_STATE: teleconseil introuvable, déjà traité ou expiré';
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.accept_teleconseil(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.refuse_teleconseil(UUID) TO authenticated;
