-- Migration 075 : puces Amanii, dotations mensuelles d'unités, paiements par la coordinatrice (2026-10-13)
--
-- 1. puces_sf         : numéro de la puce Amanii (MTN) de chaque sage-femme, saisi par la coordinatrice.
-- 2. dotations_puces  : chaque recharge du forfait mensuel (par défaut Pack Free Plus 2500 F :
--                       250 min, 250 SMS, 2560 Mo, 30 jours). Les minutes sont saisies telles que
--                       réellement reçues (bonus éventuel du mardi non garanti).
--                       Minutes restantes estimées = minutes de la dernière recharge
--                       − Σ rapports_conseil.duree_appel déclarées depuis (calcul côté appli).
-- 3. paiements        : la coordinatrice peut désormais enregistrer les versements aux SF
--                       (jusqu'ici réservé à l'admin, cf. 002_rls_policies.sql).
--
-- COALESCE(user_role(), '') : piège NULL des appelants anonymes (cf. migration 013).

-- ── 1. Numéros des puces ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.puces_sf (
  sf_id       UUID        PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  numero      TEXT        NOT NULL,
  operateur   TEXT        NOT NULL DEFAULT 'MTN',
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.puces_sf ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS puces_sf_equipe_all ON public.puces_sf;
CREATE POLICY puces_sf_equipe_all ON public.puces_sf
  FOR ALL TO authenticated
  USING (COALESCE(user_role(), '') IN ('admin', 'coordinatrice'))
  WITH CHECK (COALESCE(user_role(), '') IN ('admin', 'coordinatrice'));

DROP POLICY IF EXISTS puces_sf_sf_own ON public.puces_sf;
CREATE POLICY puces_sf_sf_own ON public.puces_sf
  FOR SELECT TO authenticated
  USING (sf_id = auth.uid() AND COALESCE(user_role(), '') = 'sage_femme');

-- ── 2. Dotations mensuelles ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.dotations_puces (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  sf_id           UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  date_dotation   DATE        NOT NULL DEFAULT current_date,
  forfait         TEXT        NOT NULL DEFAULT 'Pack Free Plus 2500',
  montant         INT         NOT NULL DEFAULT 2500 CHECK (montant >= 0),
  minutes         INT         NOT NULL DEFAULT 250  CHECK (minutes >= 0),
  sms             INT         NOT NULL DEFAULT 250  CHECK (sms >= 0),
  data_mo         INT         NOT NULL DEFAULT 2560 CHECK (data_mo >= 0),
  validite_jours  INT         NOT NULL DEFAULT 30   CHECK (validite_jours > 0),
  notes           TEXT,
  cree_par        UUID        REFERENCES public.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dotations_puces_sf_date_idx ON public.dotations_puces (sf_id, date_dotation DESC);

ALTER TABLE public.dotations_puces ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS dotations_puces_equipe_all ON public.dotations_puces;
CREATE POLICY dotations_puces_equipe_all ON public.dotations_puces
  FOR ALL TO authenticated
  USING (COALESCE(user_role(), '') IN ('admin', 'coordinatrice'))
  WITH CHECK (COALESCE(user_role(), '') IN ('admin', 'coordinatrice'));

DROP POLICY IF EXISTS dotations_puces_sf_own ON public.dotations_puces;
CREATE POLICY dotations_puces_sf_own ON public.dotations_puces
  FOR SELECT TO authenticated
  USING (sf_id = auth.uid() AND COALESCE(user_role(), '') = 'sage_femme');

-- ── 3. Paiements SF ouverts à la coordinatrice ──────────────────────────────
DROP POLICY IF EXISTS paiements_cc_all ON public.paiements;
CREATE POLICY paiements_cc_all ON public.paiements
  FOR ALL TO authenticated
  USING (COALESCE(user_role(), '') = 'coordinatrice')
  WITH CHECK (COALESCE(user_role(), '') = 'coordinatrice');
