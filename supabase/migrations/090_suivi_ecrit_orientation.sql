-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 090 : suivi par écrit + retour après orientation (Sophietall, 2026-11-02)
-- ═══════════════════════════════════════════════════════
-- Après la consultation, seul « Comment ça s'est passé ? » part tout de suite. Les centres
-- d'orientation partent quand la patiente a répondu (orientation_envoyee_at).
-- Juste après, si la sage-femme a demandé un suivi, le bot demande l'accord de la patiente
-- (accord_*) : OUI / NON, enregistré ; NON = suivi annulé, plus de message.
-- Le jour du suivi, le bot demande par écrit « Comment tu vas ? » ; à sa réponse, il lui
-- propose d'être remise en relation avec la sage-femme (séance payante). Sa réponse écrite
-- compte comme suivi fait.
-- 7 jours après une orientation, le bot demande si elle est allée au centre.

ALTER TABLE public.rapports_conseil
  ADD COLUMN IF NOT EXISTS orientation_envoyee_at  TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS orientation_relance_at  TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS orientation_reponse     TEXT,
  ADD COLUMN IF NOT EXISTS orientation_rendue      BOOLEAN,
  ADD COLUMN IF NOT EXISTS orientation_reponse_at  TIMESTAMPTZ;

ALTER TABLE public.suivis
  ADD COLUMN IF NOT EXISTS accord_demande_at      TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS accord_patiente        BOOLEAN,
  ADD COLUMN IF NOT EXISTS accord_reponse         TEXT,
  ADD COLUMN IF NOT EXISTS accord_reponse_at      TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS nouvelles_demandees_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reponse_patiente       TEXT,
  ADD COLUMN IF NOT EXISTS reponse_patiente_at    TIMESTAMPTZ;

-- Les consultations déjà passées ne recevront pas les centres une deuxième fois.
UPDATE public.rapports_conseil
SET orientation_envoyee_at = notifie_post_consultation_at
WHERE notifie_post_consultation_at IS NOT NULL AND orientation_envoyee_at IS NULL;
