-- Migration 040 : whatsapp_conversations n'avait aucune policy RLS (RLS même pas activé
-- depuis la migration 031) — n'importe quel utilisateur authentifié (SF, coordinatrice,
-- admin) pouvait lire tout l'historique de conversation (numéros de tél + messages) via
-- le client Supabase. Corrigé à l'occasion de la vue admin des conversations du bot.
-- Le webhook (api/whatsapp/webhook.ts) utilise supabaseAdmin (service_role), qui
-- contourne RLS — non affecté par ce changement.

ALTER TABLE public.whatsapp_conversations ENABLE ROW LEVEL SECURITY;

CREATE POLICY whatsapp_conversations_admin_read ON public.whatsapp_conversations
  FOR SELECT
  TO authenticated
  USING (user_role() = 'admin'::text);
