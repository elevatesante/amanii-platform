-- Migration 034 : ajoute les langues parlées au profil sage-femme (visible dans
-- l'annuaire coordinatrice/admin), à partir du fichier RH "Staff Sage femme".
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS langues TEXT;
