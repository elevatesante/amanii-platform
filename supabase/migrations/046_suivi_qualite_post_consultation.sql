-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 046 : suivi qualité post-consultation WhatsApp
-- ═══════════════════════════════════════════════════════
--
-- Trois besoins de Sophietall (2026-08-21) au-delà du message "Tout s'est bien passé ?"
-- déjà envoyé automatiquement (api/whatsapp/notify-post-consultation.ts) :
-- 1. Savoir si ce message a bien été envoyé, visible sur la carte de la consultation.
-- 2. Relancer la patiente si une consultation traîne trop longtemps sans issue, et
--    faire remonter à la coordinatrice si la patiente répond ne pas avoir eu la SF.
-- 3. Compiler les réponses de satisfaction pour analyse qualité.
--
-- Les points 2 et 3 partagent le même mécanisme : après l'envoi d'une question fermée
-- à la patiente, la PROCHAINE réponse doit être captée directement (pas routée au bot
-- conversationnel normal). `verification_en_attente` sur whatsapp_conversations sert de
-- marqueur, lu en tout début de api/whatsapp/webhook.ts::processIncoming.

ALTER TABLE public.rapports_conseil
  ADD COLUMN notifie_post_consultation_at TIMESTAMPTZ,  -- message "tout s'est bien passé ?" + suite envoyés avec succès
  ADD COLUMN satisfaction_reponse         TEXT,          -- réponse brute de la patiente, pour analyse qualité
  ADD COLUMN satisfaction_repondue_at     TIMESTAMPTZ;

ALTER TABLE public.whatsapp_conversations
  ADD COLUMN verification_en_attente TEXT
    CHECK (verification_en_attente IN ('satisfaction', 'sf_contactee')),
  ADD COLUMN verification_rapport_id UUID REFERENCES public.rapports_conseil(id);

-- Même pattern que migration 039 : une seule relance par demande pour ce nouveau seuil,
-- distinct de notifie_en_cours_at (qui notifie déjà CC/admin, jamais la patiente).
ALTER TABLE public.demandes
  ADD COLUMN notifie_verif_patiente_at TIMESTAMPTZ;
