-- Migration 066 : agrégats de l'onglet Dashboard de la veille Facebook (Sophietall,
-- 2026-09-24). Calculés côté base plutôt que dans l'app : quelques centaines de posts par
-- jour dépasseraient vite la limite de lignes renvoyées par l'API.
--
-- SECURITY INVOKER (défaut) : les policies RLS de la migration 064 s'appliquent, seuls
-- l'admin et la coordinatrice voient des chiffres. Abidjan = UTC+0, donc les jours de la
-- base sont les jours locaux.

CREATE OR REPLACE FUNCTION public.veille_facebook_stats(p_debut TIMESTAMPTZ)
RETURNS JSON
LANGUAGE sql
STABLE
AS $$
  SELECT json_build_object(
    'parJour', (
      SELECT COALESCE(json_agg(j ORDER BY j.jour), '[]'::json)
      FROM (
        SELECT
          d::date AS jour,
          COALESCE((SELECT SUM(c.cout_apify_usd) FROM public.veille_facebook_collectes c
                    WHERE c.lancee_at::date = d::date), 0) AS apify,
          COALESCE((SELECT SUM(p.cout_ia_usd) FROM public.veille_facebook_posts p
                    WHERE p.analyse_at::date = d::date), 0) AS ia
        FROM generate_series(p_debut::date, current_date, INTERVAL '1 day') AS d
      ) j
    ),
    'entonnoir', (
      SELECT json_build_object(
        'releves',   COUNT(*),
        'utiles',    COUNT(*) FILTER (WHERE statut IN ('a_commenter', 'commente', 'ignore')),
        'commentes', COUNT(*) FILTER (WHERE statut = 'commente')
      )
      FROM public.veille_facebook_posts
      WHERE created_at >= p_debut
    ),
    'parGroupe', (
      SELECT COALESCE(json_agg(g ORDER BY g.releves DESC), '[]'::json)
      FROM (
        SELECT
          COALESCE(gr.nom, 'Groupe inconnu') AS nom,
          COUNT(*) AS releves,
          COUNT(*) FILTER (WHERE p.statut IN ('a_commenter', 'commente', 'ignore')) AS utiles,
          COUNT(*) FILTER (WHERE p.statut = 'commente') AS commentes
        FROM public.veille_facebook_posts p
        LEFT JOIN public.veille_facebook_groupes gr ON gr.id = p.groupe_id
        WHERE p.created_at >= p_debut
        GROUP BY 1
      ) g
    ),
    -- Budget IA : mois civil en cours.
    'iaMois', (
      SELECT COALESCE(SUM(cout_ia_usd), 0) FROM public.veille_facebook_posts
      WHERE analyse_at >= date_trunc('month', now())
    ),
    -- Rythme des dernières 24 h, pour projeter la date d'épuisement des budgets.
    'ia24h', (
      SELECT COALESCE(SUM(cout_ia_usd), 0) FROM public.veille_facebook_posts
      WHERE analyse_at >= now() - INTERVAL '24 hours'
    ),
    'apify24h', (
      SELECT COALESCE(SUM(cout_apify_usd), 0) FROM public.veille_facebook_collectes
      WHERE lancee_at >= now() - INTERVAL '24 hours'
    )
  );
$$;

GRANT EXECUTE ON FUNCTION public.veille_facebook_stats(TIMESTAMPTZ) TO authenticated;
