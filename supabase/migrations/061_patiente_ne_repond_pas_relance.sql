-- Migration 061 : workflow "patiente ne répond pas" (Sophietall, 2026-09-17, avant le
-- lancement du chatbot).
--
-- Avant : quand la SF marquait "patiente ne répond pas", annuler_teleconseil() libérait la
-- demande IMMÉDIATEMENT (statut='a_faire', plus personne assignée) et la patiente recevait
-- un message passif ("dis-nous quand tu es dispo") — à elle de reprendre contact.
--
-- Nouveau : la demande reste assignée à CETTE sage-femme pendant 15 minutes
-- (demandes.attente_reponse_patiente_jusqua), le bot relance activement la patiente
-- ("réponds si tu es disponible"). Si elle répond dans les 15 min → la sage-femme est
-- notifiée de rappeler (webhook.ts::traiterReponsePatienteRelanceSf). Si elle ne répond
-- pas → le cron (check-delais.ts::verifierAttenteReponsePatiente) libère la demande vers la
-- file générale, exactement comme avant. L'historique (teleconseil statut 'non_realise',
-- action_sf 'patiente_ne_repond_pas') est conservé à l'identique.

ALTER TABLE public.demandes
  ADD COLUMN attente_reponse_patiente_jusqua TIMESTAMPTZ;

ALTER TABLE public.whatsapp_conversations
  DROP CONSTRAINT whatsapp_conversations_verification_en_attente_check;

ALTER TABLE public.whatsapp_conversations
  ADD CONSTRAINT whatsapp_conversations_verification_en_attente_check
  CHECK (verification_en_attente IN ('satisfaction', 'sf_contactee', 'patiente_relance_sf'));

CREATE OR REPLACE FUNCTION public.signaler_patiente_ne_repond_pas(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
DECLARE
  v_demande_id UUID;
BEGIN
  -- Historique conservé à l'identique (même statut/action_sf qu'avant cette migration) —
  -- seule la libération de la demande change (voir plus bas).
  UPDATE public.teleconseils
  SET
    statut       = 'non_realise',
    action_sf    = 'patiente_ne_repond_pas',
    heure_action = now(),
    updated_at   = now()
  WHERE id = p_id
    AND sf_id = auth.uid()
    AND statut = 'accepte'
  RETURNING demande_id INTO v_demande_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TELECONSEIL_NON_TROUVE';
  END IF;

  -- Ne libère PAS la demande — elle reste assignée à cette SF (statut/sf_assignee_id
  -- inchangés) pendant la fenêtre de relance patiente.
  UPDATE public.demandes
  SET attente_reponse_patiente_jusqua = now() + interval '15 minutes',
      updated_at = now()
  WHERE id = v_demande_id
    AND statut = 'accepte';
END;
$$;

GRANT EXECUTE ON FUNCTION public.signaler_patiente_ne_repond_pas(UUID) TO authenticated;
