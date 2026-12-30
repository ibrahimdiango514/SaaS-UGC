-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve audio).
-- Trois modèles Suno : la variante déclarée `max_mode=true` coûte 0.18 USD, au-dessus
-- du plafond historique 0.09 USD (configuration de base). Le verdict d'audit global
-- restait `ok` (basé sur la ligne de base), mais cette configuration déclarée aurait
-- été refusée au devis : le plafond est relevé au maximum mesuré, comme pour les
-- salves `other`. Crédits alignés sur le minimum mesuré ; aucun statut modifié.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 0.18,
    credits = ugc_private.studio_credits_for_margin(0.09),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.09,
      'max_cost_usd', 0.18,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'suno-add-instrumental'
  and c.max_cost_usd < 0.18;

update saas_ugc.studio_runtime_configs c
set max_cost_usd = 0.18,
    credits = ugc_private.studio_credits_for_margin(0.09),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.09,
      'max_cost_usd', 0.18,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'suno-add-vocals'
  and c.max_cost_usd < 0.18;

update saas_ugc.studio_runtime_configs c
set max_cost_usd = 0.18,
    credits = ugc_private.studio_credits_for_margin(0.09),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.09,
      'max_cost_usd', 0.18,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'suno-generate-mashup'
  and c.max_cost_usd < 0.18;
