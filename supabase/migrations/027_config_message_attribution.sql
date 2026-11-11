-- Migration 027 : modèle de message d'attribution éditable
-- Même principe que modele_message_satisfaction (003/011) : la coordinatrice
-- (et l'admin, déjà couvert par config_admin_write) peuvent modifier le texte
-- d'introduction envoyé à la sage-femme lors d'une attribution/réassignation.
-- Placeholder {prenom} remplacé côté frontend par le prénom de la SF choisie.

INSERT INTO public.config (cle, valeur) VALUES
  ('modele_message_attribution', 'Bonjour {prenom}, es-tu disponible pour ce téléconseil ?')
ON CONFLICT (cle) DO NOTHING;

CREATE POLICY "config_cc_write_attribution" ON public.config FOR UPDATE TO authenticated
  USING (public.user_role() = 'coordinatrice' AND cle = 'modele_message_attribution')
  WITH CHECK (public.user_role() = 'coordinatrice' AND cle = 'modele_message_attribution');
