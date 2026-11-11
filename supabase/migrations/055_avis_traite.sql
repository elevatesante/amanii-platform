-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 055 : suivi qualité des avis patientes
-- ═══════════════════════════════════════════════════════
-- Permet de marquer un avis (réponse de satisfaction post-consultation) comme "traité"
-- (ex. patiente ou SF recontactée suite à un retour) — page AvisPatientesPage.tsx
-- (Sophietall, 2026-09-01). Pas de policy UPDATE directe sur rapports_conseil pour la
-- coordinatrice (migration 031 : réservé à l'admin) — on passe par une RPC SECURITY
-- DEFINER dédiée, qui ne touche que cette colonne, plutôt que d'élargir le droit UPDATE
-- complet de la table à la coordinatrice.

ALTER TABLE public.rapports_conseil
  ADD COLUMN avis_traite_at TIMESTAMPTZ; -- horodatage du marquage "traité", NULL = à traiter

CREATE OR REPLACE FUNCTION public.marquer_avis_traite(p_rapport_id UUID, p_traite BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, extensions, public
AS $$
BEGIN
  -- COALESCE, pas juste user_role() NOT IN (...) : pour un appelant non connecté (anon),
  -- user_role() renvoie NULL et "NULL NOT IN (...)" s'évalue à NULL — donc à faux dans un
  -- IF PL/pgSQL — ce qui aurait laissé passer l'appel sans authentification (trouvé en
  -- testant l'appel RPC avec la seule clé anon publique, 2026-09-01, avant tout déploiement
  -- en prod).
  IF COALESCE(public.user_role(), '') NOT IN ('coordinatrice', 'admin') THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  UPDATE public.rapports_conseil
  SET avis_traite_at = CASE WHEN p_traite THEN now() ELSE NULL END
  WHERE id = p_rapport_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.marquer_avis_traite(UUID, BOOLEAN) TO authenticated;
