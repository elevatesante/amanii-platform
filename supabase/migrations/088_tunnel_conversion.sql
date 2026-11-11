-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 088 : journal des étapes du parcours + tunnel de conversion (Sophietall, 2026-11-01)
-- ═══════════════════════════════════════════════════════
-- Après le passage au payant (0 paiement depuis le 26/10), Sophietall veut voir à quelle étape
-- on perd les personnes et pourquoi. Les conversations brutes sont effacées au bout de 30 jours
-- (migration 087) : chaque étape est donc notée au fil de l'eau dans un journal gardé sans limite.
--
-- Minimisation des données : ni numéro, ni contenu de message, ni détail médical. Une personne
-- est un code anonyme (HMAC des 8 derniers chiffres du numéro avec un sel secret), le même à
-- chaque étape, pour la compter une seule fois. Lecture : admin seule (choix de Sophietall).
--
-- Étapes : conversation → besoin (catégorie) → proposition (prix annoncé) → lien (lien Wave créé)
-- → paiement_declare → paiement_confirme → consultation ; plus « frein » (pas d'argent, réfléchir…).
-- conversation / besoin / proposition / frein : notés par le webhook WhatsApp.
-- lien / paiement_* / consultation : notés par les triggers ci-dessous, quel que soit le chemin
-- (bot, validation admin, webhook Wave, coordination).

CREATE TABLE public.evenements_parcours (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  personne    TEXT        NOT NULL,  -- code anonyme, jamais le numéro
  etape       TEXT        NOT NULL CHECK (etape IN (
                'conversation', 'besoin', 'proposition', 'lien',
                'paiement_declare', 'paiement_confirme', 'consultation', 'frein')),
  valeur      TEXT,                  -- catégorie du besoin, type de frein, ou service (conseil/ecoute)
  source      TEXT,                  -- whatsapp_conversations.source au moment de l'étape
  campagne    TEXT,
  carte_jeune BOOLEAN     NOT NULL DEFAULT false,
  montant     INT,                   -- FCFA, pour lien / paiement_confirme
  payee       BOOLEAN,               -- consultation : payée par la patiente (false = gratuite, urgence, saisie à la main)
  est_test    BOOLEAN     NOT NULL DEFAULT false,  -- numéros de l'équipe, exclus des chiffres
  le          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_evenements_parcours_le       ON public.evenements_parcours(le);
CREATE INDEX idx_evenements_parcours_personne ON public.evenements_parcours(personne, etape);

ALTER TABLE public.evenements_parcours ENABLE ROW LEVEL SECURITY;

CREATE POLICY evenements_parcours_admin_read ON public.evenements_parcours
  FOR SELECT TO authenticated
  USING (COALESCE(public.user_role(), '') = 'admin');

-- Sel secret du code anonyme : aucune policy, lisible seulement par les fonctions SECURITY DEFINER.
CREATE TABLE public.parcours_secret (
  id  INT   PRIMARY KEY CHECK (id = 1),
  sel BYTEA NOT NULL
);
ALTER TABLE public.parcours_secret ENABLE ROW LEVEL SECURITY;
INSERT INTO public.parcours_secret (id, sel) VALUES (1, extensions.gen_random_bytes(32))
ON CONFLICT (id) DO NOTHING;

-- Numéros de l'équipe exclus des chiffres (8 derniers chiffres, séparés par des virgules).
INSERT INTO public.config (cle, valeur) VALUES ('parcours_numeros_test', '13650243')
ON CONFLICT (cle) DO NOTHING;

-- Note une étape. Ne lève jamais d'erreur : un souci de statistiques ne doit bloquer ni le bot,
-- ni un paiement, ni une consultation. Une même étape (même valeur) déjà notée pour la même
-- personne dans les 12 h n'est pas recomptée (le bot peut annoncer le prix deux fois).
CREATE OR REPLACE FUNCTION public.enregistrer_etape(
  p_tel     TEXT,
  p_etape   TEXT,
  p_valeur  TEXT        DEFAULT NULL,
  p_details JSONB       DEFAULT '{}'::jsonb,
  p_le      TIMESTAMPTZ DEFAULT now()
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_fin      TEXT := right(regexp_replace(COALESCE(p_tel, ''), '\D', '', 'g'), 8);
  v_personne TEXT;
  v_source   TEXT;
  v_campagne TEXT;
BEGIN
  IF length(v_fin) < 8 THEN RETURN; END IF;

  SELECT encode(extensions.hmac(v_fin::bytea, sel, 'sha256'), 'hex') INTO v_personne
  FROM public.parcours_secret WHERE id = 1;

  IF EXISTS (
    SELECT 1 FROM public.evenements_parcours
    WHERE personne = v_personne AND etape = p_etape
      AND valeur IS NOT DISTINCT FROM p_valeur
      AND le BETWEEN p_le - interval '12 hours' AND p_le + interval '12 hours'
  ) THEN RETURN; END IF;

  SELECT c.source, c.campagne INTO v_source, v_campagne
  FROM public.whatsapp_conversations c
  WHERE right(regexp_replace(c.tel, '\D', '', 'g'), 8) = v_fin
  LIMIT 1;

  INSERT INTO public.evenements_parcours
    (personne, etape, valeur, source, campagne, carte_jeune, montant, payee, est_test, le)
  VALUES (
    v_personne, p_etape, p_valeur, v_source, v_campagne,
    COALESCE((p_details->>'carte_jeune')::BOOLEAN, v_source = 'carte-jeune', false),
    (p_details->>'montant')::INT,
    (p_details->>'payee')::BOOLEAN,
    v_fin = ANY (string_to_array(COALESCE(
      (SELECT valeur FROM public.config WHERE cle = 'parcours_numeros_test'), ''), ',')),
    p_le
  );
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'enregistrer_etape(%) : %', p_etape, SQLERRM;
END;
$$;

REVOKE ALL ON FUNCTION public.enregistrer_etape(TEXT, TEXT, TEXT, JSONB, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enregistrer_etape(TEXT, TEXT, TEXT, JSONB, TIMESTAMPTZ) TO service_role;

-- Carte Jeune : le montant du lien est le tarif Carte Jeune de ce service.
CREATE OR REPLACE FUNCTION public.paiement_est_carte_jeune(p_service service_patiente, p_montant INT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.config
    WHERE cle = 'tarif_patiente_' || p_service::text || '_carte_jeune' AND valeur = p_montant::text
  );
$$;

-- Liens et paiements : à la création du lien, à la déclaration « j'ai payé » (a_verifier) et à
-- la confirmation (paye), quel que soit le chemin (bot, admin, webhook Wave).
CREATE OR REPLACE FUNCTION public.parcours_trigger_paiement()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_details JSONB := jsonb_build_object(
    'montant', NEW.montant,
    'carte_jeune', public.paiement_est_carte_jeune(NEW.service, NEW.montant));
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.enregistrer_etape(NEW.tel, 'lien', NEW.service::text, v_details, NEW.created_at);
  ELSIF NEW.statut IS DISTINCT FROM OLD.statut THEN
    IF NEW.statut::text = 'a_verifier' THEN
      PERFORM public.enregistrer_etape(NEW.tel, 'paiement_declare', NEW.service::text, v_details);
    ELSIF NEW.statut::text = 'paye' THEN
      PERFORM public.enregistrer_etape(NEW.tel, 'paiement_confirme', NEW.service::text, v_details,
        COALESCE(NEW.confirmed_at, now()));
    END IF;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'parcours_trigger_paiement : %', SQLERRM;
  RETURN NEW;
END;
$$;

CREATE TRIGGER parcours_paiement
  AFTER INSERT OR UPDATE OF statut ON public.paiements_patientes
  FOR EACH ROW EXECUTE FUNCTION public.parcours_trigger_paiement();

-- Consultation réalisée. payee = un paiement confirmé est rattaché à cette demande.
CREATE OR REPLACE FUNCTION public.parcours_trigger_demande()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.statut::text = 'realise' AND OLD.statut IS DISTINCT FROM NEW.statut THEN
    PERFORM public.enregistrer_etape(NEW.tel, 'consultation', NEW.service_type::text,
      jsonb_build_object('payee', EXISTS (
        SELECT 1 FROM public.paiements_patientes p WHERE p.demande_id = NEW.id AND p.statut = 'paye')));
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'parcours_trigger_demande : %', SQLERRM;
  RETURN NEW;
END;
$$;

CREATE TRIGGER parcours_demande
  AFTER UPDATE OF statut ON public.demandes
  FOR EACH ROW EXECUTE FUNCTION public.parcours_trigger_demande();

-- Historique depuis le passage au payant (22/10) : liens, paiements confirmés, consultations.
-- Les étapes conversation / besoin / proposition ne commencent qu'à partir de ce déploiement.
SELECT public.enregistrer_etape(p.tel, 'lien', p.service::text,
  jsonb_build_object('montant', p.montant, 'carte_jeune', public.paiement_est_carte_jeune(p.service, p.montant)),
  p.created_at)
FROM public.paiements_patientes p
WHERE p.created_at >= '2026-10-22';

SELECT public.enregistrer_etape(p.tel, 'paiement_confirme', p.service::text,
  jsonb_build_object('montant', p.montant, 'carte_jeune', public.paiement_est_carte_jeune(p.service, p.montant)),
  COALESCE(p.confirmed_at, p.updated_at))
FROM public.paiements_patientes p
WHERE p.created_at >= '2026-10-22' AND p.statut = 'paye';

SELECT public.enregistrer_etape(d.tel, 'consultation', d.service_type::text,
  jsonb_build_object('payee', EXISTS (
    SELECT 1 FROM public.paiements_patientes p WHERE p.demande_id = d.id AND p.statut = 'paye')),
  d.updated_at)
FROM public.demandes d
WHERE d.created_at >= '2026-10-22' AND d.statut::text = 'realise';

-- Tunnel pour la page admin. Les personnes comptées = celles qui ont au moins une étape dans
-- la période ; pour chacune, on regarde jusqu'où elle est allée, même après la fin de la période
-- (une patiente arrivée le 31 qui paie le 2 compte comme payée). SECURITY INVOKER : la policy
-- de lecture limite déjà à l'admin.
CREATE OR REPLACE FUNCTION public.stats_tunnel(
  p_debut        TIMESTAMPTZ,
  p_fin          TIMESTAMPTZ,
  p_source       TEXT    DEFAULT NULL,
  p_carte_jeune  BOOLEAN DEFAULT NULL,
  p_inclure_test BOOLEAN DEFAULT false
) RETURNS JSON
LANGUAGE sql
STABLE
AS $$
  WITH ev AS (
    SELECT * FROM public.evenements_parcours
    WHERE le >= p_debut AND (p_inclure_test OR NOT est_test)
  ),
  personnes AS (
    SELECT personne,
           COALESCE((array_agg(source ORDER BY le) FILTER (WHERE source IS NOT NULL))[1], 'inconnue') AS source,
           bool_or(carte_jeune) AS carte_jeune
    FROM ev
    WHERE personne IN (SELECT personne FROM ev WHERE le < p_fin)
    GROUP BY personne
  ),
  retenues AS (
    SELECT * FROM personnes
    WHERE (p_source IS NULL OR source = p_source)
      AND (p_carte_jeune IS NULL OR carte_jeune = p_carte_jeune)
  ),
  ev_r AS (
    SELECT ev.* FROM ev JOIN retenues r USING (personne)
  ),
  par_personne AS (
    SELECT personne,
           bool_or(etape = 'conversation')      AS conversation,
           bool_or(etape = 'besoin')            AS besoin,
           bool_or(etape = 'proposition')       AS proposition,
           bool_or(etape = 'lien')              AS lien,
           bool_or(etape = 'paiement_declare')  AS paiement_declare,
           bool_or(etape = 'paiement_confirme') AS paiement_confirme,
           bool_or(etape = 'consultation' AND payee) AS consultation,
           bool_or(etape = 'consultation' AND NOT COALESCE(payee, false)) AS consultation_gratuite
    FROM ev_r GROUP BY personne
  )
  SELECT json_build_object(
    'personnes', (SELECT COUNT(*) FROM retenues),
    'etapes', json_build_object(
      'conversation',      (SELECT COUNT(*) FILTER (WHERE conversation) FROM par_personne),
      'besoin',            (SELECT COUNT(*) FILTER (WHERE besoin) FROM par_personne),
      'proposition',       (SELECT COUNT(*) FILTER (WHERE proposition) FROM par_personne),
      'lien',              (SELECT COUNT(*) FILTER (WHERE lien) FROM par_personne),
      'paiement_declare',  (SELECT COUNT(*) FILTER (WHERE paiement_declare) FROM par_personne),
      'paiement_confirme', (SELECT COUNT(*) FILTER (WHERE paiement_confirme) FROM par_personne),
      'consultation',      (SELECT COUNT(*) FILTER (WHERE consultation) FROM par_personne)
    ),
    'consultations_gratuites', (SELECT COUNT(*) FILTER (WHERE consultation_gratuite) FROM par_personne),
    'encaisse', (SELECT COALESCE(SUM(montant), 0) FROM ev_r WHERE etape = 'paiement_confirme'),
    'besoins', (
      SELECT COALESCE(json_agg(b ORDER BY b.personnes DESC), '[]'::json) FROM (
        SELECT e.valeur AS categorie,
               COUNT(DISTINCT e.personne) AS personnes,
               COUNT(DISTINCT e.personne) FILTER (WHERE p.proposition) AS proposees,
               COUNT(DISTINCT e.personne) FILTER (WHERE p.lien) AS liens,
               COUNT(DISTINCT e.personne) FILTER (WHERE p.paiement_confirme) AS payees
        FROM ev_r e JOIN par_personne p USING (personne)
        WHERE e.etape = 'besoin'
        GROUP BY e.valeur
      ) b
    ),
    'freins', (
      SELECT COALESCE(json_agg(f ORDER BY f.personnes DESC), '[]'::json) FROM (
        SELECT valeur AS frein, COUNT(DISTINCT personne) AS personnes
        FROM ev_r WHERE etape = 'frein' GROUP BY valeur
      ) f
    ),
    'sources', (
      SELECT COALESCE(json_agg(DISTINCT source), '[]'::json) FROM personnes
    )
  );
$$;

GRANT EXECUTE ON FUNCTION public.stats_tunnel(TIMESTAMPTZ, TIMESTAMPTZ, TEXT, BOOLEAN, BOOLEAN) TO authenticated;

-- Recharge le schéma de l'API (nouvelle table et nouvelles fonctions visibles tout de suite).
NOTIFY pgrst, 'reload schema';
