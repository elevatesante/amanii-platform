-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 010 : Correctifs post-review Story 1.2
-- Applique sur la base existante les fixes identifiés lors
-- de la deuxième passe de code review (2026-06-20)
-- ═══════════════════════════════════════════════════════

-- ─── P1 : user_role() — ajout SET search_path (sécurité SECURITY DEFINER) ───
-- Sans search_path fixé, une injection de schéma peut retourner un rôle arbitraire
-- et court-circuiter l'intégralité des politiques RLS.
CREATE OR REPLACE FUNCTION public.user_role()
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
  SELECT role::TEXT FROM public.users WHERE id = auth.uid()
$$;

-- ─── P2 : rapports_conseil — colonne updated_at manquante ───
-- Requise par submit_rapport (008) : ON CONFLICT DO UPDATE SET updated_at = now().
-- Sans elle, toute double-soumission crash avec "column updated_at does not exist".
ALTER TABLE public.rapports_conseil
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- ─── P3 : Supprimer la politique d'INSERT direct SF sur rapports_conseil ───
-- La seule voie d'écriture autorisée est la RPC SECURITY DEFINER submit_rapport (008),
-- qui enforce les gardes : statut teleconseil = accepte, sf_id correct, gains, suivis.
-- Un INSERT direct POST /rest/v1/rapports_conseil bypasse toutes ces vérifications.
DROP POLICY IF EXISTS "rapports_sf_insert" ON public.rapports_conseil;

-- ─── P4 : Supprimer la politique d'UPDATE directe SF sur teleconseils ───
-- Les transitions de statut (accepte/refuse) passent par les RPCs accept_teleconseil
-- et refuse_teleconseil (007, SECURITY DEFINER). Un UPDATE direct permettrait à une SF
-- de corrompre n'importe quel champ de ses téléconseil rows (demande_id, ordre_dispatch…).
DROP POLICY IF EXISTS "teleconseils_sf_update" ON public.teleconseils;

-- ─── P5 : Remplacer dispos_sf_own (FOR ALL) par des politiques granulaires ───
-- L'ancienne politique FOR ALL permettait à une SF de supprimer ou modifier des créneaux
-- verrouillés (verrouille = true = téléconseil actif assigné), corrompant le dispatch.
DROP POLICY IF EXISTS "dispos_sf_own" ON public.disponibilites;

CREATE POLICY "dispos_sf_select" ON public.disponibilites FOR SELECT TO authenticated
  USING (sf_id = auth.uid() AND public.user_role() = 'sage_femme');

CREATE POLICY "dispos_sf_insert" ON public.disponibilites FOR INSERT TO authenticated
  WITH CHECK (sf_id = auth.uid() AND public.user_role() = 'sage_femme');

CREATE POLICY "dispos_sf_modify" ON public.disponibilites FOR UPDATE TO authenticated
  USING (sf_id = auth.uid() AND public.user_role() = 'sage_femme' AND NOT verrouille)
  WITH CHECK (sf_id = auth.uid() AND public.user_role() = 'sage_femme' AND NOT verrouille);

CREATE POLICY "dispos_sf_delete" ON public.disponibilites FOR DELETE TO authenticated
  USING (sf_id = auth.uid() AND public.user_role() = 'sage_femme' AND NOT verrouille);

-- ─── P6 : config — ajouter politique d'INSERT pour admin ───
-- La politique précédente ne couvrait que UPDATE. Sans INSERT, l'admin ne peut pas
-- ajouter de nouvelles clés de configuration via l'application (ex: nouveau tarif).
CREATE POLICY "config_admin_insert" ON public.config FOR INSERT TO authenticated
  WITH CHECK (public.user_role() = 'admin');

-- ─── P7 : ref_motifs et ref_professions — politiques d'écriture pour admin ───
-- Sans ces politiques, les catalogues de référence ne peuvent être mis à jour
-- qu'via des migrations SQL directes. L'admin doit pouvoir les gérer via l'interface.
CREATE POLICY "ref_motifs_admin_write" ON public.ref_motifs FOR ALL TO authenticated
  USING (public.user_role() = 'admin') WITH CHECK (public.user_role() = 'admin');

CREATE POLICY "ref_professions_admin_write" ON public.ref_professions FOR ALL TO authenticated
  USING (public.user_role() = 'admin') WITH CHECK (public.user_role() = 'admin');

-- ─── Note : contrainte UNIQUE suivis.rapport_conseil_id ───
-- Déjà appliquée par migration 009 (qui est maintenant idempotente via DO ... EXCEPTION).
-- Rien à faire ici.
