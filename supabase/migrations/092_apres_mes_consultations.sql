-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 092 : « Mon impact » pour les sages-femmes (Sophietall, 2026-11-03)
-- ═══════════════════════════════════════════════════════
-- 1. Sécurité : la sage-femme pouvait lire TOUTES les colonnes de ses propres rapports
--    (policy rapports_sf_own_read), dont l'avis de la personne (satisfaction_reponse) et les
--    commentaires réservés à l'admin — l'appli ne les affichait pas, mais rien ne l'empêchait.
--    La policy est supprimée : la SF passe par get_rapports_sf, qui ne renvoie que les
--    colonnes affichées sur ses cartes de consultation.
-- 2. get_apres_mes_consultations : ce que sont devenues les personnes qu'elle a conseillées,
--    en résultats simplifiés (avis seulement s'il est positif — point 5 —, jamais les mots bruts de la
--    personne, jamais de numéro) — seulement ses propres consultations (depuis le début : « Mon impact »).
-- 3. suivis.etat_nouvelles : réponse au suivi du jour J résumée par le bot
--    ('mieux' | 'pas_mieux' | 'pas_clair').

ALTER TABLE public.suivis
  ADD COLUMN IF NOT EXISTS etat_nouvelles TEXT CHECK (etat_nouvelles IN ('mieux', 'pas_mieux', 'pas_clair'));

-- 4. Après « oui, j'y suis allé·e » au centre conseillé (Sophietall, 2026-11-03) : le bot demande
--    si ça s'est bien passé — bien reçu·e ? réponses à ses questions ? — pour rendre compte aux
--    centres partenaires (SSSU-SAJ). Réponse brute (équipe seulement) + lecture simplifiée.
ALTER TABLE public.rapports_conseil
  ADD COLUMN IF NOT EXISTS orientation_experience_demandee_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS orientation_experience             TEXT,
  ADD COLUMN IF NOT EXISTS orientation_experience_at          TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS orientation_centre_visite          TEXT,
  ADD COLUMN IF NOT EXISTS orientation_bien_recu              BOOLEAN,
  ADD COLUMN IF NOT EXISTS orientation_reponses_obtenues      BOOLEAN;


-- 5. « Mon impact » (Sophietall, 2026-11-03) : la sage-femme voit les avis CLAIREMENT POSITIFS
--    et sans détail personnel (classés par le cron, classerAvisPartageables). Les autres avis
--    ne lui sont jamais montrés.
ALTER TABLE public.rapports_conseil
  ADD COLUMN IF NOT EXISTS avis_partageable BOOLEAN,
  ADD COLUMN IF NOT EXISTS avis_classe_at   TIMESTAMPTZ;

-- Si l'avis change (réponse corrigée), il faut le reclasser.
CREATE OR REPLACE FUNCTION public.reclasser_avis() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.satisfaction_reponse IS DISTINCT FROM OLD.satisfaction_reponse THEN
    NEW.avis_partageable := NULL;
    NEW.avis_classe_at := NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_reclasser_avis ON public.rapports_conseil;
CREATE TRIGGER trg_reclasser_avis BEFORE UPDATE OF satisfaction_reponse ON public.rapports_conseil
  FOR EACH ROW EXECUTE FUNCTION public.reclasser_avis();

DROP POLICY IF EXISTS "rapports_sf_own_read" ON public.rapports_conseil;

