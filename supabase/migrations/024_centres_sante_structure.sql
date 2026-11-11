-- Migration 025 : enrichit l'annuaire des centres de santé pour l'import de listes
-- externes (DHIS2, SONU...) — colonnes informatives optionnelles (Région, District),
-- pays de rattachement (pour signaler les structures hors Côte d'Ivoire), et détection
-- des structures SSU SAJ (prioritaires dans la liste proposée à la sage-femme).
--
-- "Commune" (ex: Abobo, Yopougon pour Abidjan) réutilise la colonne existante
-- `localite`, qui a déjà exactement ce rôle dans le code (pas de nouvelle colonne).

ALTER TABLE public.centres_sante ADD COLUMN region TEXT;
ALTER TABLE public.centres_sante ADD COLUMN district TEXT;
ALTER TABLE public.centres_sante ADD COLUMN pays TEXT NOT NULL DEFAULT 'Côte d''Ivoire';
