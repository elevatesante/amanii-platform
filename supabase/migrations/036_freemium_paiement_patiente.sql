-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 036 : Freemium — chatbot gratuit + mise en
-- relation payante (Wave). FICHIER ACCÈDE À DES CHAMPS @sensitive (tel)
-- ═══════════════════════════════════════════════════════
--
-- Principe : une demande n'est créée dans `demandes` qu'une fois le
-- paiement confirmé (ou immédiatement si urgence détectée par le bot,
-- gratuite). Le funnel de paiement (y compris tentatives échouées ou
-- abandonnées) vit dans `paiements_patientes`, indépendante du enum
-- statut_teleconseil pour ne pas impacter les filtres CC/Admin existants.

CREATE TYPE service_patiente AS ENUM ('conseil', 'ecoute');
CREATE TYPE statut_paiement_patiente AS ENUM ('en_attente', 'paye', 'echoue', 'annule', 'expire');

-- ═══════════════════════════════════════════════════════
-- TABLE : paiements_patientes  (@sensitive : tel)
-- ═══════════════════════════════════════════════════════

CREATE TABLE public.paiements_patientes (
  id               UUID                     PRIMARY KEY DEFAULT gen_random_uuid(),
  tel              TEXT                     NOT NULL,  -- @sensitive
  service          service_patiente         NOT NULL,
  montant          INT                      NOT NULL CHECK (montant > 0),  -- FCFA, snapshot du tarif à la création
  statut           statut_paiement_patiente NOT NULL DEFAULT 'en_attente',
  wave_session_id  TEXT                     UNIQUE,    -- id de la session Wave Checkout
  wave_launch_url  TEXT,                               -- lien de paiement envoyé à la patiente
  motif            TEXT,                               -- résumé recueilli par le bot, copié vers demandes.message_patiente
  demande_id       UUID                     REFERENCES public.demandes(id),  -- rempli une fois la demande créée
  created_at       TIMESTAMPTZ              NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ              NOT NULL DEFAULT now(),
  confirmed_at     TIMESTAMPTZ
);
CREATE INDEX idx_paiements_patientes_tel    ON public.paiements_patientes(tel);
CREATE INDEX idx_paiements_patientes_statut ON public.paiements_patientes(statut);

ALTER TABLE public.paiements_patientes ENABLE ROW LEVEL SECURITY;

-- Accédée principalement via service_role (webhooks WhatsApp/Wave, jamais de
-- session côté patiente). CC et Admin ont un accès complet en plus, pour la
-- traçabilité — même périmètre que `demandes` (SF : zéro accès, champ tel).
CREATE POLICY "paiements_patientes_cc_all" ON public.paiements_patientes FOR ALL TO authenticated
  USING (public.user_role() = 'coordinatrice')
  WITH CHECK (public.user_role() = 'coordinatrice');

CREATE POLICY "paiements_patientes_admin_all" ON public.paiements_patientes FOR ALL TO authenticated
  USING (public.user_role() = 'admin');

-- ═══════════════════════════════════════════════════════
-- TABLE : demandes — service acheté, paiement associé, urgence
-- ═══════════════════════════════════════════════════════

