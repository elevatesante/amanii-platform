-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 052 : échec d'envoi des messages post-consultation
-- ═══════════════════════════════════════════════════════
-- Jusqu'ici, un échec d'envoi WhatsApp post-consultation (numéro invalide, erreur Twilio...)
-- était indiscernable d'un "pas encore traité" : notifie_post_consultation_at restait null
-- dans les deux cas, invisible en base comme en UI (Sophietall, 2026-08-28 — un numéro
-- tronqué avait fait échouer silencieusement tout l'envoi, sans que personne ne le sache).

ALTER TABLE public.rapports_conseil
  ADD COLUMN echec_notification_post_consultation_at TIMESTAMPTZ,      -- horodatage du dernier échec d'envoi
  ADD COLUMN echec_notification_post_consultation_detail TEXT;         -- message d'erreur brut, pour diagnostic
