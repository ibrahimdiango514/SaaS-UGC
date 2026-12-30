-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-editing n°8).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150309–150317, lignes de
-- matrice relues. Cinq modèles au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun statut
-- modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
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
  ('topaz-upscale-video-precision', 0.42::numeric, 0.42::numeric),
  ('topaz-video-upscale', 0.4, 0.4),
  ('video-background-remover', 0.05, 0.05),
  ('volcengine-video-to-video-lip-sync', 0.3, 0.3),
  ('wan2.2-edit-video', 0.3, 0.6)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
