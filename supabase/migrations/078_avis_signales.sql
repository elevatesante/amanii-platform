-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 078 : avis patientes signalés par le bot (Sophietall, 2026-10-17)
-- ═══════════════════════════════════════════════════════
-- Un avis mitigé (« la sage-femme voulait raccrocher au plus vite… petit bémol ») reçu le
-- 16/10, 17 jours après le message de satisfaction, n'avait été vu par personne : hors de la
-- fenêtre de capture de 72 h, repérage par mots-clés seulement, aucune alerte — alors que le
-- bot répondait « je transmets ton retour à l'équipe ». Désormais le bot classe lui-même
-- chaque retour sur une consultation (outil signaler_avis, api/_lib/avisPatientes.ts) ; les
-- avis mitigés, négatifs ou graves arrivent ici et déclenchent une notification push à
-- l'admin et aux coordinatrices.
--
-- Décisions de Sophietall : alertes = admin + coordinatrices ; la sage-femme concernée n'en
-- est JAMAIS informée (table séparée de rapports_conseil, que la SF peut lire pour ses
-- propres rapports) ; pas de proposition de rappel à la patiente.

CREATE TABLE public.avis_signales (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  rapport_id       UUID        REFERENCES public.rapports_conseil(id) ON DELETE SET NULL,
  sf_id            UUID        REFERENCES public.users(id) ON DELETE SET NULL,
  tel              TEXT        NOT NULL,  -- numéro WhatsApp de la patiente (@sensitive)
  niveau           TEXT        NOT NULL CHECK (niveau IN ('mitige', 'negatif', 'grave')),
  resume           TEXT        NOT NULL,  -- une ligne, rédigée par le bot
  texte            TEXT        NOT NULL,  -- message(s) de la patiente tels quels
  statut           TEXT        NOT NULL DEFAULT 'nouveau' CHECK (statut IN ('nouveau', 'en_cours', 'traite')),
  note_traitement  TEXT,
  traite_par       UUID        REFERENCES public.users(id) ON DELETE SET NULL,
  traite_at        TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_avis_signales_statut ON public.avis_signales(statut, created_at DESC);

ALTER TABLE public.avis_signales ENABLE ROW LEVEL SECURITY;

-- Lecture : admin et coordinatrices uniquement. Aucune policy pour la sage-femme.
-- Écriture : le bot passe par la service_role ; l'équipe par la RPC ci-dessous.
CREATE POLICY "avis_signales_cc_admin_read" ON public.avis_signales FOR SELECT TO authenticated
  USING (COALESCE(public.user_role(), '') IN ('coordinatrice', 'admin'));

CREATE OR REPLACE FUNCTION public.traiter_avis_signale(p_id UUID, p_statut TEXT, p_note TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public
AS $$
BEGIN
  -- COALESCE : un appelant anonyme a user_role() NULL, et NULL NOT IN (...) laisserait passer.
  IF COALESCE(public.user_role(), '') NOT IN ('coordinatrice', 'admin') THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;
  IF p_statut NOT IN ('nouveau', 'en_cours', 'traite') THEN
    RAISE EXCEPTION 'STATUT_INVALIDE';
  END IF;
  IF p_statut = 'traite' AND COALESCE(btrim(p_note), '') = '' THEN
    RAISE EXCEPTION 'NOTE_OBLIGATOIRE';
  END IF;

  UPDATE public.avis_signales
  SET statut          = p_statut,
      note_traitement = COALESCE(NULLIF(btrim(p_note), ''), note_traitement),
      traite_par      = auth.uid(),
      traite_at       = CASE WHEN p_statut = 'traite' THEN now() ELSE NULL END,
      updated_at      = now()
  WHERE id = p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.traiter_avis_signale(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.traiter_avis_signale(UUID, TEXT, TEXT) TO authenticated;

-- Rattrapage (2026-10-17) : les deux avis avec reproche passés inaperçus, retrouvés à la main.
-- Numéro et texte relus en base (jamais recopiés ici).
INSERT INTO public.avis_signales (rapport_id, sf_id, tel, niveau, resume, texte, created_at)
SELECT r.id, r.sf_id, d.tel, 'mitige',
       'Pas totalement satisfaite des conseils reçus (rattrapage, avis du 30/09)',
       r.satisfaction_reponse, r.satisfaction_repondue_at
FROM public.rapports_conseil r
JOIN public.teleconseils t ON t.id = r.teleconseil_id
JOIN public.demandes d ON d.id = t.demande_id
WHERE r.id = 'f2b42586-75ca-49b2-b7cf-91e336d5e31b';

INSERT INTO public.avis_signales (rapport_id, sf_id, tel, niveau, resume, texte, created_at)
SELECT r.id, r.sf_id, c.tel, 'mitige',
       'Impression que la sage-femme voulait raccrocher au plus vite, échange « calculé » (rattrapage, avis du 16/10)',
       m.contenu, c.updated_at
FROM public.rapports_conseil r
CROSS JOIN LATERAL (
  SELECT tel, updated_at, messages FROM public.whatsapp_conversations
  WHERE messages::text ILIKE '%petit bémol%' ORDER BY updated_at DESC LIMIT 1
) c
CROSS JOIN LATERAL (
  SELECT e->>'content' AS contenu FROM jsonb_array_elements(c.messages) e
  WHERE e->>'role' = 'user' AND e->>'content' ILIKE '%petit bémol%' LIMIT 1
) m
WHERE r.id = '40b10b04-b5c7-4b7f-acf1-ec5a1a0f5d19';
