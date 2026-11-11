-- Migration 071 : rappel « fin des règles » (Sophietall, 2026-09-24). Remplace le rappel
-- « phase folliculaire » (plus envoyé, gardé dans la contrainte pour l'historique) : le
-- lendemain du dernier jour de règles prévu (durée donnée par la patiente), on lui demande
-- si ses règles sont finies ; sa réponse est enregistrée par l'outil terminer_regles du bot
-- dans cycles_journal.duree_regles_jours.

ALTER TABLE public.cycles_rappels_envoyes
  DROP CONSTRAINT cycles_rappels_envoyes_type_rappel_check;

ALTER TABLE public.cycles_rappels_envoyes
  ADD CONSTRAINT cycles_rappels_envoyes_type_rappel_check
  CHECK (type_rappel IN (
    'fenetre_fertilite',
    'j_moins_3',
    'jour_j',
    'pendant_regles',
    'phase_folliculaire',
    'fin_regles'
  ));

DELETE FROM public.config WHERE cle IN (
  'whatsapp_modele_rappel_fertilite', 'whatsapp_modele_rappel_j_moins_3', 'whatsapp_modele_rappel_jour_j',
  'whatsapp_modele_rappel_pendant_regles', 'whatsapp_modele_rappel_phase_folliculaire'
);
