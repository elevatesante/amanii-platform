-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 086 : Carte Jeune à moitié prix + relance des liens de paiement (Sophietall, 2026-11-01)
-- ═══════════════════════════════════════════════════════
-- Après l'étude des conversations (0 paiement depuis le 26/10) :
--   - Carte Jeune à moitié prix, pour tester : Conseil 500 F (au lieu de 900), Écoute 1 000 F (au lieu de 1 800).
--     Le gain de la SF ne change pas (submit_rapport : Conseil 900 F, Écoute 1 800 F).
--   - relance_envoyee_at : une seule relance douce par lien resté sans suite (api/cron/check-delais.ts).

INSERT INTO public.config (cle, valeur) VALUES
  ('tarif_patiente_conseil_carte_jeune', '500'),
  ('tarif_patiente_ecoute_carte_jeune', '1000'),
  ('wave_lien_conseil_carte_jeune', 'https://pay.wave.com/m/M_ci_CBCX7YCUlWTv/c/ci/?amount=500'),
  ('wave_lien_ecoute_carte_jeune', 'https://pay.wave.com/m/M_ci_CBCX7YCUlWTv/c/ci/?amount=1000')
ON CONFLICT (cle) DO UPDATE SET valeur = EXCLUDED.valeur;

ALTER TABLE public.paiements_patientes
  ADD COLUMN IF NOT EXISTS relance_envoyee_at TIMESTAMPTZ;
