-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-generation n°2).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150365–150376, lignes de
-- matrice relues (durées/résolutions ci-dessous). Dix modèles au-dessus du plafond
-- historique : plafond relevé au maximum mesuré, crédits statiques alignés sur le
-- minimum mesuré, aucun statut modifié ; débit dynamique inchangé (marge 50 % sur le
-- coût estimé, vérifié au maximum par modèle).
--   flux-3-text-to-video : 720p/1080p, 5–20 s ; flux-3-text-to-video-draft : 5–20 s ;
--   gemini-omni-flash-1-1 : 4/6/8/10 s, 720p–4k ; gemini-omni-flash-1-2 : 3–15 s, 360p–4k ;
--   gemini-omni-text-to-video : 4/6/8/10 s, 360p–4k ; grok-imagine-extend : 480p/720p ;
--   grok-imagine-text-to-video : 6–30 s, 480p/720p ; grok-1.5-lite : 1–15 s, 480p–1080p ;
--   grok-1.5 : 1–15 s, 480p–1080p ; happy-horse-1 : 3–15 s, 720p/1080p.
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
  ('flux-3-text-to-video', 1.25::numeric, 8.4::numeric),
  ('flux-3-text-to-video-draft', 0.45, 1.8),
  ('gemini-omni-flash-1-1-text-to-video', 0.4, 3),
  ('gemini-omni-flash-1-2-text-to-video', 0.069, 3.15),
  ('gemini-omni-text-to-video', 0.16, 3.9),
  ('grok-imagine-extend', 0.15, 0.3),
  ('grok-imagine-text-to-video', 0.15, 1.5),
  ('grok-imagine-video-1-5-lite-text-to-video', 0.02, 0.938),
  ('grok-imagine-video-1-5-text-to-video', 0.08, 3.75),
  ('happy-horse-1-text-to-video', 0.54, 5.4)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
