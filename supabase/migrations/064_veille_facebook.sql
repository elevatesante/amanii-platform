-- Migration 064 : veille des groupes Facebook.
--
-- Demandé par Sophietall le 2026-09-24 : nouveau canal de distribution. Un service de
-- collecte (Apify, acteur facebook-groups-scraper) relève les nouveaux posts des groupes
-- publics suivis, Claude trie ceux où Amanii peut aider et rédige une réponse ; l'admin
-- et la coordinatrice copient la réponse et la postent elles-mêmes depuis leur profil
-- (rien n'est posté automatiquement). Tout le traitement serveur passe par
-- api/_lib/veilleFacebook.ts, appelé par le cron api/cron/check-delais.ts.
--
-- Vie privée : on ne stocke ni le nom ni la photo de l'autrice, seulement le texte, le
-- lien et la date du post, et les posts sont purgés après 30 jours.

CREATE TABLE public.veille_facebook_groupes (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  nom        TEXT        NOT NULL,
  url        TEXT        NOT NULL UNIQUE,
  actif      BOOLEAN     NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Une ligne par passage du service de collecte : le cron lance un passage, puis le
-- récupère à un tick suivant une fois terminé (un passage dure plus longtemps que la
-- limite de 60 s d'une fonction Vercel).
CREATE TABLE public.veille_facebook_collectes (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  apify_run_id  TEXT        NOT NULL UNIQUE,
  dataset_id    TEXT        NOT NULL,
  statut        TEXT        NOT NULL DEFAULT 'en_cours'
                CHECK (statut IN ('en_cours', 'terminee', 'echec')),
  nb_posts      INTEGER,
  lancee_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  terminee_at   TIMESTAMPTZ
);

CREATE TABLE public.veille_facebook_posts (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  fb_post_id           TEXT        NOT NULL UNIQUE,
  groupe_id            UUID        REFERENCES public.veille_facebook_groupes(id) ON DELETE SET NULL,
  url                  TEXT        NOT NULL,
  texte                TEXT        NOT NULL,
  publie_at            TIMESTAMPTZ,
  nb_commentaires      INTEGER,
  statut               TEXT        NOT NULL DEFAULT 'a_analyser'
                       CHECK (statut IN ('a_analyser', 'a_commenter', 'a_lire', 'ecarte', 'expire', 'commente', 'ignore')),
  categorie            TEXT,
  resume               TEXT,
  reponse              TEXT,
  reponse_alternative  TEXT,
  pris_par             UUID        REFERENCES public.users(id) ON DELETE SET NULL,
  pris_at              TIMESTAMPTZ,
  traite_par           UUID        REFERENCES public.users(id) ON DELETE SET NULL,
  traite_at            TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_veille_facebook_posts_statut ON public.veille_facebook_posts(statut, publie_at DESC);
CREATE INDEX idx_veille_facebook_posts_created ON public.veille_facebook_posts(created_at);

ALTER TABLE public.veille_facebook_groupes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.veille_facebook_collectes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.veille_facebook_posts ENABLE ROW LEVEL SECURITY;

-- Admin et coordinatrice gèrent la liste des groupes suivis.
CREATE POLICY veille_facebook_groupes_equipe ON public.veille_facebook_groupes
  FOR ALL
  TO authenticated
  USING (COALESCE(user_role(), '') IN ('admin', 'coordinatrice'))
  WITH CHECK (COALESCE(user_role(), '') IN ('admin', 'coordinatrice'));

-- Lecture seule côté app ("dernière collecte il y a X min") ; écriture serveur uniquement.
CREATE POLICY veille_facebook_collectes_equipe_read ON public.veille_facebook_collectes
  FOR SELECT
  TO authenticated
  USING (COALESCE(user_role(), '') IN ('admin', 'coordinatrice'));

-- Les posts sont insérés côté serveur (service_role) ; l'équipe les lit et met à jour
-- leur suivi (prise en main, commenté, ignoré).
CREATE POLICY veille_facebook_posts_equipe_read ON public.veille_facebook_posts
  FOR SELECT
  TO authenticated
  USING (COALESCE(user_role(), '') IN ('admin', 'coordinatrice'));

CREATE POLICY veille_facebook_posts_equipe_update ON public.veille_facebook_posts
  FOR UPDATE
  TO authenticated
  USING (COALESCE(user_role(), '') IN ('admin', 'coordinatrice'))
  WITH CHECK (COALESCE(user_role(), '') IN ('admin', 'coordinatrice'));
