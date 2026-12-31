-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-from-image n°2).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150710–150721, lignes de
-- matrice relues. Douze modèles au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun statut
-- modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   gemini-omni flash/image : durées/résolutions selon modèle (360p–4k) ;
--   grok-imagine i2v : 6–30 s, 480p/720p ; grok-1.5 i2v : 1–15 s, 480p–1080p ;
--   happy-horse i2v : 3–15 s, 720p/1080p.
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
  ('gemini-omni-flash-1-1-image-to-video', 0.4::numeric, 3::numeric),
  ('gemini-omni-flash-1-1-reference-to-video', 0.14, 4.8),
  ('gemini-omni-flash-1-2-image-to-video', 0.069, 3.15),
  ('gemini-omni-flash-1-2-reference-to-video', 0.069, 3.15),
  ('gemini-omni-image-to-video', 0.16, 3.9),
  ('grok-imagine-image-to-video', 0.15, 1.5),
  ('grok-imagine-video-1-5-image-to-video', 0.08, 3.75),
  ('grok-imagine-video-1-5-lite-image-to-video', 0.02, 0.938),
  ('grok-imagine-video-1-5-preview', 0.08, 2.1),
  ('grok-imagine-video-1-5-reference-to-video', 0.08, 2.1),
  ('happy-horse-1-image-to-video', 0.54, 5.4),
  ('happy-horse-1-image-to-video-1080p', 1.08, 5.4)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
