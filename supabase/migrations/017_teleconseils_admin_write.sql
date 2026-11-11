-- Migration 017 : l'admin doit pouvoir dispatcher depuis la file d'attente (comme la coordinatrice)
-- teleconseils_admin_read (SELECT seul) bloquait l'INSERT/UPDATE fait par le DispatchPanel pour un admin.

DROP POLICY IF EXISTS "teleconseils_admin_read" ON public.teleconseils;

CREATE POLICY "teleconseils_admin_all" ON public.teleconseils FOR ALL TO authenticated
  USING (public.user_role() = 'admin')
  WITH CHECK (public.user_role() = 'admin');
