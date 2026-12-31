-- Correction de plafond sur mesure (audit devis gratuit, 30 déc. 2026, salve text-assistant n°1).
-- company-enrich : ligne de base mesurée à 0.10 USD, au-dessus du plafond historique
-- de 0.03 USD. Plafond relevé au coût mesuré ; crédits alignés sur ce même coût
-- (formule unique en base) ; aucun statut modifié.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 0.1,
    credits = ugc_private.studio_credits_for_margin(0.1),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.1,
      'max_cost_usd', 0.1,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'company-enrich'
  and c.max_cost_usd < 0.1;
