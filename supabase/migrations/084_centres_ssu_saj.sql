-- Migration 084 : cartographie des SSSU-SAJ de Côte d'Ivoire (document du PNSSU-SAJ transmis par
-- Sophietall le 2026-10-29), 111 centres pour les jeunes.
-- Visibles par les sages-femmes (💜, proposés en premier) et par le bot (chercher_centres_sante).
-- Les anciennes fiches SSU-SAJ absentes de cette cartographie sont désactivées (actif = false,
-- réversible), pour ne pas proposer deux fois le même centre sous deux noms.
-- Pas de téléphone : le document ne donne que les noms des médecins-chefs, non repris.

ALTER TABLE public.centres_sante ADD COLUMN IF NOT EXISTS region TEXT;
ALTER TABLE public.centres_sante ADD COLUMN IF NOT EXISTS pays TEXT NOT NULL DEFAULT 'Côte d''Ivoire';
ALTER TABLE public.centres_sante ADD COLUMN IF NOT EXISTS adresse TEXT;
ALTER TABLE public.centres_sante ADD COLUMN IF NOT EXISTS carte TEXT;

BEGIN;

CREATE TEMP TABLE carto_ssu_saj (nom TEXT, ville TEXT, localite TEXT, adresse TEXT, region TEXT, carte TEXT) ON COMMIT DROP;
INSERT INTO carto_ssu_saj VALUES
  ('SSSU-SAJ Abobo Habitat', 'Abidjan', 'Abobo', 'Terminus SOTRA, quartier 134', 'Abidjan 1', 'https://www.google.com/maps/search/?api=1&query=CXPM+QV7+Abidjan'),
  ('SSSU-SAJ Abobo CMA', 'Abidjan', 'Abobo', NULL, 'Abidjan 1', 'https://www.google.com/maps/search/?api=1&query=CXHP+CH+Abidjan'),
  ('SSSU-SAJ Abobo PK 18', 'Abidjan', 'Abobo', '288 rue Zéhi Dahéro', 'Abidjan 1', 'https://www.google.com/maps/search/?api=1&query=CXGV+G2+Abidjan'),
  ('SSSU-SAJ Anyama', 'Anyama', NULL, '1491 av. Blé Kouadio M’Bahia', 'Abidjan 1', 'https://www.google.com/maps/search/?api=1&query=SSSU-SAJ+Anyama+Anyama+Côte+d%27Ivoire'),
  ('SSSU-SAJ Yopougon-Est', 'Abidjan', 'Yopougon', 'Boulevard de la Solidarité', 'Abidjan 1', 'https://www.google.com/maps/search/?api=1&query=8WPG+XMR+Abidjan'),
  ('SSSU-SAJ Yopougon Kouté', 'Abidjan', 'Yopougon', NULL, 'Abidjan 1', 'https://www.google.com/maps/search/?api=1&query=SSSU-SAJ+Yopougon+Koute+Abidjan+Côte+d%27Ivoire'),
  ('SSSU-SAJ Yopougon-Ouest', 'Abidjan', 'Yopougon', NULL, 'Abidjan 1', 'https://www.google.com/maps/search/?api=1&query=SSSU-SAJ+Yopougon-Ouest+Abidjan+Côte+d%27Ivoire'),
  ('SSSU-SAJ Yopougon Songon', 'Abidjan', 'Songon', 'Abadjin-Kouté', 'Abidjan 1', 'https://www.google.com/maps/search/?api=1&query=8RQG+99+Abidjan'),
  ('SSSU-SAJ Adjamé 220 Logements', 'Abidjan', 'Adjamé', 'En face de l’église méthodiste, 220 Logements', 'Abidjan 2', 'https://www.google.com/maps/search/?api=1&query=9X4M+832+Abidjan'),
  ('SSSU-SAJ Adjamé Marché Gouro', 'Abidjan', 'Adjamé', 'Black Côte, entre Sama Transport', 'Abidjan 2', 'https://www.google.com/maps/search/?api=1&query=8XWG+X72+Abidjan'),
  ('SSSU-SAJ Adjamé Attécoubé', 'Abidjan', 'Attécoubé', '65 rue de l’Ascension', 'Abidjan 2', 'https://www.google.com/maps/search/?api=1&query=9X3C+J6R+Abidjan'),
  ('SSSU-SAJ Plateau', 'Abidjan', 'Plateau', NULL, 'Abidjan 2', 'https://www.google.com/maps/search/?api=1&query=8XGF+2VM+Abidjan'),
  ('SSSU-SAJ Cocody 1', 'Abidjan', 'Cocody', 'Rue Washington', 'Abidjan 2', 'https://www.google.com/maps/search/?api=1&query=82Q2+64+Abidjan'),
  ('SSSU-SAJ Cocody 2', 'Abidjan', 'Cocody', 'Bd Charles Bauza Donwahi', 'Abidjan 2', 'https://www.google.com/maps/search/?api=1&query=92QV+4XJ+Abidjan'),
  ('SSSU-SAJ Bingerville', 'Bingerville', NULL, NULL, 'Abidjan 2', 'https://www.google.com/maps/search/?api=1&query=9458+P5G+Bingerville'),
  ('SSSU-SAJ Koumassi 1', 'Abidjan', 'Koumassi', 'Rue des Sciences', 'Abidjan 2', 'https://www.google.com/maps/search/?api=1&query=72QW+8X4+Abidjan'),
  ('SSSU-SAJ Koumassi 2', 'Abidjan', 'Koumassi', 'Rue des Sciences', 'Abidjan 2', 'https://www.google.com/maps/search/?api=1&query=72QW+8X4+Abidjan'),
  ('SSSU-SAJ Marcory', 'Abidjan', 'Marcory', 'Av. de la Côte d’Ivoire', 'Abidjan 2', 'https://www.google.com/maps/search/?api=1&query=8228+5F+Abidjan'),
  ('SSSU-SAJ Treichville', 'Abidjan', 'Treichville', NULL, 'Abidjan 2', 'https://www.google.com/maps/search/?api=1&query=8X4X+VFC+Abidjan'),
  ('SSSU-SAJ Port-Bouët', 'Abidjan', 'Port-Bouët', 'Arrêt de bus SOTRA, rue des Caraïbes', 'Abidjan 2', 'https://www.google.com/maps/search/?api=1&query=722V+CM7+Abidjan'),
  ('SSSU-SAJ Agboville', 'Agboville', NULL, 'Route de Moutcho extension, quartier Nakoi', 'Agneby Tiassa', 'https://www.google.com/maps/search/?api=1&query=WRX4+5R+Agboville'),
  ('SSSU-SAJ Tiassalé', 'Tiassalé', NULL, NULL, 'Agneby Tiassa', 'https://www.google.com/maps/search/?api=1&query=V5XJ+J43+Tiassalé'),
  ('SSSU-SAJ Sikensi', 'Sikensi', NULL, 'À côté de l’hôpital de Sikensi', 'Agneby Tiassa', 'https://www.google.com/maps/search/?api=1&query=SSSU-SAJ+Sikensi+Sikensi+Côte+d%27Ivoire'),
  ('SSSU-SAJ Touba', 'Touba', NULL, NULL, 'Bafing', 'https://www.google.com/maps/search/?api=1&query=8.284499999%2C-7.6858'),
  ('SSSU-SAJ Boundiali', 'Boundiali', NULL, NULL, 'Bagoue', 'https://www.google.com/maps/search/?api=1&query=9.5262440%2C-6.4789530'),
  ('SSSU-SAJ Tengréla', 'Tengréla', NULL, NULL, 'Bagoue', 'https://www.google.com/maps/search/?api=1&query=SSSU-SAJ+Tengréla+Tengréla+Côte+d%27Ivoire'),
  ('SSSU-SAJ Toumodi', 'Toumodi', NULL, NULL, 'Belier', 'https://www.google.com/maps/search/?api=1&query=HX3C+P7+Toumodi'),
  ('SSSU-SAJ Yamoussoukro 2', 'Yamoussoukro', NULL, NULL, 'Belier', 'https://www.google.com/maps/search/?api=1&query=SSSU-SAJ+Yamoussoukro+2+Yamoussoukro+Côte+d%27Ivoire'),
  ('SSSU-SAJ Yamoussoukro 1', 'Yamoussoukro', NULL, NULL, 'Belier', 'https://www.google.com/maps/search/?api=1&query=QQG4+MF+Yamoussoukro'),
  ('SSSU-SAJ Tiebissou', 'Tiebissou', NULL, 'Bureau provisoire (bâtiment en travaux)', 'Belier', 'https://www.google.com/maps/search/?api=1&query=7.1595910%2C-5.2223090'),
  ('SSSU-SAJ Mankono', 'Mankono', NULL, 'Près de la mairie et de la gendarmerie', 'Bere', 'https://www.google.com/maps/search/?api=1&query=SSSU-SAJ+Mankono+Mankono+Côte+d%27Ivoire'),
  ('SSSU-SAJ Bouna', 'Bouna', NULL, NULL, 'Bounkani', 'https://www.google.com/maps/search/?api=1&query=SSSU-SAJ+Bouna+Bouna+Côte+d%27Ivoire'),
  ('SSSU-SAJ Doropo', 'Doropo', NULL, NULL, 'Bounkani', 'https://www.google.com/maps/search/?api=1&query=SSSU-SAJ+Doropo+Doropo+Côte+d%27Ivoire'),
  ('SSSU-SAJ Nassian', 'Nassian', NULL, NULL, 'Bounkani', 'https://www.google.com/maps/search/?api=1&query=FG4J+F2Q+Nassian'),
  ('SSSU-SAJ Téhini', 'Téhini', NULL, NULL, 'Bounkani', 'https://www.google.com/maps/search/?api=1&query=SSSU-SAJ+Téhini+Téhini+Côte+d%27Ivoire'),
  ('SSSU-SAJ Minignan', 'Minignan', NULL, NULL, 'Folon', 'https://www.google.com/maps/search/?api=1&query=9.9947160%2C-7.8405780'),
  ('SSSU-SAJ Odienné', 'Odienné', NULL, 'Quartier stade Mamadou Coulibaly', 'Kabadougou', 'https://www.google.com/maps/search/?api=1&query=GC2P+QP+Odienné'),
  ('SSSU-SAJ Madinani', 'Madinani', NULL, NULL, 'Kabadougou', 'https://www.google.com/maps/search/?api=1&query=9.610994%2C-6.940539'),
  ('SSSU-SAJ Béoumi', 'Béoumi', NULL, NULL, 'Gbeke', 'https://www.google.com/maps/search/?api=1&query=MCGH+M6C+Béoumi'),
  ('SSSU-SAJ Bouaké Dar-es-Salam', 'Bouaké', 'Dar-es-Salam', NULL, 'Gbeke', 'https://www.google.com/maps/search/?api=1&query=PX79+9H6+Bouaké'),
  ('SSSU-SAJ Bouaké Commerce', 'Bouaké', 'Commerce', NULL, 'Gbeke', 'https://www.google.com/maps/search/?api=1&query=MXJ9+F34+Bouaké'),
  ('SSSU-SAJ Bouaké Nimbo', 'Bouaké', 'Nimbo', NULL, 'Gbeke', 'https://www.google.com/maps/search/?api=1&query=SSSU-SAJ+Bouaké+Nimbo+Bouaké+Côte+d%27Ivoire'),
  ('SSSU-SAJ Bouaké Belleville', 'Bouaké', 'Belleville', NULL, 'Gbeke', 'https://www.google.com/maps/search/?api=1&query=P293+JRP+Bouaké'),
  ('SSSU-SAJ Sakassou', 'Sakassou', NULL, NULL, 'Gbeke', 'https://www.google.com/maps/search/?api=1&query=CPR6+J6W+Sakassou'),
  ('SSSU-SAJ Fresco', 'Fresco', NULL, NULL, 'Gbokle', 'https://www.google.com/maps/search/?api=1&query=5.1071570%2C-5.5849720'),
  ('SSSU-SAJ Sassandra', 'Sassandra', NULL, NULL, 'Gbokle', 'https://www.google.com/maps/search/?api=1&query=XW33+V8R+Sassandra'),
  ('SSSU-SAJ Gagnoa', 'Gagnoa', NULL, NULL, 'Goh', 'https://www.google.com/maps/search/?api=1&query=43G4+XRM+Gagnoa'),
  ('SSSU-SAJ Oumé', 'Oumé', NULL, NULL, 'Goh', 'https://www.google.com/maps/search/?api=1&query=9HHP+J2Q+Oumé'),
  ('SSSU-SAJ Bondoukou', 'Bondoukou', NULL, 'À côté de la préfecture', 'Gontougo', 'https://www.google.com/maps/search/?api=1&query=26R3+8GM+Bondoukou'),
  ('SSSU-SAJ Tanda', 'Tanda', NULL, NULL, 'Gontougo', 'https://www.google.com/maps/search/?api=1&query=QRVG+3C+Tanda'),
  ('SSSU-SAJ Transsua', 'Transsua', NULL, NULL, 'Gontougo', 'https://www.google.com/maps/search/?api=1&query=7.5502660%2C-3.0137580'),
  ('SSSU-SAJ Koun Fao', 'Koun Fao', NULL, NULL, 'Gontougo', 'https://www.google.com/maps/search/?api=1&query=FPHV+HWC+Koun+Fao'),
  ('SSSU-SAJ Jacqueville', 'Jacqueville', NULL, NULL, 'Grand Pont', 'https://www.google.com/maps/search/?api=1&query=6H3F+8C4+Jacqueville'),
  ('SSSU-SAJ Dabou', 'Dabou', NULL, NULL, 'Grand Pont', 'https://www.google.com/maps/search/?api=1&query=8J9C+WH8+Dabou'),
  ('SSSU-SAJ Grand-Lahou', 'Grand-Lahou', NULL, 'N’Zida', 'Grand Pont', 'https://www.google.com/maps/search/?api=1&query=7274+8HJ+Grand-Lahou'),
  ('SSSU-SAJ Duékoué', 'Duékoué', NULL, NULL, 'Guemon', 'https://www.google.com/maps/search/?api=1&query=6.7387380%2C-7.3480610'),
  ('SSSU-SAJ Guiglo', 'Guiglo', NULL, NULL, 'Cavally', 'https://www.google.com/maps/search/?api=1&query=GGV8+QFM+Guiglo'),
  ('SSSU-SAJ Blolequin', 'Blolequin', NULL, NULL, 'Cavally', 'https://www.google.com/maps/search/?api=1&query=SSSU-SAJ+Blolequin+Blolequin+Côte+d%27Ivoire'),
  ('SSSU-SAJ Taï', 'Taï', NULL, NULL, 'Cavally', 'https://www.google.com/maps/search/?api=1&query=SSSU-SAJ+Taï+Taï+Côte+d%27Ivoire'),
  ('SSSU-SAJ Katiola', 'Katiola', NULL, NULL, 'Hambol', 'https://www.google.com/maps/search/?api=1&query=8.1413090%2C-5.0951710'),
  ('SSSU-SAJ Dabakala', 'Dabakala', NULL, 'Près de la B416', 'Hambol', 'https://www.google.com/maps/search/?api=1&query=9H6F+WJQ+Dabakala'),
  ('SSSU-SAJ Niakaramandougou', 'Niakaramandougou', NULL, 'Latokaha', 'Hambol', 'https://www.google.com/maps/search/?api=1&query=MM3X+VHX+Niakaramandougou'),
  ('SSSU-SAJ Issia', 'Issia', NULL, 'Près de la PMI et des EPP Issia 1 et 6', 'Haut Sassandra', 'https://www.google.com/maps/search/?api=1&query=6.227873%2C-6.3980747'),
  ('SSSU-SAJ Daloa 1', 'Daloa', NULL, NULL, 'Haut Sassandra', 'https://www.google.com/maps/search/?api=1&query=SSSU-SAJ+Daloa+1+Daloa+Côte+d%27Ivoire'),
  ('SSSU-SAJ Daloa 2', 'Daloa', NULL, NULL, 'Haut Sassandra', 'https://www.google.com/maps/search/?api=1&query=VHX4+JP+Daloa'),
  ('SSSU-SAJ Vavoua', 'Vavoua', NULL, NULL, 'Haut Sassandra', 'https://www.google.com/maps/search/?api=1&query=9GPC+M46+Vavoua'),
  ('SSSU-SAJ Zoukougbeu', 'Zoukougbeu', NULL, NULL, 'Haut Sassandra', 'https://www.google.com/maps/search/?api=1&query=Q4CQ+4Q+Zoukougbeu'),
  ('SSSU-SAJ Daoukro', 'Daoukro', NULL, NULL, 'Iffou', 'https://www.google.com/maps/search/?api=1&query=323J+RG9+Daoukro'),
  ('SSSU-SAJ M''Bahiakro', 'M''Bahiakro', NULL, NULL, 'Iffou', 'https://www.google.com/maps/search/?api=1&query=FM48+43G+M%27Bahiakro'),
  ('SSSU-SAJ Prikro', 'Prikro', NULL, 'Quartier Commerce, près du carrefour Akawa', 'Iffou', 'https://www.google.com/maps/search/?api=1&query=J2R5+W77+Prikro'),
  ('SSSU-SAJ Abengourou', 'Abengourou', NULL, NULL, 'Indenie Djuablin', 'https://www.google.com/maps/search/?api=1&query=PGJ7+J8P+Abengourou'),
  ('SSSU-SAJ Agnibilekrou', 'Agnibilekrou', NULL, 'Route du terrain Vagabond', 'Indenie Djuablin', 'https://www.google.com/maps/search/?api=1&query=4QMW+4V+Agnibilekrou'),
  ('SSSU-SAJ Bettié', 'Bettié', NULL, NULL, 'Indenie Djuablin', 'https://www.google.com/maps/search/?api=1&query=3HHX+36F+Bettié'),
  ('SSSU-SAJ Divo', 'Divo', NULL, NULL, 'Indenie Djuablin', 'https://www.google.com/maps/search/?api=1&query=RJVR+C66+Divo'),
  ('SSSU-SAJ Lakota', 'Lakota', NULL, NULL, 'Loh Djiboua', 'https://www.google.com/maps/search/?api=1&query=5.864560%2C-5.6837430'),
  ('SSSU-SAJ Bouaflé', 'Bouaflé', NULL, 'Quartier Commerce', 'Marahoue', 'https://www.google.com/maps/search/?api=1&query=X7M5+4QG+Bouaflé'),
  ('SSSU-SAJ Bonon', 'Bonon', NULL, NULL, 'Marahoue', 'https://www.google.com/maps/search/?api=1&query=6.9216040%2C-6.0546900'),
  ('SSSU-SAJ Sinfra', 'Sinfra', NULL, NULL, 'Marahoue', 'https://www.google.com/maps/search/?api=1&query=J3FM+664+Sinfra'),
  ('SSSU-SAJ Zuénoula', 'Zuénoula', NULL, NULL, 'Marahoue', 'https://www.google.com/maps/search/?api=1&query=SSSU-SAJ+Zuénoula+Zuénoula+Côte+d%27Ivoire'),
  ('SSSU-SAJ Adzopé', 'Adzopé', NULL, NULL, 'la Me', 'https://www.google.com/maps/search/?api=1&query=443Q+CGW+Adzopé'),
  ('SSSU-SAJ Akoupé', 'Akoupé', NULL, NULL, 'la Me', 'https://www.google.com/maps/search/?api=1&query=94W7+6GJ+Akoupé'),
  ('SSSU-SAJ Alépé', 'Alépé', NULL, NULL, 'la Me', 'https://www.google.com/maps/search/?api=1&query=G82Q+MCF+Alépé'),
  ('SSSU-SAJ Yakasse-Attobrou', 'Yakasse-Attobrou', NULL, NULL, 'la Me', 'https://www.google.com/maps/search/?api=1&query=58HR+575+Yakasse-Attobrou'),
  ('SSSU-SAJ M''Batto', 'M''Batto', NULL, 'Batro village', 'Moronou', 'https://www.google.com/maps/search/?api=1&query=SSSU-SAJ+M%27Batto+M%27Batto+Côte+d%27Ivoire'),
  ('SSSU-SAJ Bongouanou', 'Bongouanou', NULL, 'Abongoua', 'Moronou', 'https://www.google.com/maps/search/?api=1&query=JRW2+23H+Bongouanou'),
  ('SSSU-SAJ Soubré', 'Soubré', NULL, NULL, 'Nawa', 'https://www.google.com/maps/search/?api=1&query=QCR4+75G+Soubré'),
  ('SSSU-SAJ Méagui', 'Méagui', NULL, NULL, 'Nawa', 'https://www.google.com/maps/search/?api=1&query=6.4670440%2C-4.3531690'),
  ('SSSU-SAJ Buyo', 'Buyo', NULL, 'Zakué', 'Nawa', 'https://www.google.com/maps/search/?api=1&query=6XXM+V3J+Buyo'),
  ('SSSU-SAJ Guéyo', 'Guéyo', NULL, NULL, 'Nawa', 'https://www.google.com/maps/search/?api=1&query=MWPG+HXV+Guéyo'),
  ('SSSU-SAJ Dimbokro', 'Dimbokro', NULL, NULL, 'N Zi', 'https://www.google.com/maps/search/?api=1&query=6.6530506%2C-4.7046373'),
  ('SSSU-SAJ Bocanda', 'Bocanda', NULL, 'Près du lycée moderne', 'N Zi', 'https://www.google.com/maps/search/?api=1&query=SSSU-SAJ+Bocanda+Bocanda+Côte+d%27Ivoire'),
  ('SSSU-SAJ Kouassi-Kouassikro', 'Kouassi-Kouassikro', NULL, 'N’Dri Kouadiokro', 'N Zi', 'https://www.google.com/maps/search/?api=1&query=7.3467070%2C-4.6805860'),
  ('SSSU-SAJ Korhogo 1', 'Korhogo', NULL, NULL, 'Poro', 'https://www.google.com/maps/search/?api=1&query=F8GQ+XRM+Korhogo'),
  ('SSSU-SAJ Korhogo 2', 'Korhogo', NULL, 'Sirasso', 'Poro', 'https://www.google.com/maps/search/?api=1&query=7VGX+RQQ+Korhogo'),
  ('SSSU-SAJ Dikodougou', 'Dikodougou', NULL, NULL, 'Poro', 'https://www.google.com/maps/search/?api=1&query=369H+M3P+Dikodougou'),
  ('SSSU-SAJ M''Bengué', 'M''Bengué', NULL, NULL, 'Poro', 'https://www.google.com/maps/search/?api=1&query=2423+83R+M%27Bengué'),
  ('SSSU-SAJ Sinématiali', 'Sinématiali', NULL, NULL, 'Poro', 'https://www.google.com/maps/search/?api=1&query=HJJ5+X6V+Sinématiali'),
  ('SSSU-SAJ San Pedro', 'San Pedro', NULL, 'Près de Séwéké', 'San Pedro', 'https://www.google.com/maps/search/?api=1&query=4.7679060%2C-6.6459090'),
  ('SSSU-SAJ Tabou', 'Tabou', NULL, NULL, 'San Pedro', 'https://www.google.com/maps/search/?api=1&query=CJ9P+3W+Tabou'),
  ('SSSU-SAJ Aboisso', 'Aboisso', NULL, NULL, 'Sud Comoe', 'https://www.google.com/maps/search/?api=1&query=FQFV+RG4+Aboisso'),
  ('SSSU-SAJ Grand-Bassam', 'Grand-Bassam', NULL, 'Route d’Azuretti', 'Sud Comoe', 'https://www.google.com/maps/search/?api=1&query=57W6+F5R+Grand-Bassam'),
  ('SSSU-SAJ Adiaké', 'Adiaké', NULL, NULL, 'Sud Comoe', 'https://www.google.com/maps/search/?api=1&query=5.2822980%2C-3.3093550'),
  ('SSSU-SAJ Bonoua', 'Bonoua', NULL, NULL, 'Sud Comoe', 'https://www.google.com/maps/search/?api=1&query=5.2786770%2C-3.5882350'),
  ('SSSU-SAJ Ferkessédougou', 'Ferkessédougou', NULL, NULL, 'Tchologo', 'https://www.google.com/maps/search/?api=1&query=HRW2+CH3+Ferkessédougou'),
  ('SSSU-SAJ Ouangolo', 'Ouangolo', NULL, NULL, 'Tchologo', 'https://www.google.com/maps/search/?api=1&query=9.9713510%2C-5.1586410'),
  ('SSSU-SAJ Man', 'Man', NULL, NULL, 'Tonkpi', 'https://www.google.com/maps/search/?api=1&query=9CWX+3M9+Man'),
  ('SSSU-SAJ Biankouma', 'Biankouma', NULL, NULL, 'Tonkpi', 'https://www.google.com/maps/search/?api=1&query=P9QP+V77+Biankouma'),
  ('SSSU-SAJ Danané', 'Danané', NULL, NULL, 'Tonkpi', 'https://www.google.com/maps/search/?api=1&query=7V92+9QX+Danané'),
  ('SSSU-SAJ Zouan-Hounien', 'Zouan-Hounien', NULL, NULL, 'Tonkpi', 'https://www.google.com/maps/search/?api=1&query=6.9204920%2C-8.2046710'),
  ('SSSU-SAJ Séguéla', 'Séguéla', NULL, NULL, 'Worodougou', 'https://www.google.com/maps/search/?api=1&query=X88H+47J+Séguéla'),
  ('SSSU-SAJ Kani', 'Kani', NULL, 'Voie principale, face à la nouvelle boulangerie', 'Worodougou', 'https://www.google.com/maps/search/?api=1&query=F9GW+J3H+Kani');

UPDATE public.centres_sante c
SET actif = false, updated_at = now()
WHERE c.nom ~* '\msaj\M' AND c.actif
  AND NOT EXISTS (SELECT 1 FROM carto_ssu_saj n WHERE n.nom = c.nom AND n.ville = c.ville);

UPDATE public.centres_sante c
SET localite = n.localite, adresse = n.adresse, region = n.region, carte = n.carte, pays = 'Côte d''Ivoire', actif = true, updated_at = now()
FROM carto_ssu_saj n
WHERE n.nom = c.nom AND n.ville = c.ville;

INSERT INTO public.centres_sante (nom, ville, localite, adresse, region, carte, pays, actif)
SELECT n.nom, n.ville, n.localite, n.adresse, n.region, n.carte, 'Côte d''Ivoire', true
FROM carto_ssu_saj n
WHERE NOT EXISTS (SELECT 1 FROM public.centres_sante c WHERE c.nom = n.nom AND c.ville = n.ville);

COMMIT;

SELECT count(*) FILTER (WHERE actif AND nom ~* '\msaj\M') AS ssu_saj_actifs, count(*) FILTER (WHERE actif) AS centres_actifs
FROM public.centres_sante;
