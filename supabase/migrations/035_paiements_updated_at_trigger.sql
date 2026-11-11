-- Migration 035 : paiements n'avait pas de déclencheur updated_at, contrairement aux
-- autres tables — une mise à jour (régularisation, correction) ne changeait donc jamais
-- cette colonne, rendant tout diagnostic par date impossible.
CREATE OR REPLACE FUNCTION public.set_paiements_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_paiements_updated_at ON public.paiements;
CREATE TRIGGER trg_paiements_updated_at
BEFORE UPDATE ON public.paiements
FOR EACH ROW EXECUTE FUNCTION public.set_paiements_updated_at();
