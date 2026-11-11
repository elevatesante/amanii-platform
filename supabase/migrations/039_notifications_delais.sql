-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 039 : Suivi des notifications de délai dépassé
-- ═══════════════════════════════════════════════════════
--
-- Une vérification côté serveur (Vercel Cron, api/cron/check-delais.ts) tourne toutes
-- les 5 minutes pour notifier la coordinatrice/l'admin quand un délai est dépassé, même
-- si personne n'a l'app ouverte. Ces colonnes empêchent de renotifier en boucle pour la
-- même demande — une seule notification par seuil et par demande.
ALTER TABLE public.demandes
  ADD COLUMN notifie_non_assignee_at   TIMESTAMPTZ,  -- "À assigner" depuis 15+ min
  ADD COLUMN notifie_sf_non_reponse_at TIMESTAMPTZ,  -- SF n'a pas répondu depuis 15+ min
  ADD COLUMN notifie_en_cours_at       TIMESTAMPTZ;  -- Consultation en cours depuis 30+ min
