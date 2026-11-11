-- Migration 031 :
-- 1) Ajoute "test" aux motifs d'annulation (pour marquer une demande créée par erreur / test).
-- 2) Permet à l'admin (et uniquement l'admin, pas la coordinatrice) de corriger les champs
--    du rapport de consultation (rapports_conseil) déjà soumis par la SF, pour rattraper une
--    erreur de saisie — aucune UPDATE policy n'existait jusqu'ici sur cette table.

ALTER TYPE motif_annulation ADD VALUE IF NOT EXISTS 'test';

CREATE POLICY "rapports_admin_update" ON public.rapports_conseil FOR UPDATE TO authenticated
  USING (public.user_role() = 'admin')
  WITH CHECK (public.user_role() = 'admin');
