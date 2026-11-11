-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 079 : photos, audios et vidéos envoyés par les patientes (Sophietall, 2026-10-18)
-- ═══════════════════════════════════════════════════════
-- Jusqu'ici le bot ne lisait que le texte : une photo ou un vocal seul recevait « je ne peux
-- lire que du texte », une photo avec légende était perdue sans rien dire. Volume faible
-- (≈ 20 / mois) : pas d'analyse automatique — le fichier est gardé ici, la coordinatrice
-- est alertée et le traite à la main, et il est joint à la demande pour la sage-femme.
--
-- Accès (proposé le 2026-10-18) : admin, coordinatrices, et la sage-femme à qui la demande
-- est proposée ou confiée. Pas les autres sages-femmes. Conservation 30 jours max (validé
-- le 2026-10-19) : purge par le cron (purgerMediasAnciens), copie Twilio supprimée dès réception.

-- À lancer avec -U supabase_admin : le bucket et la policy sur storage.objects exigent le
-- propriétaire du schéma storage ; tout le reste est créé en tant que postgres, comme
-- d'habitude (mêmes droits par défaut que les autres tables).
SET ROLE postgres;

CREATE TABLE public.medias_patientes (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tel           TEXT        NOT NULL,  -- numéro WhatsApp de la patiente (@sensitive)
  demande_id    UUID        REFERENCES public.demandes(id) ON DELETE SET NULL,
  type          TEXT        NOT NULL CHECK (type IN ('image', 'audio', 'video', 'autre')),
  content_type  TEXT        NOT NULL,
  storage_path  TEXT        NOT NULL UNIQUE,  -- objet du bucket privé medias-patientes
  legende       TEXT,                         -- texte envoyé avec le fichier, s'il y en a un
  message_sid   TEXT        NOT NULL,         -- MessageSid Twilio (dédoublonnage des relivraisons)
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (message_sid, storage_path)
);
CREATE INDEX idx_medias_patientes_demande ON public.medias_patientes(demande_id);
CREATE INDEX idx_medias_patientes_tel ON public.medias_patientes(tel, created_at DESC);

ALTER TABLE public.medias_patientes ENABLE ROW LEVEL SECURITY;

-- Écriture : uniquement le bot (service_role). Lecture : admin, coordinatrices, et la SF
-- à qui la demande est proposée ou confiée.
CREATE POLICY "medias_patientes_cc_admin_read" ON public.medias_patientes FOR SELECT TO authenticated
  USING (COALESCE(public.user_role(), '') IN ('coordinatrice', 'admin'));

CREATE POLICY "medias_patientes_sf_read" ON public.medias_patientes FOR SELECT TO authenticated
  USING (
    demande_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.teleconseils t
      WHERE t.demande_id = medias_patientes.demande_id
        AND t.sf_id = auth.uid()
        AND t.statut IN ('en_attente_sf', 'accepte', 'realise', 'non_realise')
    )
  );

-- Rattachement automatique : un fichier reçu avant la création de la demande (cas le plus
-- courant — c'est la coordinatrice qui crée la demande après avoir écouté le vocal) est
-- joint à la première demande créée ensuite pour le même numéro, dans les 7 jours.
-- Comparaison sur les 8 derniers chiffres : la coordinatrice saisit parfois le numéro
-- sans indicatif.
CREATE OR REPLACE FUNCTION public.rattacher_medias_a_demande()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  UPDATE public.medias_patientes
  SET demande_id = NEW.id
  WHERE demande_id IS NULL
    AND created_at > now() - INTERVAL '7 days'
    AND right(regexp_replace(tel, '\D', '', 'g'), 8) = right(regexp_replace(NEW.tel, '\D', '', 'g'), 8);
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_demandes_rattacher_medias
  AFTER INSERT ON public.demandes
  FOR EACH ROW EXECUTE FUNCTION public.rattacher_medias_a_demande();

RESET ROLE;

-- Bucket privé : les fichiers ne sont jamais publics, l'écran passe par des liens signés.
INSERT INTO storage.buckets (id, name, public)
VALUES ('medias-patientes', 'medias-patientes', false)
ON CONFLICT (id) DO NOTHING;

-- Un fichier est lisible si sa ligne medias_patientes l'est : la sous-requête passe par
-- la RLS ci-dessus, donc mêmes droits exactement (admin, coordinatrices, SF concernée).
CREATE POLICY "medias_patientes_objets_read" ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'medias-patientes'
    AND EXISTS (SELECT 1 FROM public.medias_patientes m WHERE m.storage_path = storage.objects.name)
  );
