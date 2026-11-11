-- Migration 065 : suivi des coûts de la veille Facebook (onglet Dashboard).
--
-- Demandé par Sophietall le 2026-09-24 : suivre au jour le jour ce que coûtent la collecte
-- (Apify) et l'IA (Claude), avec une alerte avant d'épuiser le budget. Coûts enregistrés
-- par api/_lib/veilleFacebook.ts au moment où ils sont engagés :
--  - cout_apify_usd : coût d'un passage de collecte, lu sur le run Apify une fois terminé ;
--  - cout_ia_usd : coût de l'analyse d'un post, calculé à partir des jetons consommés.
-- Budgets et état du compte Apify dans public.config (lisible par l'app, modifiable par
-- l'admin — cf. policies de la migration 003).

ALTER TABLE public.veille_facebook_collectes
  ADD COLUMN cout_apify_usd NUMERIC(10, 4);

ALTER TABLE public.veille_facebook_posts
  ADD COLUMN cout_ia_usd NUMERIC(10, 5),
  ADD COLUMN analyse_at  TIMESTAMPTZ;

INSERT INTO public.config (cle, valeur) VALUES
  ('veille_budget_ia_mensuel_usd', '30')
ON CONFLICT (cle) DO NOTHING;
