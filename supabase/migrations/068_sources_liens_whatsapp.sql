-- Migration 068 : liens WhatsApp par source (Sophietall, 2026-09-24).
--
-- Chaque canal (groupes Facebook, TikTok, Carte Jeune, U-Report, chaque sage-femme…) a
-- son propre lien, décliné en deux campagnes : « parler à une sage-femme » et « calculer
-- mon cycle ». Le lien passe par app.amanii.chat/w/<code>[/cycle], qui redirige vers
-- WhatsApp avec un message pré-rempli terminé par « (réf. <code>) » ; le bot lit cette
-- référence au premier message et l'enregistre sur la conversation
-- (api/whatsapp/webhook.ts). Le numéro cible est dans config : quand le +225 sera de
-- nouveau branché sur le bot, tous les liens et QR codes déjà imprimés suivent.

CREATE TABLE public.sources_liens (
  code       TEXT        PRIMARY KEY CHECK (code ~ '^[a-z0-9-]{2,30}$'),
  nom        TEXT        NOT NULL,
  actif      BOOLEAN     NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.sources_liens ENABLE ROW LEVEL SECURITY;

CREATE POLICY sources_liens_equipe ON public.sources_liens
  FOR ALL
  TO authenticated
  USING (COALESCE(user_role(), '') IN ('admin', 'coordinatrice'))
  WITH CHECK (COALESCE(user_role(), '') IN ('admin', 'coordinatrice'));

INSERT INTO public.sources_liens (code, nom) VALUES
  ('facebook', 'Groupes Facebook'),
  ('tiktok', 'TikTok'),
  ('carte-jeune', 'Carte Jeune'),
  ('ureport', 'U-Report');

ALTER TABLE public.whatsapp_conversations
  ADD COLUMN source   TEXT,
  ADD COLUMN campagne TEXT CHECK (campagne IN ('sage_femme', 'cycle'));

-- Numéro vers lequel pointent tous les liens (sans "+"). Liens non publiés tant que le
-- +225 n'est pas branché sur le bot (décision du 2026-09-24).
INSERT INTO public.config (cle, valeur) VALUES ('whatsapp_numero_liens', '2250585233233')
ON CONFLICT (cle) DO NOTHING;

-- Lu par la page publique /w/<code> (visiteur non connecté) : ne renvoie que ce qu'il faut
-- pour construire le lien wa.me, rien d'autre de la config ni de la table.
CREATE OR REPLACE FUNCTION public.lien_whatsapp(p_code TEXT)
RETURNS JSON
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  -- Code inconnu ou désactivé : on renvoie quand même le numéro (lien sans référence)
  -- plutôt qu'une page d'erreur à une patiente qui a scanné une vieille affiche.
  SELECT json_build_object(
    'numero', (SELECT valeur FROM public.config WHERE cle = 'whatsapp_numero_liens'),
    'code', (SELECT s.code FROM public.sources_liens s WHERE s.code = lower(p_code) AND s.actif)
  );
$$;

GRANT EXECUTE ON FUNCTION public.lien_whatsapp(TEXT) TO anon, authenticated;

-- Tableau par source : conversations → demandes → paiements. SECURITY INVOKER : les
-- policies RLS existantes limitent déjà ces tables à l'admin et à la coordinatrice.
CREATE OR REPLACE FUNCTION public.stats_sources(p_debut TIMESTAMPTZ)
RETURNS JSON
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(json_agg(t ORDER BY t.conversations DESC), '[]'::json)
  FROM (
    SELECT
      COALESCE(c.source, 'inconnue') AS source,
      COALESCE(c.campagne, 'inconnue') AS campagne,
      COUNT(*) AS conversations,
      COALESCE(SUM(d.n), 0) AS demandes,
      COALESCE(SUM(p.n), 0) AS payees,
      COALESCE(SUM(p.montant), 0) AS chiffre_affaires
    FROM public.whatsapp_conversations c
    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS n FROM public.demandes d
      WHERE d.tel = c.tel AND d.created_at >= p_debut
    ) d ON true
    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS n, SUM(montant) AS montant FROM public.paiements_patientes p
      WHERE p.tel = c.tel AND p.statut = 'paye' AND p.created_at >= p_debut
    ) p ON true
    WHERE c.updated_at >= p_debut
    GROUP BY 1, 2
  ) t;
$$;

GRANT EXECUTE ON FUNCTION public.stats_sources(TIMESTAMPTZ) TO authenticated;
