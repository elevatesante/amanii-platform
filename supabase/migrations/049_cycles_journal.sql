-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 049 : cycles_journal — nouveau produit "suivi du
-- cycle", phase septembre 2026 (gratuit, sur demande explicite de la
-- patiente uniquement — voir mémoire projet_pivot_suivi_cycle_sept2026).
-- FICHIER ACCÈDE À DES CHAMPS @sensitive (tel)
-- ═══════════════════════════════════════════════════════
--
-- Volontairement minimal : deux tables seulement, pas d'abonnement ni de
-- paiement pour l'instant (abonnements_cycle et l'enum service_patiente
-- étendu suivront en octobre, une fois ce produit validé en usage gratuit).

-- ═══════════════════════════════════════════════════════
-- TABLE : cycles_journal  (@sensitive : tel)
-- Journal append-only des dates de règles déclarées par la patiente —
-- sert de base au calcul (fait à la volée, jamais stocké) de la moyenne
-- de cycle, de la prochaine date estimée et de la fenêtre de fertilité.
-- ═══════════════════════════════════════════════════════

CREATE TABLE public.cycles_journal (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tel                 TEXT        NOT NULL,  -- @sensitive
  date_debut_regles   DATE        NOT NULL,
  duree_regles_jours  INT         CHECK (duree_regles_jours IS NULL OR duree_regles_jours BETWEEN 1 AND 15),
  source              TEXT        NOT NULL DEFAULT 'declare' CHECK (source IN ('declare', 'rappel')),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_cycles_journal_tel ON public.cycles_journal(tel, date_debut_regles DESC);

ALTER TABLE public.cycles_journal ENABLE ROW LEVEL SECURITY;

-- Même périmètre que whatsapp_conversations (migration 040) : accédée
-- principalement via service_role (bot + cron), lecture Admin seule pour
-- le support/debug — pas de besoin CC identifié (elle gère le dispatch
-- des consultations, pas le suivi de cycle), aucune UI dédiée pour l'instant.
CREATE POLICY cycles_journal_admin_read ON public.cycles_journal
  FOR SELECT
  TO authenticated
  USING (user_role() = 'admin'::text);

-- ═══════════════════════════════════════════════════════
-- TABLE : cycles_rappels_envoyes  (@sensitive : tel)
-- Dédup des rappels proactifs (F1 fenêtre de fertilité, F2 J-3, F3 jour J
-- — voir amanii-contenu-medical-v1.md section F, encore "à valider" par la
-- sage-femme référente). Une ligne par rappel réellement envoyé, pour ne
-- jamais en renvoyer deux fois pour le même cycle estimé même si le cron
-- (api/cron/check-delais.ts) tourne toutes les 5 minutes.
-- ═══════════════════════════════════════════════════════

CREATE TABLE public.cycles_rappels_envoyes (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tel            TEXT        NOT NULL,  -- @sensitive
  type_rappel    TEXT        NOT NULL CHECK (type_rappel IN ('fenetre_fertilite', 'j_moins_3', 'jour_j')),
  date_reference DATE        NOT NULL,  -- date de règles estimée à laquelle ce rappel se rattache
  envoye_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tel, type_rappel, date_reference)
);

ALTER TABLE public.cycles_rappels_envoyes ENABLE ROW LEVEL SECURITY;

CREATE POLICY cycles_rappels_envoyes_admin_read ON public.cycles_rappels_envoyes
  FOR SELECT
  TO authenticated
  USING (user_role() = 'admin'::text);
