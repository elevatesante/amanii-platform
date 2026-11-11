-- Migration 074 : site vitrine amanii.chat (2026-10-11)
-- Le site Canva est remplacé par un vrai site (projet séparé amanii-site, hébergé sur Vercel),
-- installable comme une appli. Il écrit dans la base via l'API de l'appli (api/site.ts,
-- service_role), qui appelle deux RPC :
--   - envoyer_message_site(...)        : formulaire « Restons en contact »
--   - abonner_notifications_site(...)  : abonnement push anonyme d'une visiteuse
-- Les envois de notifications passent par l'API de l'appli (api/site.ts, service_role)
-- et sont historisés dans notifications_site.
--
-- Aucune policy n'ouvre ces tables à anon, et les deux RPC ne sont exécutables que par
-- service_role : le site n'a aucune clé, il passe par api/site.ts. Lecture réservée à admin/coordinatrice (COALESCE : cf. piège NULL de la migration 013).

-- ── Messages du formulaire de contact ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.messages_site (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nom           TEXT NOT NULL,
  telephone     TEXT NOT NULL,
  email         TEXT,
  message       TEXT,
  consentement  BOOLEAN NOT NULL DEFAULT false,
  traite        BOOLEAN NOT NULL DEFAULT false,
  traite_par    UUID REFERENCES public.users(id) ON DELETE SET NULL,
  traite_le     TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS messages_site_created_at_idx ON public.messages_site (created_at DESC);

ALTER TABLE public.messages_site ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS messages_site_equipe_lecture ON public.messages_site;
CREATE POLICY messages_site_equipe_lecture ON public.messages_site
  FOR SELECT
  TO authenticated
  USING (COALESCE(user_role(), '') IN ('admin', 'coordinatrice'));

DROP POLICY IF EXISTS messages_site_equipe_maj ON public.messages_site;
CREATE POLICY messages_site_equipe_maj ON public.messages_site
  FOR UPDATE
  TO authenticated
  USING (COALESCE(user_role(), '') IN ('admin', 'coordinatrice'))
  WITH CHECK (COALESCE(user_role(), '') IN ('admin', 'coordinatrice'));

-- ── Abonnements push des visiteuses du site (anonymes) ─────────────────────
CREATE TABLE IF NOT EXISTS public.abonnements_push_site (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  endpoint     TEXT NOT NULL UNIQUE,
  p256dh       TEXT NOT NULL,
  auth_key     TEXT NOT NULL,
  plateforme   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.abonnements_push_site ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS abonnements_push_site_admin_lecture ON public.abonnements_push_site;
CREATE POLICY abonnements_push_site_admin_lecture ON public.abonnements_push_site
  FOR SELECT
  TO authenticated
  USING (COALESCE(user_role(), '') = 'admin');

-- ── Historique des notifications envoyées ──────────────────────────────────
CREATE TABLE IF NOT EXISTS public.notifications_site (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  titre            TEXT NOT NULL,
  corps            TEXT NOT NULL,
  url              TEXT NOT NULL DEFAULT '/',
  envoye_par       UUID REFERENCES public.users(id) ON DELETE SET NULL,
  nb_destinataires INTEGER NOT NULL DEFAULT 0,
  nb_recues        INTEGER NOT NULL DEFAULT 0,
  nb_expirees      INTEGER NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.notifications_site ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notifications_site_admin_lecture ON public.notifications_site;
CREATE POLICY notifications_site_admin_lecture ON public.notifications_site
  FOR SELECT
  TO authenticated
  USING (COALESCE(user_role(), '') = 'admin');

-- ── RPC publique : formulaire de contact ───────────────────────────────────
CREATE OR REPLACE FUNCTION public.envoyer_message_site(
  p_nom TEXT,
  p_telephone TEXT,
  p_email TEXT DEFAULT NULL,
  p_message TEXT DEFAULT NULL,
  p_consentement BOOLEAN DEFAULT false,
  p_piege TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_nom       TEXT := btrim(coalesce(p_nom, ''));
  v_telephone TEXT := btrim(coalesce(p_telephone, ''));
  v_email     TEXT := nullif(btrim(coalesce(p_email, '')), '');
  v_message   TEXT := nullif(btrim(coalesce(p_message, '')), '');
BEGIN
  -- Champ piège rempli = robot : on fait semblant d'accepter, sans rien enregistrer.
  IF nullif(btrim(coalesce(p_piege, '')), '') IS NOT NULL THEN
    RETURN;
  END IF;

  IF coalesce(p_consentement, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'CONSENTEMENT_REQUIS';
  END IF;
  IF length(v_nom) NOT BETWEEN 2 AND 120 THEN
    RAISE EXCEPTION 'NOM_INVALIDE';
  END IF;
  IF length(regexp_replace(v_telephone, '\D', '', 'g')) NOT BETWEEN 8 AND 15 OR length(v_telephone) > 30 THEN
    RAISE EXCEPTION 'TELEPHONE_INVALIDE';
  END IF;
  IF v_email IS NOT NULL AND (length(v_email) > 160 OR v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$') THEN
    RAISE EXCEPTION 'EMAIL_INVALIDE';
  END IF;
  IF v_message IS NOT NULL AND length(v_message) > 2000 THEN
    RAISE EXCEPTION 'MESSAGE_TROP_LONG';
  END IF;

  -- Garde-fou anti-inondation : au-delà de 30 messages sur la dernière heure, on refuse.
  IF (SELECT count(*) FROM public.messages_site WHERE created_at > now() - interval '1 hour') >= 30 THEN
    RAISE EXCEPTION 'TROP_DE_MESSAGES';
  END IF;

  INSERT INTO public.messages_site (nom, telephone, email, message, consentement)
  VALUES (v_nom, v_telephone, v_email, v_message, true);
END;
$$;

-- ── RPC publique : abonnement aux notifications ────────────────────────────
CREATE OR REPLACE FUNCTION public.abonner_notifications_site(
  p_endpoint TEXT,
  p_p256dh TEXT,
  p_auth TEXT,
  p_plateforme TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  -- Seuls les services push des navigateurs sont acceptés (évite d'utiliser la table pour
  -- faire envoyer des requêtes vers n'importe quelle adresse).
  IF p_endpoint IS NULL OR length(p_endpoint) > 1000 OR p_endpoint !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com|[a-z0-9.-]+\.push\.apple\.com)/' THEN
    RAISE EXCEPTION 'ENDPOINT_INVALIDE';
  END IF;
  IF p_p256dh IS NULL OR length(p_p256dh) NOT BETWEEN 40 AND 200 OR p_auth IS NULL OR length(p_auth) NOT BETWEEN 10 AND 100 THEN
    RAISE EXCEPTION 'CLES_INVALIDES';
  END IF;

  INSERT INTO public.abonnements_push_site (endpoint, p256dh, auth_key, plateforme)
  VALUES (p_endpoint, p_p256dh, p_auth, left(p_plateforme, 20))
  ON CONFLICT (endpoint) DO UPDATE
    SET p256dh = EXCLUDED.p256dh,
        auth_key = EXCLUDED.auth_key,
        plateforme = EXCLUDED.plateforme,
        updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.envoyer_message_site(TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.abonner_notifications_site(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.envoyer_message_site(TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT) FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.abonner_notifications_site(TEXT, TEXT, TEXT, TEXT) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.envoyer_message_site(TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.abonner_notifications_site(TEXT, TEXT, TEXT, TEXT) TO service_role;

-- ── Canal « Site » dans Liens & sources (migration 068) ────────────────────
-- Les boutons WhatsApp du site ajoutent « (réf. site) » au message pré-rempli : le bot
-- rattache alors la conversation à ce canal (enregistrerSource, api/whatsapp/webhook.ts).
INSERT INTO public.sources_liens (code, nom) VALUES ('site', 'Site amanii.chat')
ON CONFLICT (code) DO NOTHING;
