-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-generation n°10, finale).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150659–150665, lignes de
-- matrice relues. Sept modèles au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun statut
-- modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   wan2.2-5b-fast : 480p/580p/720p ; wan2.2 : 5/8 s, 480p/720p ;
--   wan2.5 : 5/10 s, 480p–1080p ; wan2.5-fast : 5/10 s, 720p/1080p ;
--   wan2.6 : 5/10/15 s, 720p/1080p ; wan2.7 : 2–15 s, 720p/1080p ;
--   wan3.0-prime : 2–30 s, 480p/720p/1080p.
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
  ('wan2.2-5b-fast-t2v', 0.02::numeric, 0.04::numeric),
  ('wan2.2-text-to-video', 0.3, 0.9),
  ('wan2.5-text-to-video', 0.35, 1.9),
  ('wan2.5-text-to-video-fast', 0.44, 1.32),
  ('wan2.6-text-to-video', 0.65, 2.91),
  ('wan2.7-text-to-video', 0.26, 3),
  ('wan3.0-prime-text-to-video', 0.136, 8.4)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
