-- Migration 053 : cycles_profil — snapshot des réponses du questionnaire d'accueil du
-- suivi de cycle. Jusqu'ici le bot posait 9 questions mais n'en stockait que 4 (via
-- cycles_journal) ; régularité, flux, douleur, autres symptômes et âge étaient jetés.
-- Cette table les conserve, une ligne par patiente (tel), pour permettre des
-- statistiques agrégées (distribution des durées de cycle, des symptômes, etc.) sans
-- jamais relier une donnée de santé à une identité affichable.
--
-- Le durcissement "lecture serveur uniquement" des tables cycle (retrait de la policy
-- admin_read au profit d'un RPC d'agrégats) est un chantier séparé qui couvrira
-- cycles_journal ET cette table d'un coup — ici on garde la même policy que
-- cycles_journal (migration 049) pour rester cohérent en attendant.
--
-- FICHIER ACCÈDE À DES CHAMPS @sensitive (tel)

CREATE TABLE public.cycles_profil (
  tel               TEXT        PRIMARY KEY,  -- @sensitive
  age               INT         CHECK (age IS NULL OR age BETWEEN 8 AND 60),
  regularite        TEXT        CHECK (regularite IS NULL OR regularite IN ('reguliers', 'irreguliers', 'inconnu')),
  flux              TEXT        CHECK (flux IS NULL OR flux IN ('leger', 'normal', 'abondant')),
  douleur           TEXT        CHECK (douleur IS NULL OR douleur IN ('aucune', 'legere', 'moyenne', 'forte')),
  autres_symptomes  TEXT[],     -- valeurs indicatives : ballonnements, fatigue, mal_de_tete, seins_sensibles, sautes_humeur, acne, rien
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.cycles_profil ENABLE ROW LEVEL SECURITY;

-- Même périmètre que cycles_journal : écrite via service_role (bot), lecture Admin
-- seule pour le support/debug — pas d'UI dédiée, pas de besoin coordinatrice.
CREATE POLICY cycles_profil_admin_read ON public.cycles_profil
  FOR SELECT
  TO authenticated
  USING (user_role() = 'admin'::text);
