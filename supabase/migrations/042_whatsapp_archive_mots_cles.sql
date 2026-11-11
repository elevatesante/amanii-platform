-- Migration 042 : ajoute les mots-clés (thèmes abordés, extraits des messages patiente
-- avant suppression) à l'archive anonymisée — demandé par Sophietall le 2026-08-16 pour
-- un nuage de mots sur l'écran Conversations WhatsApp. L'extraction se fait côté
-- TypeScript (api/cron/check-delais.ts) plutôt qu'en SQL — la fonction
-- purge_whatsapp_conversations() (migration 041) est donc retirée, remplacée par du code
-- applicatif qui fait le même archivage + suppression mais calcule mots_cles au passage.

ALTER TABLE public.whatsapp_conversations_archive
  ADD COLUMN mots_cles TEXT[] NOT NULL DEFAULT '{}';

DROP FUNCTION IF EXISTS public.purge_whatsapp_conversations();
