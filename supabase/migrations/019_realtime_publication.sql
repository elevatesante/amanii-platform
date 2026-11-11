-- Migration 019 : Active Realtime (postgres_changes) pour les tables consultées en direct par le front
--
-- Bug : le refus d'un téléconseil par une SF ne remontait jamais côté coordinatrice
-- (consultation bloquée en « En consultation », chronomètre qui tourne indéfiniment).
-- Cause racine : la publication `supabase_realtime` ne contenait AUCUNE table en prod
-- (vérifié via psql : `SELECT * FROM pg_publication_tables WHERE pubname='supabase_realtime'` → 0 lignes).
-- Tous les abonnements `.channel(...).on('postgres_changes', ...)` du front (useGestionTimeouts,
-- useFileAttente, useTeleconseils, useSuivis, useTeleconseilRealtime) étaient donc silencieusement inertes.

ALTER PUBLICATION supabase_realtime ADD TABLE public.demandes;
ALTER PUBLICATION supabase_realtime ADD TABLE public.teleconseils;
ALTER PUBLICATION supabase_realtime ADD TABLE public.suivis;
