-- Migration 072 : abonnement au compagnon de cycle + suppression/anonymisation des données
-- (Sophietall avec John/PM, 2026-09-24).
--
-- Règles validées :
--  - gratuit les 2 premiers mois de suivi de CHAQUE patiente (depuis son premier cycle
--    enregistré), puis 500 F / mois ou 1 200 F / 3 mois ;
--  - 7 jours avant la fin : résumé de son cycle + les deux tarifs ; à la fin sans paiement :
--    rappels en pause, historique et bot gardés, résumé à conserver ;
--  - paiement par lien Wave fixe vérifié à la main (même circuit que les consultations,
--    migration 067) en attendant l'API Wave ;
--  - numéros hors Côte d'Ivoire : pas d'encaissement possible, compagnon gratuit ;
--  - « supprime mes données » à tout moment ; anonymisation automatique après 12 mois sans
--    aucun message. Seules des statistiques sans numéro, sans texte libre et sans date
--    exacte sont conservées (cycles_stats_anonymes), sans table de correspondance.
-- Logique : api/_lib/abonnementCycle.ts (cron check-delais) et api/whatsapp/webhook.ts.

CREATE TABLE public.abonnements_cycle (
  tel                  TEXT        PRIMARY KEY,  -- @sensitive
  debut_essai          TIMESTAMPTZ NOT NULL,
  fin_essai            TIMESTAMPTZ NOT NULL,
  actif_jusqua         TIMESTAMPTZ,              -- fin de la période payée (NULL = jamais payé)
  prevenue_j7_at       TIMESTAMPTZ,              -- message « bientôt la fin » envoyé
  pause_notifiee_at    TIMESTAMPTZ,              -- message « en pause » envoyé pour la période échue
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.abonnements_cycle ENABLE ROW LEVEL SECURITY;

CREATE POLICY abonnements_cycle_admin_read ON public.abonnements_cycle
  FOR SELECT
  TO authenticated
  USING (COALESCE(user_role(), '') IN ('admin', 'coordinatrice'));

-- Patientes déjà suivies : leur essai de 2 mois démarre à leur premier cycle enregistré.
INSERT INTO public.abonnements_cycle (tel, debut_essai, fin_essai)
SELECT tel, MIN(created_at), MIN(created_at) + INTERVAL '2 months'
FROM public.cycles_journal
GROUP BY tel
ON CONFLICT (tel) DO NOTHING;

-- Paiements d'abonnement dans la même table que les consultations.
ALTER TYPE service_patiente ADD VALUE IF NOT EXISTS 'cycle_1_mois';
ALTER TYPE service_patiente ADD VALUE IF NOT EXISTS 'cycle_3_mois';

INSERT INTO public.config (cle, valeur) VALUES
  ('tarif_patiente_cycle_1_mois', '500'),
  ('tarif_patiente_cycle_3_mois', '1200'),
  ('wave_lien_cycle_1_mois', 'https://pay.wave.com/m/M_ci_CBCX7YCUlWTv/c/ci/?amount=500'),
  ('wave_lien_cycle_3_mois', 'https://pay.wave.com/m/M_ci_CBCX7YCUlWTv/c/ci/?amount=1200')
ON CONFLICT (cle) DO NOTHING;

-- Statistiques anonymes : aucune colonne ne permet de retrouver la patiente.
CREATE TABLE public.cycles_stats_anonymes (
  id                    UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tranche_age           TEXT,        -- '<18', '18-24', '25-34', '35+'
  duree_cycle_jours     INTEGER,
  duree_regles_jours    INTEGER,
  nb_cycles             INTEGER,
  regularite            TEXT,
  flux                  TEXT,
  douleur               TEXT,
  autres_symptomes      TEXT[],
  mois_debut_suivi      TEXT,        -- 'AAAA-MM', jamais de date exacte
  motif                 TEXT NOT NULL CHECK (motif IN ('demande_patiente', 'inactivite_12_mois')),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.cycles_stats_anonymes ENABLE ROW LEVEL SECURITY;

CREATE POLICY cycles_stats_anonymes_admin_read ON public.cycles_stats_anonymes
  FOR SELECT
  TO authenticated
  USING (COALESCE(user_role(), '') = 'admin');

-- Validation manuelle d'un paiement : les abonnements prolongent la période payée au lieu
-- de créer une demande de consultation. Remplace la version de la migration 067.
CREATE OR REPLACE FUNCTION public.valider_paiement_manuel(p_paiement_id UUID, p_recu BOOLEAN)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_paiement public.paiements_patientes%ROWTYPE;
  v_demande_id UUID;
  v_mois INTEGER;
BEGIN
  -- COALESCE : pour un appelant anonyme user_role() est NULL, et NULL NOT IN (...) est
  -- NULL donc laisserait passer.
  IF COALESCE(public.user_role(), '') NOT IN ('coordinatrice', 'admin') THEN
    RAISE EXCEPTION 'Accès refusé';
  END IF;

  SELECT * INTO v_paiement FROM public.paiements_patientes WHERE id = p_paiement_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Paiement introuvable';
  END IF;
  IF v_paiement.statut NOT IN ('en_attente', 'a_verifier') THEN
    RAISE EXCEPTION 'Ce paiement a déjà été traité';
  END IF;

  IF NOT p_recu THEN
    -- La patiente peut redéclarer son paiement : le bot repasse alors le paiement en
    -- 'a_verifier' (api/whatsapp/webhook.ts).
    UPDATE public.paiements_patientes
      SET statut = 'echoue', verifie_par = auth.uid(), updated_at = now()
      WHERE id = p_paiement_id;
    RETURN NULL;
  END IF;

  IF v_paiement.service::text IN ('cycle_1_mois', 'cycle_3_mois') THEN
    v_mois := CASE WHEN v_paiement.service::text = 'cycle_3_mois' THEN 3 ELSE 1 END;
    -- Prolonge à partir de la fin de l'essai ou de la période payée si elle court encore,
    -- sinon à partir d'aujourd'hui (réabonnement après une pause).
    UPDATE public.abonnements_cycle
      SET actif_jusqua = GREATEST(now(), fin_essai, COALESCE(actif_jusqua, now())) + make_interval(months => v_mois),
          pause_notifiee_at = NULL,
          prevenue_j7_at = NULL,
          updated_at = now()
      WHERE tel = v_paiement.tel;
    UPDATE public.paiements_patientes
      SET statut = 'paye', confirmed_at = now(), verifie_par = auth.uid(), updated_at = now()
      WHERE id = p_paiement_id;
    RETURN NULL;
  END IF;

  INSERT INTO public.demandes (
    tel, type, canal, heure_arrivee_patiente, message_patiente, service_type,
    paiement_patiente_id, created_by
  ) VALUES (
    v_paiement.tel, 'nouvelle_demande', 'whatsapp', now(), v_paiement.motif, v_paiement.service,
    v_paiement.id, auth.uid()
  )
  RETURNING id INTO v_demande_id;

  UPDATE public.paiements_patientes
    SET statut = 'paye', confirmed_at = now(), demande_id = v_demande_id,
        verifie_par = auth.uid(), updated_at = now()
    WHERE id = p_paiement_id;

  UPDATE public.whatsapp_conversations SET demande_id = v_demande_id WHERE tel = v_paiement.tel;

  RETURN v_demande_id;
END;
$$;

REVOKE ALL ON FUNCTION public.valider_paiement_manuel(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valider_paiement_manuel(UUID, BOOLEAN) TO authenticated;
