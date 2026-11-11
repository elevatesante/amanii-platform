-- Migration 081 : suivis à recontacter (Sophietall, 2026-10-19).
--
-- 1) La sage-femme qui reçoit un rappel de suivi ne savait pas que c'était un suivi : elle n'a
--    aucun accès à public.suivis (colonne tel @sensitive). RPC dédiée, même modèle que
--    get_identifiants_demandes (021) : uniquement ses propres téléconseils, jamais le tel.
--
-- 2) 3 rapports du 1er au 4 août (import du questionnaire du 15/08) cochés « nécessite un
--    suivi » n'ont jamais eu de ligne dans public.suivis : ils n'apparaissaient nulle part.
--    Les suivis d'avant août sont volontairement laissés de côté (décision de Sophietall).
--
-- 3) Le suivi revient d'abord à la sage-femme initiale, sur sa prochaine disponibilité ; une
--    autre sage-femme seulement si elle ne peut pas. rappel_prevu_le / sf_prevue_id = rappel
--    réservé par la coordinatrice ; ce jour-là il remonte dans « Aujourd'hui » pour être envoyé.

ALTER TABLE public.suivis
  ADD COLUMN IF NOT EXISTS rappel_prevu_le DATE,
  ADD COLUMN IF NOT EXISTS sf_prevue_id    UUID REFERENCES public.users(id);

CREATE OR REPLACE FUNCTION public.get_infos_suivis(p_teleconseil_ids UUID[])
RETURNS TABLE (
  teleconseil_id      UUID,
  date_suivi_suggeree DATE,
  sf_initiale_nom     TEXT,
  date_consultation   TIMESTAMPTZ,
  service_initial     TEXT,
  meme_sage           BOOLEAN  -- la SF qui rappelle est celle qui a demandé le suivi
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT t.id, s.date_suivi_suggeree, u.nom, r.heure_completion, r.service, s.sf_initiale_id = t.sf_id
  FROM public.teleconseils t
  JOIN public.suivis s           ON s.teleconseil_id = t.id
  JOIN public.rapports_conseil r ON r.id = s.rapport_conseil_id
  JOIN public.users u            ON u.id = s.sf_initiale_id
  WHERE t.id = ANY(p_teleconseil_ids)
    AND t.sf_id = auth.uid();
$$;

GRANT EXECUTE ON FUNCTION public.get_infos_suivis(UUID[]) TO authenticated;

INSERT INTO public.suivis (rapport_conseil_id, sf_initiale_id, tel, date_suivi_suggeree, statut)
SELECT r.id, r.sf_id, COALESCE(NULLIF(d.tel_rappel_confirme, ''), d.tel), r.date_suivi_suggeree, 'a_attribuer'
FROM public.rapports_conseil r
JOIN public.teleconseils t ON t.id = r.teleconseil_id
JOIN public.demandes d     ON d.id = t.demande_id
WHERE (r.suivi_recommande OR r.resultat ILIKE '%necessite_suivi%')
  AND r.heure_completion >= '2026-08-01'
  AND NOT EXISTS (SELECT 1 FROM public.suivis s WHERE s.rapport_conseil_id = r.id)
ON CONFLICT (rapport_conseil_id) DO NOTHING;
