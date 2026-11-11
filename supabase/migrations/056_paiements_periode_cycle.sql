-- Migration 056 : rattacher chaque versement au CYCLE DE PAIE qu'il règle.
--
-- Jusqu'ici `paiements` ne portait qu'un `mois` (1er jour d'un mois calendaire). Or les
-- cycles de paie d'Amanii sont des fenêtres de dates irrégulières choisies à la main
-- (ex. P1 = 6 avr → 16 mai, P2 = 17 mai → 2 juil, P3 = 3 juil → 3 août) qui traversent les
-- mois. Impossible dans ce modèle de dire « versé POUR le travail du 3 août au 3 septembre ».
--
-- On ajoute donc la fenêtre du cycle sur chaque versement. NULL = versement historique
-- (avant cette migration) : ceux-là restent rattachés à leur `mois` pour la réconciliation.

ALTER TABLE public.paiements
  ADD COLUMN IF NOT EXISTS periode_debut DATE,
  ADD COLUMN IF NOT EXISTS periode_fin   DATE;

COMMENT ON COLUMN public.paiements.periode_debut IS
  'Premier jour du cycle de paie que ce versement règle (inclus). NULL pour les versements enregistrés avant la migration 056.';
COMMENT ON COLUMN public.paiements.periode_fin IS
  'Dernier jour du cycle de paie que ce versement règle (inclus). NULL pour les versements enregistrés avant la migration 056.';

-- Cohérence : soit les deux bornes sont renseignées, soit aucune ; et debut <= fin.
ALTER TABLE public.paiements
  DROP CONSTRAINT IF EXISTS paiements_periode_coherente;
ALTER TABLE public.paiements
  ADD CONSTRAINT paiements_periode_coherente CHECK (
    (periode_debut IS NULL AND periode_fin IS NULL)
    OR (periode_debut IS NOT NULL AND periode_fin IS NOT NULL AND periode_debut <= periode_fin)
  );

CREATE INDEX IF NOT EXISTS idx_paiements_periode
  ON public.paiements(periode_debut, periode_fin);
