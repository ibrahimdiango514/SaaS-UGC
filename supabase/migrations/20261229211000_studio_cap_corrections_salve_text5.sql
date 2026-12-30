-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve text-assistant n°5).
-- Les six derniers modèles text-assistant non audités (SEO YouTube et social) ont un
-- coût mesuré unique au-dessus du plafond historique. Plafonds relevés au coût
-- mesuré ; crédits alignés sur ce même coût ; aucun statut modifié.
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
  ('seo-youtube-organic', 0.004::numeric, 0.004::numeric),
  ('seo-youtube-video-comments', 0.004, 0.004),
  ('seo-youtube-video-info', 0.012, 0.012),
  ('seo-youtube-video-subtitles', 0.012, 0.012),
  ('social-read-posts', 0.1, 0.1),
  ('social-search-posts', 0.1, 0.1)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