ALTER TABLE public.demandes
  ADD COLUMN service_type         service_patiente,  -- NULL = créée manuellement par la CC (pas d'achat)
  ADD COLUMN paiement_patiente_id UUID REFERENCES public.paiements_patientes(id),
  ADD COLUMN urgence              BOOLEAN NOT NULL DEFAULT false;  -- bypass paiement, badge prioritaire CC

-- ═══════════════════════════════════════════════════════
-- TABLE : whatsapp_conversations — évite de régénérer un lien Wave tant
-- qu'un paiement est déjà en attente pour cette conversation
-- ═══════════════════════════════════════════════════════

ALTER TABLE public.whatsapp_conversations
  ADD COLUMN paiement_patiente_id UUID REFERENCES public.paiements_patientes(id);

-- ═══════════════════════════════════════════════════════
-- CONFIG : tarifs patiente (éditables sans déploiement)
-- ═══════════════════════════════════════════════════════

INSERT INTO public.config (cle, valeur) VALUES
  ('tarif_patiente_conseil', '1500'),
  ('tarif_patiente_ecoute', '3000')
ON CONFLICT (cle) DO NOTHING;

-- ═══════════════════════════════════════════════════════
-- submit_rapport : rémunération SF basée sur le service payé par la
-- patiente (demandes.service_type) quand il est connu, plutôt que sur la
-- durée d'appel — décision confirmée par Sophie le 2026-08-09. Fallback
-- sur l'ancienne règle par durée pour les demandes créées manuellement
-- par la CC (sans achat en ligne, service_type NULL).
-- ═══════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.submit_rapport(
  p_teleconseil_id   UUID,
  p_age              INT,
  p_sexe             TEXT,
  p_profession       TEXT,
  p_statut_marital   TEXT,
  p_ville            TEXT,
  p_quartier         TEXT,
  p_service          TEXT,
  p_motifs           TEXT[],
  p_type_echange     TEXT,
  p_duree_appel      INT,
  p_resultat         TEXT,
  p_commentaires     TEXT,
  p_source_decouverte TEXT,
  p_centres_orientes JSONB,
  p_suivi_recommande BOOLEAN,
  p_date_suivi_suggeree DATE
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rapport_id        UUID;
  v_demande_id        UUID;
  v_heure_arrivee     TIMESTAMPTZ;
  v_tel               TEXT;  -- @sensitive — jamais transmis au frontend
  v_service_type      service_patiente;
  v_duree_s           INT;
  v_sf_id             UUID;
  v_montant           INT;
BEGIN
  v_sf_id := auth.uid();

  -- Guard : le téléconseil appartient à la SF connectée et est en statut accepte
  SELECT demande_id INTO v_demande_id
  FROM public.teleconseils
  WHERE id = p_teleconseil_id
    AND sf_id = v_sf_id
    AND statut = 'accepte';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Téléconseil introuvable ou non autorisé';
  END IF;

  -- Récupérer heure_arrivee_patiente, tel et service_type depuis demandes (@sensitive)
  SELECT heure_arrivee_patiente, tel, service_type
  INTO v_heure_arrivee, v_tel, v_service_type
  FROM public.demandes
  WHERE id = v_demande_id;

  IF NOT FOUND OR v_heure_arrivee IS NULL THEN
    RAISE EXCEPTION 'Demande introuvable pour ce téléconseil';
  END IF;

  -- Calculer la durée totale de prise en charge (floor à 0 si heure_arrivee incohérente)
  v_duree_s := GREATEST(0, EXTRACT(EPOCH FROM (now() - v_heure_arrivee))::INT);

  -- Insérer le rapport — idempotent via ON CONFLICT
  INSERT INTO public.rapports_conseil (
    teleconseil_id, sf_id,
    age, sexe, profession, statut_marital, ville, quartier,
    service, motifs, type_echange, duree_appel,
    resultat, commentaires, source_decouverte, centres_orientes,
    suivi_recommande, date_suivi_suggeree,
    heure_completion, duree_totale_prise_en_charge_s
  )
  VALUES (
    p_teleconseil_id, v_sf_id,
    p_age, p_sexe, p_profession, p_statut_marital, p_ville, p_quartier,
    p_service, p_motifs, p_type_echange, p_duree_appel,
    p_resultat,
    p_commentaires,
    p_source_decouverte,
    p_centres_orientes,
    p_suivi_recommande, p_date_suivi_suggeree,
    now(), v_duree_s
  )
  ON CONFLICT (teleconseil_id) DO UPDATE
    SET heure_completion = now()   -- rapports_conseil n'a pas de colonne updated_at ; on touche une colonne réelle
  RETURNING id INTO v_rapport_id;

  -- Mettre à jour le statut du téléconseil à realise
  UPDATE public.teleconseils
  SET statut       = 'realise',
      heure_action = now(),
      updated_at   = now()
  WHERE id = p_teleconseil_id
    AND statut = 'accepte';

  -- Faire passer la DEMANDE en "réalisé" pour qu'elle bascule dans « Terminé »
  -- côté coordinatrice (le tableau se base sur le statut de la demande).
  UPDATE public.demandes
  SET statut     = 'realise',
      updated_at = now()
  WHERE id = v_demande_id;

  -- Enregistrer le gain de la SF pour ce téléconseil (idempotent — un seul gain par téléconseil)
  -- Tarif : service payé par la patiente (Écoute = 1800, Conseil = 900) si connu,
  -- sinon fallback sur la durée d'appel (demandes créées manuellement par la CC).
  v_montant := CASE
    WHEN v_service_type = 'ecoute'  THEN 1800
    WHEN v_service_type = 'conseil' THEN 900
    WHEN p_duree_appel > 21         THEN 1800
    ELSE 900
  END;
  INSERT INTO public.gains (sf_id, teleconseil_id, montant, mois)
  VALUES (v_sf_id, p_teleconseil_id, v_montant, date_trunc('month', now())::date)
  ON CONFLICT (teleconseil_id) DO NOTHING;

  -- Créer le suivi si recommandé (@sensitive : tel vient de demandes)
  IF p_suivi_recommande THEN
    INSERT INTO public.suivis (
      rapport_conseil_id, sf_initiale_id,
      tel,  -- @sensitive — jamais retourné au frontend
      date_suivi_suggeree, statut
    )
    VALUES (
      v_rapport_id, v_sf_id,
      v_tel,
      p_date_suivi_suggeree,
      'a_attribuer'
    )
    ON CONFLICT (rapport_conseil_id) DO NOTHING;
  END IF;

  RETURN v_rapport_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_rapport(
  UUID, INT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT,
  TEXT[], TEXT, INT, TEXT, TEXT, TEXT, JSONB,
  BOOLEAN, DATE
) TO authenticated;
