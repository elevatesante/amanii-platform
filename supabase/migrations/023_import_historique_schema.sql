-- Migration 023 : support de l'import des consultations historiques (avant l'app),
-- collectées via un Google Form avant le lancement d'Amanii.

-- Marqueur pour distinguer les consultations importées des consultations en direct
-- (filtrage dans Statistiques / Consultations, sans les mélanger silencieusement).
ALTER TABLE public.demandes ADD COLUMN est_historique BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX idx_demandes_est_historique ON public.demandes(est_historique);

-- Le formulaire historique ne demandait pas le canal de contact (WhatsApp/Messenger/Appel) :
-- valeur dédiée plutôt qu'une fausse valeur par défaut parmi les 3 canaux réels.
ALTER TYPE canal_contact ADD VALUE IF NOT EXISTS 'inconnu';
