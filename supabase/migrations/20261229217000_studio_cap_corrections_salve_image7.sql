-- Correction de plafond sur mesure (audit devis gratuit, 30 déc. 2026, salve image-generation n°7).
-- z-image-p : variante déclarée batch_size=4 mesurée à 0.016 USD (base 0.004 USD),
-- au-dessus du plafond historique de 0.004 USD (source pg_net ids 148130–148133).
-- Plafond relevé au maximum mesuré, crédits alignés sur le minimum mesuré ; aucun
-- statut modifié.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 0.016,
    credits = ugc_private.studio_credits_for_margin(0.004),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.004,
      'max_cost_usd', 0.016,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'z-image-p'
  and c.max_cost_usd < 0.016;
