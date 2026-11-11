-- Migration 052 : passage du compagnon de cycle à un message proactif par phase (façon
-- Flo). Ajoute deux types de rappel à la déduplication cycles_rappels_envoyes :
--   'pendant_regles'     (F4 — pendant les règles, J2)
--   'phase_folliculaire' (F5 — après les règles, avant la fenêtre de fertilité)
-- Le contenu de F4/F5 est encore "☐ à valider" par la sage-femme référente et les envois
-- réels restent coupés par CYCLE_RAPPELS_PROACTIFS_ACTIFS — cette migration prépare le
-- terrain sans rien activer, comme la 051.

ALTER TABLE public.cycles_rappels_envoyes
  DROP CONSTRAINT cycles_rappels_envoyes_type_rappel_check;

ALTER TABLE public.cycles_rappels_envoyes
  ADD CONSTRAINT cycles_rappels_envoyes_type_rappel_check
  CHECK (type_rappel IN (
    'fenetre_fertilite',
    'j_moins_3',
    'jour_j',
    'pendant_regles',
    'phase_folliculaire'
  ));
