-- Correctif code review Story 2.3 : politique SELECT manquante pour sage_femme sur rapports_conseil
-- Sans cette politique, le JOIN `rapports_conseil(service, motifs)` dans useTeleconseils retourne
-- null silencieusement (RLS bloque PostgREST), rendant service/motif toujours "—" dans ConsultCard.
CREATE POLICY "rapports_sf_own_read" ON public.rapports_conseil FOR SELECT TO authenticated
  USING (sf_id = auth.uid() AND public.user_role() = 'sage_femme');
