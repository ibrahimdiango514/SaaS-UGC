-- Correction de plafond sur mesure (audit devis gratuit, 30 déc. 2026, salve image-generation n°5).
-- qwen-image : variante déclarée num_images=4 mesurée à 0.12 USD (base 0.03 USD),
-- au-dessus du plafond historique de 0.03 USD (source pg_net ids 148088–148099).
-- Plafond relevé au maximum mesuré, crédits alignés sur le minimum mesuré ; aucun
-- statut modifié.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 0.12,
    credits = ugc_private.studio_credits_for_margin(0.03),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.03,
      'max_cost_usd', 0.12,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'qwen-image'
  and c.max_cost_usd < 0.12;
