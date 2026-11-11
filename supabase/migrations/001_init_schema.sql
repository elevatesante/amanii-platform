-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 001 : Schéma initial
-- FICHIER ACCÈDE À DES CHAMPS @sensitive (tel)
-- Ne pas utiliser en dehors du contexte coordinatrice/admin
-- Conformément à NFR-4 et ARCH-13
-- ═══════════════════════════════════════════════════════

-- ═══════════════════════════════════════════════════════
-- TYPES ÉNUMÉRÉS — doivent précéder toutes les tables
-- ═══════════════════════════════════════════════════════

CREATE TYPE role_utilisateur AS ENUM ('sage_femme', 'coordinatrice', 'admin');

-- Mapping statuts (référence officielle architecture.md)
-- BDD value          | UX label         | Token couleur
-- a_faire            | À faire          | status-todo
-- en_attente_sf      | Assigné          | status-assigned
-- accepte            | Confirmé         | status-confirmed
-- realise            | Réalisé          | status-done
-- non_realise        | Non réalisé      | status-failed
-- annule             | Annulé           | status-cancelled
-- timeout_sf         | Pas de réponse   | status-no-answer
CREATE TYPE statut_teleconseil AS ENUM (
  'a_faire', 'en_attente_sf', 'accepte',
  'realise', 'non_realise', 'annule', 'timeout_sf'
);

CREATE TYPE type_demande     AS ENUM ('nouvelle_demande', 'suivi');
CREATE TYPE statut_suivi     AS ENUM ('a_attribuer', 'attribue', 'realise');
CREATE TYPE canal_contact    AS ENUM ('whatsapp', 'messenger', 'appel_telephonique');
CREATE TYPE resultat_rapport AS ENUM ('conseil_donne', 'orientation_centre', 'sans_suite');
CREATE TYPE source_decouverte AS ENUM ('reseaux_sociaux', 'bouche_a_oreille', 'structure_sante', 'autre');
CREATE TYPE creneau_dispo    AS ENUM ('matin', 'apres_midi', 'soir');
CREATE TYPE statut_paiement  AS ENUM ('en_attente', 'paye');

-- FR-14b : motifs d'annulation obligatoires
CREATE TYPE motif_annulation AS ENUM (
  'patiente_injoignable', 'patiente_a_resolu', 'hors_perimetre',
  'aucune_sf_disponible', 'erreur_saisie', 'doublon', 'autre'
);

-- FR-14c : justificatif dépassement 60 min
CREATE TYPE motif_depassement AS ENUM (
  'patiente_difficile_joindre', 'consultation_complexe',
  'probleme_technique', 'attente_disponibilite_sf', 'autre'
);

-- ═══════════════════════════════════════════════════════
-- FONCTION HELPER DE RÔLE — AVANT les tables (utilisée dans RLS)
-- Dans public schema (postgres user peut créer sans supabase_admin)
-- ═══════════════════════════════════════════════════════

-- Lit le rôle depuis public.users (évite de modifier les JWT claims)
CREATE OR REPLACE FUNCTION public.user_role()
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
  SELECT role::TEXT FROM public.users WHERE id = auth.uid()
$$;
GRANT EXECUTE ON FUNCTION public.user_role() TO authenticated;

-- ═══════════════════════════════════════════════════════
-- TABLE : users
-- ═══════════════════════════════════════════════════════

CREATE TABLE public.users (
  id           UUID             PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role         role_utilisateur NOT NULL,
  nom          TEXT             NOT NULL,
  prenom       TEXT             NOT NULL,
  diplome      TEXT,
  contact      TEXT,            -- téléphone professionnel SF (NON @sensitive)
  actif        BOOLEAN          NOT NULL DEFAULT true,
  indisponible BOOLEAN          NOT NULL DEFAULT false,
  created_at   TIMESTAMPTZ      NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ      NOT NULL DEFAULT now()
);
CREATE INDEX idx_users_role  ON public.users(role);
CREATE INDEX idx_users_actif ON public.users(actif) WHERE role = 'sage_femme';

-- ═══════════════════════════════════════════════════════
-- TABLE : demandes  (@sensitive : tel)
-- ═══════════════════════════════════════════════════════

CREATE SEQUENCE IF NOT EXISTS demandes_seq START 1;

