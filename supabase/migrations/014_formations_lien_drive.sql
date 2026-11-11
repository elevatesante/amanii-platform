-- Migration 014 : Ajout d'un lien Drive optionnel sur les formations
ALTER TABLE public.formations ADD COLUMN IF NOT EXISTS lien_drive TEXT;
