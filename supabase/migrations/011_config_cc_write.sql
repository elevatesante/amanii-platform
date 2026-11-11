-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 011 : Autoriser CC à écrire le modèle de satisfaction
-- Requis pour Story 4.4 / FR-19 (ParametresPage)
-- ═══════════════════════════════════════════════════════

-- Permet à la coordinatrice de modifier uniquement modele_message_satisfaction
CREATE POLICY "config_cc_write" ON public.config FOR UPDATE TO authenticated
  USING (public.user_role() = 'coordinatrice' AND cle = 'modele_message_satisfaction')
  WITH CHECK (public.user_role() = 'coordinatrice' AND cle = 'modele_message_satisfaction');
