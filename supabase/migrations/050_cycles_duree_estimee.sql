-- Migration 050 : durée de cycle auto-déclarée par la patiente (question d'accueil du
-- suivi du cycle, voir amanii-contenu-medical-v1.md section F0bis) — sert de valeur de
-- départ pour l'estimation tant qu'il n'y a pas encore 2 cycles réellement enregistrés
-- (voir api/_lib/cycles.ts::obtenirEstimationCycle), plutôt que de toujours retomber sur
-- 28 jours par défaut en ignorant ce qu'elle sait déjà de son propre cycle.

ALTER TABLE public.cycles_journal
  ADD COLUMN duree_cycle_estimee_jours INT
    CHECK (duree_cycle_estimee_jours IS NULL OR duree_cycle_estimee_jours BETWEEN 10 AND 60);
