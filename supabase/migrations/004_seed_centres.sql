-- ═══════════════════════════════════════════════════════
-- AMANII — Migration 004 : Seed centres de santé CI
-- Source cible : ~3 000 centres (Ministère Santé CI / OSM)
-- Statut : 10 centres représentatifs déployés (voir TODO ci-dessous)
-- ═══════════════════════════════════════════════════════

-- 10 centres représentatifs des principales villes de Côte d'Ivoire
-- TODO : Remplacer par ~3 000 centres réels via l'annuaire du Ministère de la Santé CI
-- ou via OpenStreetMap Overpass API (filtrer healthcare=*)
-- Commande import batch : COPY centres_sante (nom, ville, localite, telephone) FROM '/tmp/centres_ci.csv' CSV HEADER;

INSERT INTO public.centres_sante (nom, ville, localite, telephone) VALUES
  ('Centre de Santé de Yopougon Attié',    'Abidjan',      'Yopougon',      '+225 27 21 00 00 00'),
  ('Maternité de Cocody',                   'Abidjan',      'Cocody',        '+225 27 22 44 55 66'),
  ('Centre de Santé de Marcory',            'Abidjan',      'Marcory',       '+225 27 21 12 34 56'),
  ('Hôpital Général de Bouaké',             'Bouaké',       'Centre',        '+225 27 31 00 00 00'),
  ('Centre de Santé de San-Pédro',          'San-Pédro',    'Centre',        '+225 27 34 00 00 00'),
  ('Centre de Santé Urbain de Daloa',       'Daloa',        'Centre',        '+225 27 32 00 00 00'),
  ('Maternité de Korhogo',                  'Korhogo',      'Centre',        '+225 27 36 00 00 00'),
  ('Centre de Santé de Man',                'Man',          'Centre',        '+225 27 33 00 00 00'),
  ('Hôpital de Yamoussoukro',               'Yamoussoukro', 'Habitat',       '+225 27 30 00 00 00'),
  ('Centre de Santé Urbain d''Abengourou',  'Abengourou',   'Centre',        '+225 27 35 00 00 00');
