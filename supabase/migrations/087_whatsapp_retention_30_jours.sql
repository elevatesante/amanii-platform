-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 087 : conservation des conversations WhatsApp 5 → 30 jours (Sophietall, 2026-11-01)
-- ═══════════════════════════════════════════════════════
-- Les 5 jours (migration 041) étaient un choix interne, pas une contrainte légale. 30 jours
-- permettent d'étudier un mois de conversations et de suivre une patiente qui revient.
-- Durée à reporter dans la déclaration ARTCI.

UPDATE public.config SET valeur = '30' WHERE cle = 'whatsapp_retention_days';
