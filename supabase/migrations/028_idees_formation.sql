-- Migration 028 : idées de formation soumises par les sages-femmes (bottom-up)
-- La SF soumet un thème/besoin de formation ; la coordinatrice/admin les consulte,
-- filtre, et peut transformer une idée en formation planifiée (formations.id).

CREATE TABLE public.idees_formation (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  sf_id        UUID        NOT NULL REFERENCES public.users(id),
  theme        TEXT        NOT NULL,
  pourquoi     TEXT        NOT NULL,
  raisons      TEXT,        -- valeurs multi-select jointes par " | " (même convention que rapports_conseil.service)
  raison_autre TEXT,
  statut       TEXT        NOT NULL DEFAULT 'nouvelle',  -- nouvelle | traitee | rejetee
  formation_id UUID        REFERENCES public.formations(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_idees_formation_sf ON public.idees_formation(sf_id);

ALTER TABLE public.idees_formation ENABLE ROW LEVEL SECURITY;

CREATE POLICY "idees_formation_sf_select_own" ON public.idees_formation FOR SELECT TO authenticated
  USING (sf_id = auth.uid() AND public.user_role() = 'sage_femme');

CREATE POLICY "idees_formation_cc_admin_select_all" ON public.idees_formation FOR SELECT TO authenticated
  USING (public.user_role() IN ('coordinatrice', 'admin'));

CREATE POLICY "idees_formation_sf_insert" ON public.idees_formation FOR INSERT TO authenticated
  WITH CHECK (sf_id = auth.uid() AND public.user_role() = 'sage_femme');

CREATE POLICY "idees_formation_cc_admin_update" ON public.idees_formation FOR UPDATE TO authenticated
  USING (public.user_role() IN ('coordinatrice', 'admin'));
