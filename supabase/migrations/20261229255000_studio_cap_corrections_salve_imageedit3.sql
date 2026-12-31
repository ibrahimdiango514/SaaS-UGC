-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve image-editing n°3).
-- Source des coûts : réponses `estimate-cost` pg_net ids 151577–151588, variantes
-- relues (le verdict modèle du runtime ne reflète pas les variantes KO : audits
-- effectués sur les variantes). Cinq modèles corrigés ci-dessous : plafond relevé
-- au maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun
-- statut modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé).
--   Directs OK : flux-2-pro-edit, flux-kontext-effects, flux-kontext-max-i2i,
--   flux-kontext-pro-i2i, flux-pulid, grok-imagine-image-2-edit,
--   grok-imagine-image-to-image.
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
  ('flux-kontext-dev-i2i', 0.02::numeric, 0.08::numeric),
  ('flux-redux', 0.01, 0.04),
  ('gpt-image-1.5-edit', 0.014, 0.217),
  ('gpt4o-edit', 0.04, 0.06),
  ('gpt4o-image-to-image', 0.04, 0.06)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
