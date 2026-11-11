-- Migration 069 : tarif Carte Jeune (Sophietall, 2026-09-24, convention Carte Jeune).
-- Une patiente arrivée par le lien Carte Jeune (whatsapp_conversations.source =
-- 'carte-jeune', migration 068) et qui n'a encore jamais eu de demande chez Amanii paie
-- Conseil 900 F / Écoute 1800 F au lieu de 1000 F / 2000 F. Ensuite, tarif normal.
-- Logique dans api/whatsapp/webhook.ts (tarifCarteJeune).

ALTER TABLE public.paiements_patientes
  ADD COLUMN tarif TEXT NOT NULL DEFAULT 'normal' CHECK (tarif IN ('normal', 'carte_jeune'));

INSERT INTO public.config (cle, valeur) VALUES
  ('tarif_patiente_conseil_carte_jeune', '900'),
  ('tarif_patiente_ecoute_carte_jeune', '1800'),
  ('wave_lien_conseil_carte_jeune', 'https://pay.wave.com/m/M_ci_CBCX7YCUlWTv/c/ci/?amount=900'),
  ('wave_lien_ecoute_carte_jeune', 'https://pay.wave.com/m/M_ci_CBCX7YCUlWTv/c/ci/?amount=1800')
ON CONFLICT (cle) DO UPDATE SET valeur = EXCLUDED.valeur, updated_at = now();
