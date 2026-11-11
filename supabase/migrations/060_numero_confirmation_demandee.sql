-- Migration 060 : parcours "numéro suspect" du bot WhatsApp (Sophietall, 2026-09-17,
-- avant le lancement du chatbot).
--
-- Quand le numéro WhatsApp capté automatiquement (Twilio "From") est détecté comme
-- suspect (numeroTelSuspect, déjà utilisé côté coordination pour le badge ⚠️ — souvent un
-- numéro tronqué par une réforme de numérotation jamais reflétée côté WhatsApp), le bot ne
-- crée plus la demande immédiatement : il redemande d'abord confirmation à la patiente.
-- Cette colonne évite de reposer la question en boucle si elle redonne un numéro encore
-- suspect une 2e fois — dans ce cas la demande est créée quand même (garde le badge ⚠️
-- actif pour la coordinatrice), plutôt que de bloquer indéfiniment, y compris pour ne
-- jamais retarder une urgence réelle (signaler_urgence n'est de toute façon pas concerné
-- par ce parcours).

ALTER TABLE public.whatsapp_conversations
  ADD COLUMN numero_confirmation_demandee BOOLEAN NOT NULL DEFAULT false;
