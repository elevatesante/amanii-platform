-- Migration 043 : suite de la revue du 2026-08-16 sur la prise en main des conversations
-- WhatsApp — colonne pour éviter de notifier plusieurs fois la même conversation "à
-- prendre en charge" (même pattern que demandes.notifie_*_at, migration 039).

ALTER TABLE public.whatsapp_conversations
  ADD COLUMN notifie_a_prendre_en_charge_at TIMESTAMPTZ;
