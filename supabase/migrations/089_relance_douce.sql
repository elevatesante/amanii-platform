-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 089 : relance douce des conversations (Sophietall, 2026-11-02)
-- ═══════════════════════════════════════════════════════
-- Le bot envoie un seul message « Alors, tu vas mieux ? » quelques heures après qu'une
-- patiente a parlé d'un souci puis n'a plus répondu (api/_lib/relanceDouce.ts, cron
-- check-delais). Cette colonne note la dernière relance : une seule par silence, une nouvelle
-- n'est possible qu'après un nouveau message de la patiente (updated_at plus récent).

ALTER TABLE public.whatsapp_conversations
  ADD COLUMN IF NOT EXISTS relance_douce_at TIMESTAMPTZ;
