-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 002 : Row Level Security
-- FICHIER ACCÈDE À DES CHAMPS @sensitive (tel)
-- Ne pas utiliser en dehors du contexte coordinatrice/admin
-- Conformément à NFR-4 et ARCH-13
-- ═══════════════════════════════════════════════════════

-- ═══════════════════════════════════════════════════════
-- ACTIVER RLS SUR TOUTES LES TABLES
-- ═══════════════════════════════════════════════════════

ALTER TABLE public.users                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.demandes               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disponibilites         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teleconseils           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rapports_conseil       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gains                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paiements              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.formations             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.formations_completions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.centres_sante          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suivis                 ENABLE ROW LEVEL SECURITY;

-- ═══════════════════════════════════════════════════════
-- POLITIQUES : users
-- ═══════════════════════════════════════════════════════

-- SF voit sa propre ligne + liste minimale des SF actives
CREATE POLICY "users_sf_select" ON public.users FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.user_role() IN ('coordinatrice', 'admin'));

-- CC modifie les profils SF uniquement
CREATE POLICY "users_cc_update_sf" ON public.users FOR UPDATE TO authenticated
  USING (public.user_role() = 'coordinatrice' AND role = 'sage_femme')
  WITH CHECK (public.user_role() = 'coordinatrice' AND role = 'sage_femme');

-- Admin plein accès
CREATE POLICY "users_admin_all" ON public.users FOR ALL TO authenticated
  USING (public.user_role() = 'admin');

-- ═══════════════════════════════════════════════════════
-- POLITIQUES : demandes  (champ tel — accès très restrictif)
-- SF : ZÉRO accès — aucune politique SELECT pour sage_femme
-- ═══════════════════════════════════════════════════════

CREATE POLICY "demandes_cc_all" ON public.demandes FOR ALL TO authenticated
  USING (public.user_role() = 'coordinatrice')
  WITH CHECK (public.user_role() = 'coordinatrice');

CREATE POLICY "demandes_admin_all" ON public.demandes FOR ALL TO authenticated
  USING (public.user_role() = 'admin');

-- ═══════════════════════════════════════════════════════
-- POLITIQUES : disponibilites
-- ═══════════════════════════════════════════════════════

-- SF : lecture de ses propres créneaux
CREATE POLICY "dispos_sf_select" ON public.disponibilites FOR SELECT TO authenticated
  USING (sf_id = auth.uid() AND public.user_role() = 'sage_femme');

-- SF : création de créneaux (disponibilité)
CREATE POLICY "dispos_sf_insert" ON public.disponibilites FOR INSERT TO authenticated
  WITH CHECK (sf_id = auth.uid() AND public.user_role() = 'sage_femme');

-- SF : modification uniquement si le créneau n'est pas verrouillé (aucun téléconseil assigné)
CREATE POLICY "dispos_sf_modify" ON public.disponibilites FOR UPDATE TO authenticated
  USING (sf_id = auth.uid() AND public.user_role() = 'sage_femme' AND NOT verrouille)
  WITH CHECK (sf_id = auth.uid() AND public.user_role() = 'sage_femme' AND NOT verrouille);

-- SF : suppression uniquement si le créneau n'est pas verrouillé
CREATE POLICY "dispos_sf_delete" ON public.disponibilites FOR DELETE TO authenticated
  USING (sf_id = auth.uid() AND public.user_role() = 'sage_femme' AND NOT verrouille);

-- CC et Admin : lecture seule
CREATE POLICY "dispos_cc_admin_read" ON public.disponibilites FOR SELECT TO authenticated
  USING (public.user_role() IN ('coordinatrice', 'admin'));

-- ═══════════════════════════════════════════════════════
-- POLITIQUES : teleconseils
-- ═══════════════════════════════════════════════════════

-- SF : lit uniquement ses propres dispatch
CREATE POLICY "teleconseils_sf_own" ON public.teleconseils FOR SELECT TO authenticated
  USING (sf_id = auth.uid() AND public.user_role() = 'sage_femme');

-- SF : ZÉRO UPDATE direct — toutes les transitions de statut passent par les RPCs
-- accept_teleconseil / refuse_teleconseil (SECURITY DEFINER, migration 007)

-- CC : plein accès
CREATE POLICY "teleconseils_cc_all" ON public.teleconseils FOR ALL TO authenticated
  USING (public.user_role() = 'coordinatrice')
  WITH CHECK (public.user_role() = 'coordinatrice');

-- Admin : lecture seule
CREATE POLICY "teleconseils_admin_read" ON public.teleconseils FOR SELECT TO authenticated
  USING (public.user_role() = 'admin');

-- ═══════════════════════════════════════════════════════
-- POLITIQUES : rapports_conseil  (jamais de tel)
-- ═══════════════════════════════════════════════════════