CREATE OR REPLACE FUNCTION public.get_rapports_sf(p_teleconseil_ids UUID[])
RETURNS TABLE (
  teleconseil_id UUID,
  service        TEXT,
  motifs         TEXT[],
  resultat       TEXT,
  age            INT,
  sexe           TEXT,
  ville          TEXT,
  duree_appel    INT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT r.teleconseil_id, r.service, r.motifs, r.resultat::text, r.age, r.sexe::text, r.ville, r.duree_appel
  FROM public.rapports_conseil r
  WHERE r.teleconseil_id = ANY(p_teleconseil_ids)
    AND r.sf_id = auth.uid()
    AND COALESCE(public.user_role(), '') = 'sage_femme';
$$;

REVOKE ALL ON FUNCTION public.get_rapports_sf(UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_rapports_sf(UUID[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_apres_mes_consultations()
RETURNS TABLE (
  rapport_id            UUID,
  identifiant           TEXT,
  date_consultation     TIMESTAMPTZ,
  service               TEXT,
  motifs                TEXT[],
  resume                TEXT,     -- son propre résumé du cas (diagnostic du rapport)
  age                   INT,
  sexe                  TEXT,
  suivi_recommande      BOOLEAN,
  date_suivi_suggeree   DATE,
  centres               TEXT[],
  accord_suivi          TEXT,     -- 'oui' | 'non' | 'pas_de_reponse' | 'pas_demande'
  nouvelles             TEXT,     -- 'mieux' | 'pas_mieux' | 'pas_clair' | 'en_attente' | null
  suivi_fait_par_sage   BOOLEAN,
  orientation           TEXT,     -- 'y_est_allee' | 'pas_allee' | 'a_lire' | 'pas_de_reponse' | 'en_attente' | null
  nouvelle_seance       BOOLEAN,
  bien_recu_centre      BOOLEAN,  -- après « oui, j'y suis allé·e » : bien reçu·e ?
  reponses_centre       BOOLEAN,  -- … et réponses à ses questions ?
  avis_positif          TEXT      -- avis seulement s'il est positif et sans détail personnel
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT
    r.id,
    d.identifiant_unique,
    r.heure_completion,
    r.service,
    r.motifs,
    r.diagnostic,
    r.age,
    r.sexe::text,
    (s.id IS NOT NULL),
    COALESCE(s.date_suivi_suggeree, r.date_suivi_suggeree),
    ARRAY(SELECT c->>'nom' FROM jsonb_array_elements(COALESCE(r.centres_orientes, '[]'::jsonb)) c),
    CASE
      WHEN s.id IS NULL OR s.accord_demande_at IS NULL THEN 'pas_demande'
      WHEN s.accord_patiente IS TRUE THEN 'oui'
      WHEN s.accord_patiente IS FALSE THEN 'non'
      ELSE 'pas_de_reponse'
    END,
    CASE
      WHEN s.id IS NULL THEN NULL
      WHEN s.etat_nouvelles IS NOT NULL THEN s.etat_nouvelles
      WHEN s.nouvelles_demandees_at IS NOT NULL AND s.reponse_patiente IS NULL THEN 'en_attente'
      ELSE NULL
    END,
    (s.statut = 'realise' AND s.sf_assignee_id IS NOT NULL),
    CASE
      WHEN COALESCE(jsonb_array_length(r.centres_orientes), 0) = 0 THEN NULL
      WHEN r.orientation_relance_at IS NULL THEN 'en_attente'
      WHEN r.orientation_rendue IS TRUE THEN 'y_est_allee'
      WHEN r.orientation_rendue IS FALSE THEN 'pas_allee'
      WHEN r.orientation_reponse IS NOT NULL THEN 'a_lire'
      ELSE 'pas_de_reponse'
    END,
    EXISTS (
      SELECT 1 FROM public.demandes d2
      WHERE right(regexp_replace(d2.tel, '\D', '', 'g'), 8) = right(regexp_replace(d.tel, '\D', '', 'g'), 8)
        AND d2.id <> d.id
        AND d2.created_at > r.heure_completion
        AND d2.statut::text <> 'annule'
    ),
    r.orientation_bien_recu,
    r.orientation_reponses_obtenues,
    CASE WHEN r.avis_partageable IS TRUE THEN r.satisfaction_reponse END
  FROM public.rapports_conseil r
  JOIN public.teleconseils t ON t.id = r.teleconseil_id
  JOIN public.demandes d     ON d.id = t.demande_id
  LEFT JOIN public.suivis s  ON s.rapport_conseil_id = r.id
  WHERE r.sf_id = auth.uid()
    AND COALESCE(public.user_role(), '') = 'sage_femme'
  ORDER BY r.heure_completion DESC;
$$;

REVOKE ALL ON FUNCTION public.get_apres_mes_consultations() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_apres_mes_consultations() TO authenticated;
