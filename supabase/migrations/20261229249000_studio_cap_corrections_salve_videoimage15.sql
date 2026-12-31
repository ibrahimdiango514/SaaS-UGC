-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-from-image n°15).
-- Source des coûts : réponses `estimate-cost` pg_net ids 151229–151240, lignes de
-- matrice relues. Neuf modèles au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun statut
-- modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   Directs OK (sans correction) : veo3-fast-image-to-video (0,6), veo3-image-to-video (2,5).
--   `veo-4-image-to-video` : PROVIDER_REQUEST_FAILED 26/26 (audit id 151237,
--   retry espacé id 151247 idem, aucun coût mesuré) → échec réel au registre, hors migration.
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
  ('seedance-2.5-spicy-omni-reference-1080p', 3.74::numeric, 28.05::numeric),
  ('seedance-2.5-spicy-omni-reference-480p', 0.748, 5.61),
  ('seedance-2.5-spicy-omni-reference-4k', 7.48, 56.1),
  ('seedance-lite-i2v', 0.1, 1),
  ('seedance-lite-reference-video', 0.06, 0.48),
  ('seedance-pro-i2v', 0.18, 1.24),
  ('seedance-pro-i2v-fast', 0.04, 0.72),
  ('seedance-v1.5-pro-i2v-fast', 0.208, 0.936),
  ('veo3.1-fast-image-to-video', 0.6, 1.8)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
