-- 096 (Sophietall, 2026-11-05)
-- 1. Les 8 autres centres fictifs de la migration 004 étaient encore actifs : leur faux numéro
--    avait été effacé, mais le centre lui-même est inventé. On les désactive (réversible).
-- 2. Les liens « position » des 111 SSSU-SAJ contiennent « &amp; » au lieu de « & » : Google
--    Maps ignore alors la position et ouvre une carte vide. Le bot et l'appli SF les donnent
--    tels quels aux patientes. On remet « & ».
BEGIN;
UPDATE public.centres_sante SET actif = false
WHERE (nom, ville) IN (
  ('Centre de Santé de Yopougon Attié',   'Abidjan'),
  ('Centre de Santé de San-Pédro',         'San-Pédro'),
  ('Centre de Santé Urbain de Daloa',      'Daloa'),
  ('Maternité de Korhogo',                 'Korhogo'),
  ('Centre de Santé de Man',               'Man'),
  ('Hôpital de Yamoussoukro',              'Yamoussoukro'),
  ('Hôpital Général de Bouaké',            'Bouaké'),
  ('Centre de Santé Urbain d''Abengourou', 'Abengourou')
) AND actif;
UPDATE public.centres_sante SET carte = replace(carte, '&amp;', '&') WHERE carte LIKE '%&amp;%';
COMMIT;
