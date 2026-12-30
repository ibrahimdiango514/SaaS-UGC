-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve text-assistant n°4).
-- Onze modèles SEO : coût mesuré unique au-dessus du plafond historique. Plafonds
-- relevés au coût mesuré ; crédits alignés sur ce même coût ; aucun statut modifié.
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
  ('seo-keyword-research', 0.02::numeric, 0.02::numeric),
  ('seo-keyword-trends', 0.1, 0.1),
  ('seo-keywords-for-keywords', 0.02, 0.02),
  ('seo-keywords-search-volume', 0.0104, 0.0104),
  ('seo-lighthouse-audit', 0.02, 0.02),
  ('seo-local-serp', 0.004, 0.004),
  ('seo-ranked-keywords', 0.03, 0.03),
  ('seo-related-keywords', 0.02, 0.02),
  ('seo-relevant-pages', 0.02, 0.02),
  ('seo-serp-competitors', 0.0288, 0.0288),
  ('seo-yelp-reviews', 0.1, 0.1)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
