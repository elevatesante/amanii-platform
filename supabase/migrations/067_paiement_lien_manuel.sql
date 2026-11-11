-- Migration 067 : paiement patiente par lien Wave fixe, vérifié à la main (Sophietall,
-- 2026-09-24). Le passage au payant a lieu le 1er octobre 2026 alors que l'API Wave n'est
-- toujours pas ouverte : le bot envoie un lien Wave fixe par montant, la patiente signale
-- qu'elle a payé, et la coordinatrice (ou l'admin) vérifie dans Wave Business avant de
-- lancer la demande. Même table que le paiement automatique (migration 036) : le jour où
-- l'API arrive, on bascule sans rien migrer.
--
-- À appliquer SANS -1 (hors transaction) : une valeur ajoutée à un enum ne peut pas être
-- utilisée dans la transaction qui l'ajoute.

ALTER TYPE statut_paiement_patiente ADD VALUE IF NOT EXISTS 'a_verifier';

ALTER TABLE public.paiements_patientes
  ADD COLUMN tel_paiement     TEXT,         -- numéro Wave déclaré s'il diffère du WhatsApp (@sensitive)
  ADD COLUMN declare_paye_at  TIMESTAMPTZ,  -- moment où la patiente a dit avoir payé
  ADD COLUMN verifie_par      UUID REFERENCES public.users(id),
  ADD COLUMN patiente_notifiee_at TIMESTAMPTZ;  -- message WhatsApp de confirmation / refus envoyé

-- Tarifs du 1er octobre 2026 et liens Wave fixes (un par montant).
INSERT INTO public.config (cle, valeur) VALUES
  ('tarif_patiente_conseil', '1000'),
  ('tarif_patiente_ecoute', '2000'),
  ('wave_lien_conseil', 'https://pay.wave.com/m/M_ci_CBCX7YCUlWTv/c/ci/?amount=1000'),
  ('wave_lien_ecoute', 'https://pay.wave.com/m/M_ci_CBCX7YCUlWTv/c/ci/?amount=2000')
ON CONFLICT (cle) DO UPDATE SET valeur = EXCLUDED.valeur, updated_at = now();

-- Validation par la coordinatrice/l'admin : crée la demande à partir du paiement (même
-- contenu que la confirmation automatique de api/wave/webhook.ts) et le marque payé.
-- SECURITY DEFINER pour écrire dans demandes/whatsapp_conversations sans élargir leurs
-- policies ; le message WhatsApp à la patiente part ensuite côté serveur
-- (api/demandes/notify-new.ts), faute d'accès Twilio depuis la base.
CREATE OR REPLACE FUNCTION public.valider_paiement_manuel(p_paiement_id UUID, p_recu BOOLEAN)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_paiement public.paiements_patientes%ROWTYPE;
  v_demande_id UUID;
BEGIN
  -- COALESCE : pour un appelant anonyme user_role() est NULL, et NULL NOT IN (...) est
  -- NULL donc laisserait passer.
  IF COALESCE(public.user_role(), '') NOT IN ('coordinatrice', 'admin') THEN
    RAISE EXCEPTION 'Accès refusé';
  END IF;

  SELECT * INTO v_paiement FROM public.paiements_patientes WHERE id = p_paiement_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Paiement introuvable';
  END IF;
  IF v_paiement.statut NOT IN ('en_attente', 'a_verifier') THEN
    RAISE EXCEPTION 'Ce paiement a déjà été traité';
  END IF;

  IF NOT p_recu THEN
    -- La patiente peut redéclarer son paiement (autre numéro, paiement fait entre-temps) :
    -- le bot repasse alors le paiement en 'a_verifier' (api/whatsapp/webhook.ts).
    UPDATE public.paiements_patientes
      SET statut = 'echoue', verifie_par = auth.uid(), updated_at = now()
      WHERE id = p_paiement_id;
    RETURN NULL;
  END IF;

  INSERT INTO public.demandes (
    tel, type, canal, heure_arrivee_patiente, message_patiente, service_type,
    paiement_patiente_id, created_by
  ) VALUES (
    v_paiement.tel, 'nouvelle_demande', 'whatsapp', now(), v_paiement.motif, v_paiement.service,
    v_paiement.id, auth.uid()
  )
  RETURNING id INTO v_demande_id;

  UPDATE public.paiements_patientes
    SET statut = 'paye', confirmed_at = now(), demande_id = v_demande_id,
        verifie_par = auth.uid(), updated_at = now()
    WHERE id = p_paiement_id;

  UPDATE public.whatsapp_conversations SET demande_id = v_demande_id WHERE tel = v_paiement.tel;

  RETURN v_demande_id;
END;
$$;

REVOKE ALL ON FUNCTION public.valider_paiement_manuel(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valider_paiement_manuel(UUID, BOOLEAN) TO authenticated;
