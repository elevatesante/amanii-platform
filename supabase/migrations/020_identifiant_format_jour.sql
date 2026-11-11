-- Migration 020 : nouveau format d'identifiant de consultation, plus simple à lire/communiquer
-- Avant : CONS-YYYY-NNNN (compteur global, jamais remis à zéro)
-- Après : CONSEIL-JJ/MM/AA-N (compteur remis à zéro chaque jour, N = ordre d'arrivée du jour)
-- Les identifiants déjà générés ne sont pas modifiés (uniquement les nouvelles demandes).

CREATE TABLE IF NOT EXISTS public.demandes_compteur_jour (
  jour      DATE PRIMARY KEY,
  compteur  INT  NOT NULL DEFAULT 0
);

CREATE OR REPLACE FUNCTION public.generate_identifiant_unique()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_jour      DATE := (now() AT TIME ZONE 'Africa/Abidjan')::DATE;
  v_compteur  INT;
BEGIN
  INSERT INTO public.demandes_compteur_jour (jour, compteur)
  VALUES (v_jour, 1)
  ON CONFLICT (jour) DO UPDATE
    SET compteur = public.demandes_compteur_jour.compteur + 1
  RETURNING compteur INTO v_compteur;

  NEW.identifiant_unique := 'CONSEIL-' || to_char(v_jour, 'DD/MM/YY') || '-' || v_compteur;
  RETURN NEW;
END;
$$;
