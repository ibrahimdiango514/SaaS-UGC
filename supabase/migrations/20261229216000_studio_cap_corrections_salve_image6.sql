-- Correction de plafond sur mesure (audit devis gratuit, 30 déc. 2026, salve image-generation n°6).
-- tiktok-carousel : variante déclarée image_count=10 mesurée à 0.04 USD (min mesuré
-- 0.019 USD), au-dessus du plafond historique de 0.028 USD (source pg_net ids
-- 148108–148119). Plafond relevé au maximum mesuré, crédits alignés sur le minimum
-- mesuré ; aucun statut modifié.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 0.04,
    credits = ugc_private.studio_credits_for_margin(0.019),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.019,
      'max_cost_usd', 0.04,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'tiktok-carousel'
  and c.max_cost_usd < 0.04;
