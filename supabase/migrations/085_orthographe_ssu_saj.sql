-- Orthographe des SSSU-SAJ (Sophietall, 2026-10-30) : accents et tirets des villes et régions.
-- Ne touche qu'aux centres SSSU-SAJ importés par la migration 084.
BEGIN;
UPDATE public.centres_sante SET region = 'Agnéby-Tiassa' WHERE nom LIKE 'SSSU-SAJ %' AND region = 'Agneby Tiassa';
UPDATE public.centres_sante SET region = 'Bagoué' WHERE nom LIKE 'SSSU-SAJ %' AND region = 'Bagoue';
UPDATE public.centres_sante SET region = 'Bélier' WHERE nom LIKE 'SSSU-SAJ %' AND region = 'Belier';
UPDATE public.centres_sante SET region = 'Béré' WHERE nom LIKE 'SSSU-SAJ %' AND region = 'Bere';
UPDATE public.centres_sante SET region = 'Gbêkê' WHERE nom LIKE 'SSSU-SAJ %' AND region = 'Gbeke';
UPDATE public.centres_sante SET region = 'Gbôklê' WHERE nom LIKE 'SSSU-SAJ %' AND region = 'Gbokle';
UPDATE public.centres_sante SET region = 'Gôh' WHERE nom LIKE 'SSSU-SAJ %' AND region = 'Goh';
UPDATE public.centres_sante SET region = 'Grands-Ponts' WHERE nom LIKE 'SSSU-SAJ %' AND region = 'Grand Pont';
UPDATE public.centres_sante SET region = 'Guémon' WHERE nom LIKE 'SSSU-SAJ %' AND region = 'Guemon';
UPDATE public.centres_sante SET region = 'Haut-Sassandra' WHERE nom LIKE 'SSSU-SAJ %' AND region = 'Haut Sassandra';
UPDATE public.centres_sante SET region = 'Indénié-Djuablin' WHERE nom LIKE 'SSSU-SAJ %' AND region = 'Indenie Djuablin';
UPDATE public.centres_sante SET region = 'Lôh-Djiboua' WHERE nom LIKE 'SSSU-SAJ %' AND region = 'Loh Djiboua';
UPDATE public.centres_sante SET region = 'Marahoué' WHERE nom LIKE 'SSSU-SAJ %' AND region = 'Marahoue';
UPDATE public.centres_sante SET region = 'N''Zi' WHERE nom LIKE 'SSSU-SAJ %' AND region = 'N Zi';
UPDATE public.centres_sante SET region = 'San-Pédro' WHERE nom LIKE 'SSSU-SAJ %' AND region = 'San Pedro';
UPDATE public.centres_sante SET region = 'Sud-Comoé' WHERE nom LIKE 'SSSU-SAJ %' AND region = 'Sud Comoe';
UPDATE public.centres_sante SET region = 'La Mé' WHERE nom LIKE 'SSSU-SAJ %' AND region = 'la Me';
UPDATE public.centres_sante SET nom = replace(nom, 'Tiebissou', 'Tiébissou'), ville = replace(ville, 'Tiebissou', 'Tiébissou') WHERE nom = 'SSSU-SAJ Tiebissou';
UPDATE public.centres_sante SET nom = replace(nom, 'Transsua', 'Transua'), ville = replace(ville, 'Transsua', 'Transua') WHERE nom = 'SSSU-SAJ Transsua';
UPDATE public.centres_sante SET nom = replace(nom, 'Agnibilekrou', 'Agnibilékrou'), ville = replace(ville, 'Agnibilekrou', 'Agnibilékrou') WHERE nom = 'SSSU-SAJ Agnibilekrou';
UPDATE public.centres_sante SET nom = replace(nom, 'Yakasse-Attobrou', 'Yakassé-Attobrou'), ville = replace(ville, 'Yakasse-Attobrou', 'Yakassé-Attobrou') WHERE nom = 'SSSU-SAJ Yakasse-Attobrou';
UPDATE public.centres_sante SET nom = replace(nom, 'Koun Fao', 'Koun-Fao'), ville = replace(ville, 'Koun Fao', 'Koun-Fao') WHERE nom = 'SSSU-SAJ Koun Fao';
UPDATE public.centres_sante SET nom = replace(nom, 'San Pedro', 'San-Pédro'), ville = replace(ville, 'San Pedro', 'San-Pédro') WHERE nom = 'SSSU-SAJ San Pedro';
COMMIT;
