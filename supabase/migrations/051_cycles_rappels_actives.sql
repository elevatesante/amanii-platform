-- Migration 051 : consentement de la patiente pour les rappels proactifs du suivi du
-- cycle (fenêtre de fertilité, J-3, jour J) — demandé une fois à l'accueil
-- (demarrer_suivi_cycle), stocké sur la ligne correspondante de cycles_journal.
-- Rappel : les rappels réels restent désactivés (CYCLE_RAPPELS_PROACTIFS_ACTIFS) tant que
-- leur contenu n'est pas validé par la sage-femme référente — cette colonne prépare le
-- terrain sans rien activer.

ALTER TABLE public.cycles_journal
  ADD COLUMN rappels_actives BOOLEAN;
