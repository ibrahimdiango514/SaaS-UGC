-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-from-image n°8).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150939–150950, lignes de
-- matrice relues. Neuf modèles au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun statut
-- modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   hailuo standard/fast : 6/10 s ; motion-controls : 5/10 s, 480p/720p ;
--   sora-2 i2v : 4–20 s ; pixverse-v6 i2v : 1–15 s, 360p–1080p ;
--   pixverse-v7 i2v : 3–60 s, 480p–2k (232 lignes).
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
  ('minimax-hailuo-02-standard-i2v', 0.15::numeric, 0.5::numeric),
  ('minimax-hailuo-2.3-fast', 0.24, 0.48),
  ('minimax-hailuo-2.3-standard-i2v', 0.84, 1.4),
  ('motion-controls', 0.3, 0.9),
  ('openai-sora-2-image-to-video', 0.4, 2),
  ('openai-sora-2-pro-image-to-video', 1.2, 10),
  ('pixverse-v6-i2v', 0.033, 1.755),
  ('pixverse-v6-max-image-to-video', 0.027, 1.47),
  ('pixverse-v7-image-to-video', 0.12, 18)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
