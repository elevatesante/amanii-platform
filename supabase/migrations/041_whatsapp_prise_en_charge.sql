-- Migration 041 : reprise en main manuelle des conversations WhatsApp + rétention.
-- Demandé par Sophietall le 2026-08-16 après avoir testé l'écran admin des conversations.

CREATE TYPE statut_conversation_whatsapp AS ENUM (
  'bot', 'a_prendre_en_charge', 'assignee', 'en_cours', 'terminee'
);

ALTER TABLE public.whatsapp_conversations
  ADD COLUMN statut statut_conversation_whatsapp NOT NULL DEFAULT 'bot',
  ADD COLUMN assignee_id UUID REFERENCES public.users(id),
  ADD COLUMN assigned_at TIMESTAMPTZ;

-- Élargit l'accès en lecture (migration 040 : admin seul) à la coordinatrice, et ajoute
-- une policy d'écriture pour la prise en main / le statut / les réponses manuelles.
DROP POLICY IF EXISTS whatsapp_conversations_admin_read ON public.whatsapp_conversations;

CREATE POLICY whatsapp_conversations_read ON public.whatsapp_conversations
  FOR SELECT
  TO authenticated
  USING (user_role() IN ('admin', 'coordinatrice'));

CREATE POLICY whatsapp_conversations_update ON public.whatsapp_conversations
  FOR UPDATE
  TO authenticated
  USING (user_role() IN ('admin', 'coordinatrice'))
  WITH CHECK (user_role() IN ('admin', 'coordinatrice'));

-- Archive anonymisée : alimentée par le cron de purge (api/cron/check-delais.ts) avant
-- suppression de la conversation brute — jamais de tel ni de contenu de message ici.
CREATE TABLE public.whatsapp_conversations_archive (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nb_messages        INT NOT NULL,
  demande_id         UUID REFERENCES public.demandes(id),
  statut_final       statut_conversation_whatsapp NOT NULL,
  conversation_debut TIMESTAMPTZ NOT NULL,
  conversation_fin   TIMESTAMPTZ NOT NULL,
  archived_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.whatsapp_conversations_archive ENABLE ROW LEVEL SECURITY;

CREATE POLICY whatsapp_conversations_archive_read ON public.whatsapp_conversations_archive
  FOR SELECT
  TO authenticated
  USING (user_role() IN ('admin', 'coordinatrice'));

-- Durée de rétention en jours (Sophietall, 2026-08-16) — modifiable sans redéploiement.
INSERT INTO public.config (cle, valeur)
VALUES ('whatsapp_retention_days', '5')
ON CONFLICT (cle) DO NOTHING;

-- Fonction appelée par le cron : archive puis supprime les conversations plus vieilles
-- que la rétention configurée. SECURITY DEFINER pour contourner RLS (appelée par
-- supabaseAdmin/service_role de toute façon, mais garde la logique groupée en DB).
CREATE OR REPLACE FUNCTION public.purge_whatsapp_conversations()
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_retention_days INT;
  v_count INT;
BEGIN
  SELECT COALESCE(valeur::INT, 5) INTO v_retention_days
  FROM public.config WHERE cle = 'whatsapp_retention_days';

  WITH a_purger AS (
    SELECT * FROM public.whatsapp_conversations
    WHERE updated_at < now() - (v_retention_days || ' days')::interval
  ),
  archive AS (
    INSERT INTO public.whatsapp_conversations_archive
      (nb_messages, demande_id, statut_final, conversation_debut, conversation_fin)
    SELECT jsonb_array_length(messages), demande_id, statut, created_at, updated_at
    FROM a_purger
    RETURNING 1
  )
  DELETE FROM public.whatsapp_conversations
  WHERE tel IN (SELECT tel FROM a_purger);

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
