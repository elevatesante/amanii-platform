-- Bot d'accueil WhatsApp Amanii — état de conversation par numéro de téléphone.
-- Accédée uniquement via service_role depuis les fonctions serverless (api/whatsapp/*),
-- jamais depuis le client — pas de RLS nécessaire.

CREATE TABLE public.whatsapp_conversations (
  tel           TEXT PRIMARY KEY,                    -- @sensitive
  messages      JSONB NOT NULL DEFAULT '[]'::jsonb,  -- historique Messages API Claude (role/content)
  demande_id    UUID REFERENCES public.demandes(id), -- posée dès qu'une demande a été créée dans cette conversation
  last_wamid    TEXT,                                 -- id du dernier message WhatsApp traité (idempotence)
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_whatsapp_conversations_updated_at ON public.whatsapp_conversations(updated_at DESC);
