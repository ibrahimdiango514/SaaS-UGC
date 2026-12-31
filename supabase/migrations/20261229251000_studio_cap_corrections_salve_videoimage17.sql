-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-from-image n°17).
-- Source des coûts : réponses `estimate-cost` pg_net ids 151303–151315, lignes de
-- matrice relues. Douze modèles au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun statut
-- modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   `wan2.7-reference-to-video` : PROVIDER_REQUEST_FAILED 18/18 (audit id 151315,
--   retry espacé id 151323 idem, aucun coût mesuré) → échec réel au registre, hors migration.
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
  ('vidu-q4-image-to-video', 0.135::numeric, 6.24::numeric),
  ('vidu-v2.0-i2v', 0.3, 0.6),
  ('wan2.1-image-to-video', 0.3, 0.9),
  ('wan2.1-reference-video', 0.4, 1),
  ('wan2.2-image-to-video', 0.3, 0.9),
  ('wan2.2-spicy-image-to-video', 0.2, 0.63),
  ('wan2.5-image-to-video', 0.35, 1.9),
  ('wan2.5-image-to-video-fast', 0.44, 1.32),
  ('wan2.6-image-to-video', 0.65, 2.91),
  ('wan2.6-image-to-video-spicy', 1, 4.5),
  ('wan2.7-image-to-video', 0.26, 3),
  ('wan2.7-image-to-video-spicy', 1, 4.5)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