CREATE TABLE public.demandes (
  id                             UUID               PRIMARY KEY DEFAULT gen_random_uuid(),
  identifiant_unique             TEXT               NOT NULL UNIQUE,  -- CONS-2026-0001
  tel                            TEXT               NOT NULL,          -- @sensitive
  type                           type_demande       NOT NULL DEFAULT 'nouvelle_demande',
  canal                          canal_contact      NOT NULL,
  heure_arrivee_patiente         TIMESTAMPTZ        NOT NULL,
  heure_saisie_systeme           TIMESTAMPTZ        NOT NULL DEFAULT now(),
  message_patiente               TEXT,
  statut                         statut_teleconseil NOT NULL DEFAULT 'a_faire',
  sf_assignee_id                 UUID               REFERENCES public.users(id),
  notes                          TEXT,
  motif_annulation               motif_annulation,
  motif_annulation_autre         TEXT,
  justificatif_depassement       motif_depassement,
  justificatif_depassement_autre TEXT,
  created_at                     TIMESTAMPTZ        NOT NULL DEFAULT now(),
  updated_at                     TIMESTAMPTZ        NOT NULL DEFAULT now(),
  created_by                     UUID               REFERENCES public.users(id)
);
CREATE INDEX idx_demandes_statut     ON public.demandes(statut);
CREATE INDEX idx_demandes_created_at ON public.demandes(created_at DESC);
CREATE INDEX idx_demandes_type       ON public.demandes(type);

-- Trigger : génère CONS-YYYY-NNNN automatiquement à l'INSERT
CREATE OR REPLACE FUNCTION public.generate_identifiant_unique()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.identifiant_unique := 'CONS-' ||
    EXTRACT(YEAR FROM now())::TEXT || '-' ||
    LPAD(nextval('demandes_seq')::TEXT, 4, '0');
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_demandes_identifiant
  BEFORE INSERT ON public.demandes
  FOR EACH ROW
  EXECUTE FUNCTION public.generate_identifiant_unique();

-- ═══════════════════════════════════════════════════════
-- TABLE : disponibilites
-- ═══════════════════════════════════════════════════════

CREATE TABLE public.disponibilites (
  id         UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  sf_id      UUID          NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  date       DATE          NOT NULL,
  creneau    creneau_dispo NOT NULL,
  verrouille BOOLEAN       NOT NULL DEFAULT false,  -- vrai si teleconseil assigné sur ce créneau
  created_at TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ   NOT NULL DEFAULT now(),
  UNIQUE (sf_id, date, creneau)
);
CREATE INDEX idx_disponibilites_sf_id ON public.disponibilites(sf_id, date);

-- ═══════════════════════════════════════════════════════
-- TABLE : teleconseils  — une ligne par tentative de dispatch
-- IMPORTANT : chaque dispatch crée une NOUVELLE ligne (audit trail)
-- ═══════════════════════════════════════════════════════

CREATE TABLE public.teleconseils (
  id               UUID               PRIMARY KEY DEFAULT gen_random_uuid(),
  demande_id       UUID               NOT NULL REFERENCES public.demandes(id),
  sf_id            UUID               NOT NULL REFERENCES public.users(id),
  statut           statut_teleconseil NOT NULL DEFAULT 'en_attente_sf',
  ordre_dispatch   INT                NOT NULL DEFAULT 1,
  heure_dispatch   TIMESTAMPTZ        NOT NULL DEFAULT now(),
  heure_expiration TIMESTAMPTZ,       -- heure_dispatch + 15 min, calculé par l'app
  action_sf        TEXT,              -- null | 'accepte' | 'refuse' | 'timeout'
  heure_action     TIMESTAMPTZ,
  -- Données copiées de demandes pour que la SF puisse lire sans accéder à demandes
  message_patiente TEXT,              -- copié de demandes.message_patiente à l'INSERT
  created_at       TIMESTAMPTZ        NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ        NOT NULL DEFAULT now()
);
CREATE INDEX idx_teleconseils_demande_id ON public.teleconseils(demande_id);
CREATE INDEX idx_teleconseils_sf_id      ON public.teleconseils(sf_id);
CREATE INDEX idx_teleconseils_statut     ON public.teleconseils(statut);

-- ═══════════════════════════════════════════════════════
-- TABLE : rapports_conseil  — AUCUN champ tel par conception (NFR-4, AC-7)
-- ═══════════════════════════════════════════════════════

