-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-from-image n°6).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150864–150875, lignes de
-- matrice relues. Dix modèles au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun statut
-- modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   kling-v3.0 i2v : 3–15 s ; ltx-2-19b/2.3 : 5–20 s, 480p–1080p ;
--   ltx-2-fast/2.5-fast : 6–20 s (paliers pairs) ; ltx-2-pro : 6/8/10 s ;
--   ltx-2.5 : 5–20 s, 720p–4k.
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
  ('kling-v3.0-omni-pro-image-to-video', 0.336::numeric, 1.68::numeric),
  ('kling-v3.0-omni-standard-image-to-video', 0.252, 1.26),
  ('kling-v3.0-pro-image-to-video', 0.48, 2.4),
  ('kling-v3.0-standard-image-to-video', 0.36, 1.8),
  ('ltx-2-19b-image-to-video', 0.078, 0.624),
  ('ltx-2-fast-image-to-video', 0.31, 1),
  ('ltx-2-pro-image-to-video', 0.46, 0.78),
  ('ltx-2.3-image-to-video', 0.65, 5.2),
  ('ltx-2.5-fast-image-to-video', 0.54, 3.8),
  ('ltx-2.5-image-to-video', 0.65, 8.58)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
