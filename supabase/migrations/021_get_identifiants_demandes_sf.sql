-- Migration 021 : la sage-femme n'a AUCUN accès SELECT à public.demandes (migration 002,
-- volontaire — la colonne tel y est @sensitive). Conséquence non voulue : l'embed PostgREST
-- `teleconseils.demandes(identifiant_unique)` utilisé côté SF (Téléconseils + Gains) est
-- systématiquement bloqué par RLS et retourne toujours null, jamais une erreur — donc invisible
-- en test. Le frontend retombait sur un identifiant de secours (#XXXXXXXX basé sur teleconseils.id)
-- qui ne correspond jamais à l'identifiant_unique affiché côté coordinatrice pour la même
-- consultation.
--
-- Fix : RPC SECURITY DEFINER dédiée, sur le même modèle que get_teleconseil_tel — n'expose
-- QUE identifiant_unique (jamais tel), et uniquement pour les teleconseils de la SF appelante.
-- Batch (tableau d'ids) pour éviter le N+1 sur les listes (Téléconseils, Gains).

CREATE OR REPLACE FUNCTION public.get_identifiants_demandes(p_teleconseil_ids UUID[])
RETURNS TABLE (teleconseil_id UUID, identifiant_unique TEXT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT t.id, d.identifiant_unique
  FROM public.teleconseils t
  JOIN public.demandes d ON d.id = t.demande_id
  WHERE t.id = ANY(p_teleconseil_ids)
    AND t.sf_id = auth.uid();
$$;

GRANT EXECUTE ON FUNCTION public.get_identifiants_demandes(UUID[]) TO authenticated;
