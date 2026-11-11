-- « À traiter » dans l'ordre d'arrivée dans la liste (Sophietall, 2026-11-05).
-- Jusqu'ici, la liste était triée par updated_at, qui change à chaque nouveau message de la
-- patiente : une conversation qui attendait depuis le matin repassait en bas dès qu'elle
-- réécrivait. On enregistre maintenant l'heure d'entrée dans chaque situation :
--   * a_prendre_en_charge_at : quand la conversation passe au statut « à prendre en charge »
--     (sage-femme qui n'a pas appelé, vocal/photo, à vérifier) ;
--   * attente_depuis : premier message de la patiente resté sans réponse (« elle attend ta
--     réponse » sur une conversation prise en main). Les messages suivants ne le changent pas,
--     une réponse (bot, équipe ou message automatique) le remet à vide.
-- Le paiement à vérifier et la demande à attribuer utilisent déjà paiements_patientes.created_at
-- et demandes.created_at (côté appli).

ALTER TABLE public.whatsapp_conversations
  ADD COLUMN IF NOT EXISTS a_prendre_en_charge_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS attente_depuis TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.whatsapp_conversations_heures_a_traiter()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  role_avant TEXT;
  role_apres TEXT;
BEGIN
  -- Ne doit jamais bloquer l'écriture d'une conversation (le bot en dépend) : toute erreur
  -- ici est ignorée et la ligne est écrite telle quelle.
  BEGIN
    IF NEW.statut = 'a_prendre_en_charge'
       AND (TG_OP = 'INSERT' OR OLD.statut IS DISTINCT FROM 'a_prendre_en_charge') THEN
      NEW.a_prendre_en_charge_at := now();
    ELSIF NEW.statut IS DISTINCT FROM 'a_prendre_en_charge' THEN
      NEW.a_prendre_en_charge_at := NULL;
    END IF;

    role_apres := CASE WHEN jsonb_typeof(NEW.messages) = 'array' THEN NEW.messages -> -1 ->> 'role' END;
    role_avant := CASE WHEN TG_OP = 'UPDATE' AND jsonb_typeof(OLD.messages) = 'array' THEN OLD.messages -> -1 ->> 'role' END;

    IF role_apres = 'user' THEN
      IF role_avant IS DISTINCT FROM 'user' OR NEW.attente_depuis IS NULL THEN
        NEW.attente_depuis := COALESCE(CASE WHEN role_avant = 'user' THEN OLD.attente_depuis END, now());
      END IF;
    ELSE
      NEW.attente_depuis := NULL;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS whatsapp_conversations_heures_a_traiter ON public.whatsapp_conversations;
CREATE TRIGGER whatsapp_conversations_heures_a_traiter
  BEFORE INSERT OR UPDATE ON public.whatsapp_conversations
  FOR EACH ROW EXECUTE FUNCTION public.whatsapp_conversations_heures_a_traiter();

-- Conversations déjà dans la liste : meilleure estimation disponible.
UPDATE public.whatsapp_conversations
SET a_prendre_en_charge_at = COALESCE(notifie_a_prendre_en_charge_at, updated_at)
WHERE statut = 'a_prendre_en_charge' AND a_prendre_en_charge_at IS NULL;

UPDATE public.whatsapp_conversations
SET attente_depuis = updated_at
WHERE jsonb_typeof(messages) = 'array' AND messages -> -1 ->> 'role' = 'user' AND attente_depuis IS NULL;
