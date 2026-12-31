-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve image-editing n°5).
-- Source des coûts : réponses `estimate-cost` pg_net ids 151631–151642, variantes
-- relues. Deux modèles corrigés ci-dessous : plafond relevé au maximum mesuré,
-- crédits statiques alignés sur le minimum mesuré, aucun statut modifié ; débit
-- dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   Directs OK : midjourney-remix, midjourney-reroll, midjourney-upscale,
--   midjourney-variation, midjourney-zoom, minimax-h3-image-edit,
--   minimax-h3-image-highspeed-edit, muse-image-edit, nano-banana-2-1-edit,
--   nano-banana-2-lite-edit.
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
  ('minimax-image-01-subject-reference', 0.01::numeric, 0.04::numeric),
  ('nano-banana-3-edit-cheap', 0.03225, 0.03225)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
