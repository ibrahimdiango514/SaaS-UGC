-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-editing n°7).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150278–150289, lignes de
-- matrice relues (durées 4–30 s, résolutions fixes selon modèle). Huit modèles
-- au-dessus du plafond historique : plafond relevé au maximum mesuré, crédits
-- statiques alignés sur le minimum mesuré, aucun statut modifié ; débit dynamique
-- inchangé (marge 50 % sur le coût estimé, vérifié au maximum par modèle).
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
  ('seedance-2.5-video-edit-1080p', 4.973::numeric, 19.338::numeric),
  ('seedance-2.5-video-edit-480p', 0.995, 3.868),
  ('seedance-2.5-video-edit-4k', 9.945, 38.675),
  ('seedance-2.5-video-extend-1080p', 4.973, 19.338),
  ('seedance-2.5-video-extend-480p', 0.995, 3.868),
  ('seedance-2.5-video-extend-4k', 9.945, 38.675),
  ('topaz-upscale-video-creative', 3.5, 3.5),
  ('topaz-upscale-video-generative', 1.82, 1.82)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
