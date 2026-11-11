-- 094 — Heure de chaque message des conversations WhatsApp (Sophietall, 2026-11-05 :
-- « indique stp les heures à côté des messages envoyés, c'est difficile à suivre »).
--
-- Les messages sont écrits par une dizaine d'endroits (bot, relances, suivis, paiements,
-- réponses manuelles…) : plutôt que de les modifier un par un, un trigger ajoute le champ
-- "at" à chaque nouveau message du tableau JSON `messages`.
--   * un message déjà daté garde son heure ;
--   * un message réécrit à la même place reprend l'heure de l'ancien ;
--   * un message ajouté au bout reçoit l'heure actuelle.
-- Les anciens messages restent sans heure (on ne la connaît pas).
--
-- ⚠️ À appliquer SEULEMENT après le déploiement du code qui retire "at" avant l'envoi à
-- l'API Anthropic (api/whatsapp/webhook.ts, runClaudeTurn) : sinon l'API refuse l'historique.

CREATE OR REPLACE FUNCTION public.horodater_messages_whatsapp()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  anciens JSONB := CASE WHEN TG_OP = 'UPDATE' THEN COALESCE(OLD.messages, '[]'::jsonb) ELSE '[]'::jsonb END;
  nb_anciens INT;
  resultat JSONB := '[]'::jsonb;
  msg JSONB;
  ancien JSONB;
  i INT := 0;
BEGIN
  IF NEW.messages IS NULL OR jsonb_typeof(NEW.messages) <> 'array' THEN
    RETURN NEW;
  END IF;
  IF jsonb_typeof(anciens) <> 'array' THEN
    anciens := '[]'::jsonb;
  END IF;
  nb_anciens := jsonb_array_length(anciens);

  FOR msg IN SELECT value FROM jsonb_array_elements(NEW.messages)
  LOOP
    IF jsonb_typeof(msg) = 'object' AND NOT (msg ? 'at') THEN
      ancien := CASE WHEN i < nb_anciens THEN anciens -> i ELSE NULL END;
      IF ancien IS NOT NULL AND jsonb_typeof(ancien) = 'object' AND ancien ? 'at' THEN
        msg := msg || jsonb_build_object('at', ancien -> 'at');
      ELSIF i >= nb_anciens THEN
        msg := msg || jsonb_build_object('at', to_jsonb(now()));
      END IF;
    END IF;
    resultat := resultat || jsonb_build_array(msg);
    i := i + 1;
  END LOOP;

  NEW.messages := resultat;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS whatsapp_conversations_heure_messages ON public.whatsapp_conversations;
CREATE TRIGGER whatsapp_conversations_heure_messages
  BEFORE INSERT OR UPDATE OF messages ON public.whatsapp_conversations
  FOR EACH ROW EXECUTE FUNCTION public.horodater_messages_whatsapp();
