-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 003 : Tables de référence métier
-- Note : les types ENUM PostgreSQL sont dans 001_init_schema.sql
-- Ce fichier contient les lookup tables (ref_motifs, ref_professions, config)
-- ═══════════════════════════════════════════════════════

-- ═══════════════════════════════════════════════════════
-- TABLE : ref_motifs
-- [ASSUMPTION] : liste à valider avec l'équipe métier avant Story 2/3
-- ═══════════════════════════════════════════════════════

CREATE TABLE public.ref_motifs (
  code  TEXT PRIMARY KEY,
  label TEXT NOT NULL
);

INSERT INTO public.ref_motifs (code, label) VALUES
  ('grossesse',          'Grossesse'),
  ('planification',      'Planification familiale'),
  ('ivg',                'IVG'),
  ('gynecologie',        'Gynécologie générale'),
  ('ist',                'IST / MST'),
  ('nutrition',          'Nutrition'),
  ('pediatrie',          'Pédiatrie'),
  ('violences',          'Violences / Abus'),
  ('menopause',          'Ménopause'),
  ('accouchement',       'Accouchement / Post-partum');

-- ═══════════════════════════════════════════════════════
-- TABLE : ref_professions
-- Liste indicative à compléter
-- ═══════════════════════════════════════════════════════

CREATE TABLE public.ref_professions (
  code  TEXT PRIMARY KEY,
  label TEXT NOT NULL
);

INSERT INTO public.ref_professions (code, label) VALUES
  ('sans_emploi',  'Sans emploi'),
  ('commercante',  'Commerçante'),
  ('fonctionnaire', 'Fonctionnaire'),
  ('agricultrice', 'Agricultrice'),
  ('etudiante',    'Étudiante'),
  ('liberale',     'Profession libérale'),
  ('autre',        'Autre');

-- ═══════════════════════════════════════════════════════
-- TABLE : config
-- Modèle message satisfaction (FR-19) + tarif teleconseil
-- ═══════════════════════════════════════════════════════

CREATE TABLE public.config (
  cle        TEXT        PRIMARY KEY,
  valeur     TEXT        NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.config (cle, valeur) VALUES
  ('modele_message_satisfaction',
   'Bonjour, nous espérons que votre téléconseil avec Amanii s''est bien passé. N''hésitez pas à nous contacter pour tout besoin supplémentaire.'),
  ('tarif_teleconseil_fcfa', '5000');

-- ═══════════════════════════════════════════════════════
-- RLS sur tables de référence
-- ═══════════════════════════════════════════════════════

ALTER TABLE public.ref_motifs      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ref_professions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.config          ENABLE ROW LEVEL SECURITY;

-- Tout utilisateur authentifié peut lire les tables de référence
CREATE POLICY "ref_motifs_all_read"      ON public.ref_motifs
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "ref_professions_all_read" ON public.ref_professions
  FOR SELECT TO authenticated USING (true);

-- Admin : gestion des catalogues de référence (motifs, professions)
CREATE POLICY "ref_motifs_admin_write" ON public.ref_motifs FOR ALL TO authenticated
  USING (public.user_role() = 'admin') WITH CHECK (public.user_role() = 'admin');
CREATE POLICY "ref_professions_admin_write" ON public.ref_professions FOR ALL TO authenticated
  USING (public.user_role() = 'admin') WITH CHECK (public.user_role() = 'admin');

-- Config : lecture pour CC et Admin, écriture Admin seulement
CREATE POLICY "config_read"         ON public.config FOR SELECT TO authenticated
  USING (public.user_role() IN ('coordinatrice', 'admin'));
CREATE POLICY "config_admin_write"  ON public.config FOR UPDATE TO authenticated
  USING (public.user_role() = 'admin');
CREATE POLICY "config_admin_insert" ON public.config FOR INSERT TO authenticated
  WITH CHECK (public.user_role() = 'admin');
