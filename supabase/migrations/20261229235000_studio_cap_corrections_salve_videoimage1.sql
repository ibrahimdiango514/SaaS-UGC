-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-from-image n°1).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150684–150695, lignes de
-- matrice relues. Trois modèles au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun statut
-- modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   ai-video-effects : 5/10 s, 480p/720p ; flux-3 i2v/start-end : 5–20 s, 720p/1080p.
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
  ('ai-video-effects', 0.3::numeric, 0.9::numeric),
  ('flux-3-image-to-video', 1.25, 8.4),
  ('flux-3-start-end-to-video', 1.25, 8.4)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
