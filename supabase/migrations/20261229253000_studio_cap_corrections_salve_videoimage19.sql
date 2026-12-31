-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-from-image n°19).
-- Salve de rattrapage (voir n°18) : source des coûts `estimate-cost` pg_net
-- ids 151384–151386, lignes de matrice relues. Trois modèles au-dessus du plafond
-- historique : plafond relevé au maximum mesuré, crédits statiques alignés sur le
-- minimum mesuré, aucun statut modifié ; débit dynamique inchangé (marge 50 %
-- sur le coût estimé, vérifié au max).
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
  ('wan3.0-prime-image-to-video', 0.136::numeric, 8.4::numeric),
  ('wan3.0-prime-reference-to-video', 0.136, 8.4),
  ('wan3.0-spicy-image-to-video', 0.11, 6.6)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
