-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 048 : possibilité d'annuler un suivi
-- ═══════════════════════════════════════════════════════
--
-- Trouvé le 2026-08-21 (Sophietall) : aucune option d'annulation n'existait pour les
-- "Suivis" (contrairement aux nouvelles demandes, qui ont déjà motif_annulation) — le
-- panneau "Attribuer un suivi" ne permettait que d'assigner à une sage-femme.

ALTER TYPE public.statut_suivi ADD VALUE 'annule';

ALTER TABLE public.suivis
  ADD COLUMN motif_annulation       motif_annulation,  -- même enum que demandes.motif_annulation
  ADD COLUMN motif_annulation_autre TEXT;
