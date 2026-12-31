-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-from-image n°10).
-- Source des coûts : réponses `estimate-cost` pg_net ids 151009–151020, lignes de
-- matrice relues. Douze modèles au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun statut
-- modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   seedance-2 omni/spicy/vip i2v et première-dernière frame : 4–15 s,
--   résolutions fixes ou 720p/1080p/4k selon variante.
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
  ('seedance-2-omni-reference-no-video', 1::numeric, 3.75::numeric),
  ('seedance-2-omni-reference-no-video-fast', 0.6, 2.25),
  ('seedance-2-spicy-image-to-video', 1.2, 20.25),
  ('seedance-2-spicy-image-to-video-fast', 0.84, 14.175),
  ('seedance-2-spicy-omni-reference', 1.2, 20.25),
  ('seedance-2-vip-first-last-frame', 1.2, 20.25),
  ('seedance-2-vip-first-last-frame-1080p', 2.7, 10.125),
  ('seedance-2-vip-first-last-frame-4k', 5.4, 20.25),
  ('seedance-2-vip-first-last-frame-fast', 0.84, 3.15),
  ('seedance-2-vip-image-to-video', 1.2, 20.25),
  ('seedance-2-vip-image-to-video-1080p', 2.7, 10.125),
  ('seedance-2-vip-image-to-video-4k', 5.4, 20.25)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
