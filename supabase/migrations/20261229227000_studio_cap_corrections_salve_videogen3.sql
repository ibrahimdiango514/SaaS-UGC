-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-generation n°3).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150400–150411 (retry espacé
-- du seul modèle en 520 temporaire : id 150416), lignes de matrice relues. Dix modèles
-- au-dessus du plafond historique : plafond relevé au maximum mesuré, crédits
-- statiques alignés sur le minimum mesuré, aucun statut modifié ; débit dynamique
-- inchangé (marge 50 % sur le coût estimé, vérifié au maximum par modèle).
--   happywan-text-to-video : 2–45 s, 480p/720p/1080p ; kling-4.0-flash : 3–20 s, 720p ;
--   kling-4.0 : 3–30 s, 720p/1080p/4k ; kling-4.5 : 3–45 s, 480p/1080p ;
--   kling-o1 / v2.1-master / v2.5-turbo-pro / v2.6-pro : 5 et 10 s ;
--   kling-v3-turbo-pro et -standard : 3–15 s.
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
  ('happywan-text-to-video', 0.1::numeric, 9::numeric),
  ('kling-4.0-flash-text-to-video', 0.282, 1.88),
  ('kling-4.0-text-to-video', 0.471, 16.47),
  ('kling-4.5-text-to-video', 0.198, 11.07),
  ('kling-o1-text-to-video', 0.72, 1.44),
  ('kling-v2.1-master-t2v', 1.2, 2.4),
  ('kling-v2.5-turbo-pro-t2v', 0.45, 0.9),
  ('kling-v2.6-pro-t2v', 0.9, 1.8),
  ('kling-v3-turbo-pro-text-to-video', 0.42, 2.1),
  ('kling-v3-turbo-standard-text-to-video', 0.336, 1.68)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
