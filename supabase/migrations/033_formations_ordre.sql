-- Migration 033 : ordre d'affichage manuel des formations (au lieu de created_at).
-- Permet à l'admin/coordinatrice de réordonner le catalogue (boutons ↑/↓), avec un ordre
-- qui s'applique aussi côté SF.

ALTER TABLE public.formations ADD COLUMN IF NOT EXISTS ordre INTEGER;

-- Backfill : ordre croissant selon created_at actuel, pour les lignes déjà en place.
WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY created_at ASC) AS rn
  FROM public.formations
  WHERE ordre IS NULL
)
UPDATE public.formations f
SET ordre = ranked.rn
FROM ranked
WHERE f.id = ranked.id;

-- Nouvelles formations : ordre auto en fin de liste si non précisé à l'insertion.
CREATE OR REPLACE FUNCTION public.set_formation_ordre()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.ordre IS NULL THEN
    SELECT COALESCE(MAX(ordre), 0) + 1 INTO NEW.ordre FROM public.formations;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_formations_set_ordre ON public.formations;
CREATE TRIGGER trg_formations_set_ordre
BEFORE INSERT ON public.formations
FOR EACH ROW EXECUTE FUNCTION public.set_formation_ordre();
