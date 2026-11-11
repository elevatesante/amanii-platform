-- 095 — Désactive les 10 centres FICTIFS de la migration 004 (Sophietall, 2026-11-05).
-- Ce sont des exemples créés au tout début du projet, avant l'import de la vraie liste
-- (~3 000 centres), avec des numéros inventés (« 27 22 44 55 66 », « 27 21 00 00 00 »…).
-- « Maternité de Cocody » a failli être envoyée à une patiente avec ce faux numéro.
-- Réversible (actif = false), ne supprime rien.
BEGIN;
UPDATE public.centres_sante SET actif = false
WHERE (nom, telephone) IN (
  ('Centre de Santé de Yopougon Attié',   '+225 27 21 00 00 00'),
  ('Maternité de Cocody',                  '+225 27 22 44 55 66'),
  ('Centre de Santé de Marcory',           '+225 27 21 12 34 56'),
  ('Hôpital Général de Bouaké',            '+225 27 31 00 00 00'),
  ('Centre de Santé de San-Pédro',         '+225 27 34 00 00 00'),
  ('Centre de Santé Urbain de Daloa',      '+225 27 32 00 00 00'),
  ('Maternité de Korhogo',                 '+225 27 36 00 00 00'),
  ('Centre de Santé de Man',               '+225 27 33 00 00 00'),
  ('Hôpital de Yamoussoukro',              '+225 27 30 00 00 00'),
  ('Centre de Santé Urbain d''Abengourou', '+225 27 35 00 00 00')
);
COMMIT;
