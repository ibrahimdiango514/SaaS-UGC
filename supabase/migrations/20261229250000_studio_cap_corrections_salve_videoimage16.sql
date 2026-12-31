-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-from-image n°16).
-- Source des coûts : réponses `estimate-cost` pg_net ids 151268–151279, lignes de
-- matrice relues. Dix modèles au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun statut
-- modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   Directs OK (sans correction) : video-effects (0,3), vidu-q1-reference (0,4).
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
  ('veo3.1-image-to-video', 2.5::numeric, 3.7::numeric),
  ('veo3.1-lite-image-to-video', 0.3, 1.5),
  ('veo3.1-reference-to-video', 0.6, 1.8),
  ('vfx', 0.3, 0.9),
  ('vidu-q2-pro-image-to-video', 0.125, 0.8),
  ('vidu-q2-pro-start-end-video', 0.04, 0.8),
  ('vidu-q2-turbo-image-to-video', 0.06, 0.4),
  ('vidu-q2-turbo-start-end-video', 0.06, 0.4),
  ('vidu-q3-pro-image-to-video', 0.05, 2.56),
  ('vidu-q3-turbo-image-to-video', 0.035, 1.28)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
