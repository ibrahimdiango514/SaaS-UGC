-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve text-assistant n°3).
-- Neuf modèles SEO : coût mesuré unique légèrement au-dessus du plafond historique.
-- Plafonds relevés au coût mesuré ; crédits alignés sur ce même coût (formule unique
-- en base) ; aucun statut modifié. seo-ai-response totalise 218 lignes de matrice à
-- 0.03 USD, toutes corrigées par le même plafond.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = v.max_cost,
    credits = ugc_private.studio_credits_for_margin(v.min_cost),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', v.min_cost,
      'max_cost_usd', v.max_cost,
      'measured_at', now())
from saas_ugc.studio_ai_models m
join (values
  ('seo-ai-response', 0.03::numeric, 0.03::numeric),
  ('seo-backlinks', 0.06, 0.06),
  ('seo-backlinks-history', 0.05, 0.05),
  ('seo-backlinks-pages', 0.04, 0.04),
  ('seo-business-listings', 0.006, 0.006),
  ('seo-business-reviews', 0.01, 0.01),
  ('seo-domain-overview', 0.06, 0.06),
  ('seo-google-qa', 0.006, 0.006),
  ('seo-keyword-overview', 0.02, 0.02)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
