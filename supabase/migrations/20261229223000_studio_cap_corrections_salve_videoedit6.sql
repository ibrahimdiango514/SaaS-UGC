-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-editing n°6).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150238–150249, lignes de
-- matrice relues (durées 4–30 s, résolutions fixes 480p/1080p/4k selon modèle).
-- Douze modèles seedance au-dessus du plafond historique : plafond relevé au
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
  ('seedance-2.5-intl-video-extend-1080p', 5.47::numeric, 21.272::numeric),
  ('seedance-2.5-intl-video-extend-480p', 1.095, 4.255),
  ('seedance-2.5-intl-video-extend-4k', 10.94, 42.542),
  ('seedance-2.5-spicy-motion-control', 2.544, 8.865),
  ('seedance-2.5-spicy-video-edit', 1.095, 42.542),
  ('seedance-2.5-spicy-video-edit-1080p', 5.47, 21.272),
  ('seedance-2.5-spicy-video-edit-480p', 1.095, 4.255),
  ('seedance-2.5-spicy-video-edit-4k', 10.94, 42.542),
  ('seedance-2.5-spicy-video-extend', 1.095, 42.542),
  ('seedance-2.5-spicy-video-extend-1080p', 5.47, 21.272),
  ('seedance-2.5-spicy-video-extend-480p', 1.095, 4.255),
  ('seedance-2.5-spicy-video-extend-4k', 10.94, 42.542)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
