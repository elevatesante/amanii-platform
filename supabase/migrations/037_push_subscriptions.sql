-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 037 : Notifications push (Web Push / VAPID)
-- ═══════════════════════════════════════════════════════
--
-- Un utilisateur (SF, coordinatrice, admin) peut avoir plusieurs abonnements
-- (un par appareil/navigateur). L'envoi se fait server-side via service_role
-- (api/_lib/pushNotifications.ts) — jamais de session côté patiente ici,
-- réservé aux comptes internes.

CREATE TABLE public.push_subscriptions (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint    TEXT        NOT NULL UNIQUE,
  p256dh      TEXT        NOT NULL,
  auth_key    TEXT        NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_push_subscriptions_user_id ON public.push_subscriptions(user_id);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

-- Chaque utilisateur gère uniquement ses propres abonnements (mêmes principes
-- que le reste du schéma, cf. 002_rls_policies.sql). Pas d'accès CC/Admin ici :
-- ce ne sont pas des données opérationnelles à consulter, service_role suffit
-- pour l'envoi.
CREATE POLICY "push_subscriptions_own_select" ON public.push_subscriptions FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "push_subscriptions_own_insert" ON public.push_subscriptions FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "push_subscriptions_own_update" ON public.push_subscriptions FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY "push_subscriptions_own_delete" ON public.push_subscriptions FOR DELETE TO authenticated
  USING (user_id = auth.uid());
