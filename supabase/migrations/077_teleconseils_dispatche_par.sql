-- Migration 077 : qui a attribué chaque demande à une sage-femme + rappel avant expiration (2026-10-13)
--
-- teleconseils.dispatche_par = compte (coordinatrice ou admin) qui a fait l'attribution.
-- Rempli automatiquement par DEFAULT auth.uid() : les attributions faites dans l'appli
-- (useDispatcherSf, useAttribuerSuivi) portent le compte connecté ; celles faites par le
-- serveur (chatbot, diffusion automatique, cron) passent par la service_role, donc NULL
-- = « Automatique ». Les lignes déjà existantes restent NULL (information jamais enregistrée).

ALTER TABLE public.teleconseils
  ADD COLUMN IF NOT EXISTS dispatche_par UUID
    REFERENCES public.users(id) ON DELETE SET NULL
    DEFAULT auth.uid();

-- Rappel push à la SF quelques minutes avant l'expiration du délai d'acceptation
-- (cron check-delais, toutes les 5 min) : horodatage pour ne l'envoyer qu'une fois.
ALTER TABLE public.teleconseils
  ADD COLUMN IF NOT EXISTS rappel_expiration_at TIMESTAMPTZ;

SELECT count(*) AS teleconseils_existants, count(dispatche_par) AS deja_renseignes
  FROM public.teleconseils;