CREATE TABLE public.rapports_conseil (
  id                             UUID             PRIMARY KEY DEFAULT gen_random_uuid(),
  teleconseil_id                 UUID             NOT NULL UNIQUE REFERENCES public.teleconseils(id),
  sf_id                          UUID             NOT NULL REFERENCES public.users(id),
  -- Données patiente anonymisées (JAMAIS de tel ici)
  age                            INT              NOT NULL CHECK (age > 0 AND age < 150),
  sexe                           TEXT             NOT NULL,
  profession                     TEXT,
  statut_marital                 TEXT,
  ville                          TEXT             NOT NULL,
  quartier                       TEXT,
  -- Données téléconseil
  service                        TEXT             NOT NULL,
  motifs                         TEXT[]           NOT NULL,  -- max 3, ex: ['grossesse', 'nutrition']
  type_echange                   TEXT,
  duree_appel                    INT              NOT NULL CHECK (duree_appel > 0),  -- minutes
  resultat                       resultat_rapport NOT NULL,
  commentaires                   TEXT,            -- visible uniquement par Admin (Story 6.3)
  source_decouverte              source_decouverte,
  -- Centres d'orientation (JSONB pour éviter table liaison)
  -- Format : [{"nom":"...", "ville":"...", "localite":"...", "telephone":"..."}]
  centres_orientes               JSONB,
  -- Horodatages
  heure_completion               TIMESTAMPTZ      NOT NULL DEFAULT now(),
  duree_totale_prise_en_charge_s INT,             -- secondes, calculé par l'app
  -- Toggle suivi recommandé (Story 3.1 — alimente la table suivis)
  suivi_recommande               BOOLEAN          NOT NULL DEFAULT false,
  date_suivi_suggeree            DATE,
  created_at                     TIMESTAMPTZ      NOT NULL DEFAULT now(),
  updated_at                     TIMESTAMPTZ      NOT NULL DEFAULT now()  -- suivi modifications (idempotence submit_rapport ON CONFLICT)
);
CREATE INDEX idx_rapports_sf_id      ON public.rapports_conseil(sf_id);
CREATE INDEX idx_rapports_completion ON public.rapports_conseil(heure_completion DESC);

-- ═══════════════════════════════════════════════════════
-- TABLES : gains et paiements
-- ═══════════════════════════════════════════════════════

CREATE TABLE public.gains (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  sf_id          UUID        NOT NULL REFERENCES public.users(id),
  teleconseil_id UUID        NOT NULL UNIQUE REFERENCES public.teleconseils(id),
  montant        INT         NOT NULL DEFAULT 0,  -- FCFA, défini par tarif dans config
  mois           DATE        NOT NULL,            -- premier jour du mois, ex: 2026-06-01
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_gains_sf_id_mois ON public.gains(sf_id, mois DESC);

CREATE TABLE public.paiements (
  id             UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
  sf_id          UUID            NOT NULL REFERENCES public.users(id),
  montant        INT             NOT NULL CHECK (montant > 0),  -- FCFA
  date_paiement  DATE            NOT NULL,
  mois           DATE            NOT NULL,
  statut         statut_paiement NOT NULL DEFAULT 'en_attente',
  notes          TEXT,
  enregistre_par UUID            REFERENCES public.users(id),  -- admin uniquement
  created_at     TIMESTAMPTZ     NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ     NOT NULL DEFAULT now()
);
CREATE INDEX idx_paiements_sf_id_mois ON public.paiements(sf_id, mois DESC);
CREATE INDEX idx_paiements_statut     ON public.paiements(statut);

-- ═══════════════════════════════════════════════════════
-- TABLES : formations et formations_completions
-- (11ème table — requise par FR-10/FR-17, non comptée dans AC-1)
-- ═══════════════════════════════════════════════════════

-- Catalogue de formations (global, visible par toutes les SF)
CREATE TABLE public.formations (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  intitule       TEXT        NOT NULL,
  description    TEXT,
  date_formation DATE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by     UUID        REFERENCES public.users(id)
);

-- Table de jonction : quelle SF a complété quelle formation
CREATE TABLE public.formations_completions (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  formation_id UUID        NOT NULL REFERENCES public.formations(id) ON DELETE CASCADE,
  sf_id        UUID        NOT NULL REFERENCES public.users(id),
  completed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (formation_id, sf_id)
);
CREATE INDEX idx_formations_completions_sf        ON public.formations_completions(sf_id);
CREATE INDEX idx_formations_completions_formation ON public.formations_completions(formation_id);

-- ═══════════════════════════════════════════════════════
-- TABLE : centres_sante
-- ═══════════════════════════════════════════════════════

CREATE TABLE public.centres_sante (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  nom        TEXT        NOT NULL,
  ville      TEXT        NOT NULL,
  localite   TEXT,
  telephone  TEXT,
  actif      BOOLEAN     NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_centres_ville ON public.centres_sante(ville);
CREATE INDEX idx_centres_nom   ON public.centres_sante(nom);

-- ═══════════════════════════════════════════════════════
-- TABLE : suivis  (@sensitive : tel)
-- ═══════════════════════════════════════════════════════

CREATE TABLE public.suivis (
  id                 UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  rapport_conseil_id UUID         NOT NULL REFERENCES public.rapports_conseil(id),
  sf_initiale_id     UUID         NOT NULL REFERENCES public.users(id),
  tel                TEXT         NOT NULL,  -- @sensitive
  date_suivi_suggeree DATE,
  sf_assignee_id     UUID         REFERENCES public.users(id),  -- nullable
  statut             statut_suivi NOT NULL DEFAULT 'a_attribuer',
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE (rapport_conseil_id)   -- un seul suivi par rapport (migration 009 ajoute la contrainte nommée sur DB existante)
);
CREATE INDEX idx_suivis_statut      ON public.suivis(statut);
CREATE INDEX idx_suivis_date_suivi  ON public.suivis(date_suivi_suggeree);
