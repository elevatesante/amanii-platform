-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 047 : numéro de rappel confirmé par la patiente
-- ═══════════════════════════════════════════════════════
--
-- Bug critique trouvé le 2026-08-21 : le numéro WhatsApp technique (`demandes.tel`,
-- dérivé du champ `From` fourni par Twilio/Meta) peut être tronqué pour certains comptes
-- WhatsApp enregistrés avant la réforme de numérotation ivoirienne de 2021 (un chiffre
-- inséré par la réforme n'est pas forcément reporté par Meta) — une sage-femme composant
-- ce numéro peut tomber sur un mauvais correspondant, ou aucun.
--
-- Plutôt que de tenter de reconstituer le bon numéro à partir de suppositions sur
-- l'ancien système de numérotation (risqué), le bot demande désormais explicitement à la
-- patiente son numéro de rappel avant toute mise en relation — stocké séparément, jamais
-- utilisé pour la conversation WhatsApp elle-même (qui continue de reposer sur `tel`).

ALTER TABLE public.demandes
  ADD COLUMN tel_rappel_confirme TEXT;
