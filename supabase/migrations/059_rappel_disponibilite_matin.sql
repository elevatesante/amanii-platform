-- Migration 059 : dédup des rappels matinaux de disponibilité envoyés aux sages-femmes.
--
-- Demandé par Sophietall le 2026-09-17, avant le lancement du chatbot : chaque matin, une
-- SF ayant déclaré au moins un créneau de disponibilité aujourd'hui reçoit un rappel push
-- ("Tu es toujours dispo aujourd'hui de [créneaux] ?") — objectif premier : qu'elle prenne
-- le réflexe de tenir ses créneaux à jour, pas (encore) un vrai mécanisme de confirmation
-- oui/non. Une ligne par SF et par jour, pour qu'un seul rappel parte même si le cron
-- (api/cron/check-delais.ts, toutes les 5 min) tourne plusieurs fois dans la même matinée.
-- Même pattern que cycles_rappels_envoyes (migration 049).

CREATE TABLE public.rappels_disponibilite_envoyes (
  id        UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  sf_id     UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  date      DATE        NOT NULL,
  envoye_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (sf_id, date)
);

ALTER TABLE public.rappels_disponibilite_envoyes ENABLE ROW LEVEL SECURITY;

CREATE POLICY rappels_disponibilite_envoyes_admin_read ON public.rappels_disponibilite_envoyes
  FOR SELECT
  TO authenticated
  USING (user_role() = 'admin'::text);
