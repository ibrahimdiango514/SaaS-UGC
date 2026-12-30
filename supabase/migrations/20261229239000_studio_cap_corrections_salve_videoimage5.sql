-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-from-image n°5).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150827–150838, lignes de
-- matrice relues. Douze modèles au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun statut
-- modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   kling O1/V2.1/V2.5/V2.6 i2v : 5/10 s ; kling V3 turbo/V3.0 i2v : 3–15 s.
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
  ('kling-o1-standard-image-to-video', 0.5::numeric, 1::numeric),
  ('kling-o1-standard-reference-to-video', 0.5, 1),
  ('kling-v2.1-master-i2v', 1.2, 2.4),
  ('kling-v2.1-pro-i2v', 0.4, 0.8),
  ('kling-v2.1-standard-i2v', 0.225, 0.45),
  ('kling-v2.5-turbo-pro-i2v', 0.45, 0.9),
  ('kling-v2.5-turbo-std-i2v', 0.28, 0.56),
  ('kling-v2.6-pro-i2v', 0.9, 1.8),
  ('kling-v3-turbo-pro-image-to-video', 0.42, 2.1),
  ('kling-v3-turbo-standard-image-to-video', 0.336, 1.68),
  ('kling-v3.0-4k-image-to-video', 1.2, 6),
  ('kling-v3.0-omni-4k-image-to-video', 1.607, 8.035)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