-- SF : ZÉRO INSERT direct — toutes les écritures passent par la RPC SECURITY DEFINER submit_rapport
-- CC : lecture seule
CREATE POLICY "rapports_cc_read" ON public.rapports_conseil FOR SELECT TO authenticated
  USING (public.user_role() = 'coordinatrice');

-- Admin : lecture seule
CREATE POLICY "rapports_admin_read" ON public.rapports_conseil FOR SELECT TO authenticated
  USING (public.user_role() = 'admin');

-- ═══════════════════════════════════════════════════════
-- POLITIQUES : gains
-- ═══════════════════════════════════════════════════════

CREATE POLICY "gains_sf_own" ON public.gains FOR SELECT TO authenticated
  USING (sf_id = auth.uid() AND public.user_role() = 'sage_femme');

CREATE POLICY "gains_cc_all" ON public.gains FOR ALL TO authenticated
  USING (public.user_role() = 'coordinatrice')
  WITH CHECK (public.user_role() = 'coordinatrice');

CREATE POLICY "gains_admin_all" ON public.gains FOR ALL TO authenticated
  USING (public.user_role() = 'admin');

-- ═══════════════════════════════════════════════════════
-- POLITIQUES : paiements  (gestion Admin uniquement — CC sans accès)
-- ═══════════════════════════════════════════════════════

CREATE POLICY "paiements_sf_own" ON public.paiements FOR SELECT TO authenticated
  USING (sf_id = auth.uid() AND public.user_role() = 'sage_femme');

-- Pas de politique pour 'coordinatrice' → accès bloqué
CREATE POLICY "paiements_admin_all" ON public.paiements FOR ALL TO authenticated
  USING (public.user_role() = 'admin');

-- ═══════════════════════════════════════════════════════
-- POLITIQUES : formations et formations_completions
-- ═══════════════════════════════════════════════════════

-- Toutes les SF voient toutes les formations (catalogue global)
CREATE POLICY "formations_all_read" ON public.formations FOR SELECT TO authenticated
  USING (true);

-- CC et Admin gèrent le catalogue
CREATE POLICY "formations_cc_admin_insert" ON public.formations
  FOR INSERT TO authenticated WITH CHECK (public.user_role() IN ('coordinatrice', 'admin'));
CREATE POLICY "formations_cc_admin_update" ON public.formations
  FOR UPDATE TO authenticated USING (public.user_role() IN ('coordinatrice', 'admin'));
CREATE POLICY "formations_cc_admin_delete" ON public.formations
  FOR DELETE TO authenticated USING (public.user_role() IN ('coordinatrice', 'admin'));

-- Tout le monde peut voir qui a complété quoi
CREATE POLICY "completions_all_read" ON public.formations_completions FOR SELECT TO authenticated
  USING (true);

-- SF insère seulement ses propres complétions (action irréversible → pas de DELETE)
CREATE POLICY "completions_sf_insert" ON public.formations_completions FOR INSERT TO authenticated
  WITH CHECK (sf_id = auth.uid() AND public.user_role() = 'sage_femme');

-- Admin peut supprimer si erreur
CREATE POLICY "completions_admin_delete" ON public.formations_completions FOR DELETE TO authenticated
  USING (public.user_role() = 'admin');

-- ═══════════════════════════════════════════════════════
-- POLITIQUES : centres_sante
-- ═══════════════════════════════════════════════════════

-- Tous lisent (annuaire pré-chargé)
CREATE POLICY "centres_all_read" ON public.centres_sante FOR SELECT TO authenticated
  USING (true);

-- CC et Admin CRUD
CREATE POLICY "centres_cc_admin_insert" ON public.centres_sante
  FOR INSERT TO authenticated WITH CHECK (public.user_role() IN ('coordinatrice', 'admin'));
CREATE POLICY "centres_cc_admin_update" ON public.centres_sante
  FOR UPDATE TO authenticated USING (public.user_role() IN ('coordinatrice', 'admin'));
CREATE POLICY "centres_cc_admin_delete" ON public.centres_sante
  FOR DELETE TO authenticated USING (public.user_role() IN ('coordinatrice', 'admin'));

-- ═══════════════════════════════════════════════════════
-- POLITIQUES : suivis  (champ tel — même restriction que demandes)
-- SF : ZÉRO accès
-- ═══════════════════════════════════════════════════════

CREATE POLICY "suivis_cc_all" ON public.suivis FOR ALL TO authenticated
  USING (public.user_role() = 'coordinatrice')
  WITH CHECK (public.user_role() = 'coordinatrice');

CREATE POLICY "suivis_admin_all" ON public.suivis FOR ALL TO authenticated
  USING (public.user_role() = 'admin');

-- ═══════════════════════════════════════════════════════
-- VALIDATION : requête de vérification des politiques
-- SELECT tablename, policyname, cmd FROM pg_policies ORDER BY tablename, cmd;
-- ═══════════════════════════════════════════════════════
