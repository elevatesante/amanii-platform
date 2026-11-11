-- Migration 063 : ajoute au questionnaire d'accueil du suivi de cycle les questions
-- demandées par les deux relectures de validation (sage-femme référente +
-- OMS/Côte d'Ivoire, 2026-09-19) : saignements hors règles, grossesse possible/connue,
-- contraception/DIU/traitement hormonal, et un consentement dédié à l'utilisation des
-- données (distinct du consentement au suivi et de celui aux rappels, déjà couverts par
-- souhaite_rappels sur cycles_journal et le "On commence ?" du message d'ouverture).
-- FICHIER ACCÈDE À DES CHAMPS @sensitive (via cycles_profil.tel)

ALTER TABLE public.cycles_profil
  ADD COLUMN saignement_hors_regles TEXT CHECK (saignement_hors_regles IS NULL OR saignement_hors_regles IN ('oui', 'non', 'ne_sait_pas')),
  ADD COLUMN grossesse_possible TEXT CHECK (grossesse_possible IS NULL OR grossesse_possible IN ('oui', 'non', 'ne_sait_pas', 'prefere_ne_pas_dire')),
  ADD COLUMN contraception TEXT CHECK (contraception IS NULL OR contraception IN ('aucune', 'pilule_ou_hormonal', 'diu', 'autre', 'prefere_ne_pas_dire')),
  ADD COLUMN consentement_donnees BOOLEAN;
