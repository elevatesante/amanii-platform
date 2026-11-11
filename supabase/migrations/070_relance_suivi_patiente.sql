-- Migration 070 : message automatique à la patiente le jour du suivi recommandé par la
-- sage-femme (Sophietall, 2026-09-24). Le cron (api/cron/check-delais.ts,
-- relancerSuivisDuJour) écrit à la patiente le matin de suivis.date_suivi_suggeree ; sa
-- réponse est interceptée par le bot (verification_en_attente = 'suivi_du_jour') et
-- prévient la coordinatrice, qui attribue le suivi comme d'habitude.

ALTER TABLE public.suivis
  ADD COLUMN patiente_relancee_at   TIMESTAMPTZ,  -- message du jour J envoyé
  ADD COLUMN patiente_disponible_at TIMESTAMPTZ;  -- la patiente a répondu être disponible

ALTER TABLE public.whatsapp_conversations
  DROP CONSTRAINT whatsapp_conversations_verification_en_attente_check;

ALTER TABLE public.whatsapp_conversations
  ADD CONSTRAINT whatsapp_conversations_verification_en_attente_check
  CHECK (verification_en_attente IN ('satisfaction', 'sf_contactee', 'patiente_relance_sf', 'suivi_du_jour'));
