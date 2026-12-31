-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-from-image n°4).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150784–150795, lignes de
-- matrice relues. Dix modèles au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun statut
-- modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   happywan prime-spicy : 2–45 s, 480p–4K (176 lignes) ; happywan/spicy : 2–45 s, 480p–1080p ;
--   kling-4.0-flash keyframe/référence : 3–20 s, 720p ; kling-4.0-keyframe : 3–30 s, 720p–4k ;
--   kling-4.5-i2v : 3–45 s, 480p/1080p ; kling-o1-i2v : 5/10 s.
--   kling-o1-reference-to-video : aucun coût mesuré (voir registre, retry séparé).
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
  ('happywan-prime-spicy-image-to-video', 0.1725::numeric, 28.4625::numeric),
  ('happywan-prime-spicy-reference-to-video', 0.1725, 28.4625),
  ('happywan-reference-to-video', 0.1, 9),
  ('happywan-spicy-image-to-video', 0.115, 10.35),
  ('happywan-spicy-reference-to-video', 0.115, 10.35),
  ('kling-4.0-flash-keyframe-to-video', 0.282, 1.88),
  ('kling-4.0-flash-reference-to-video', 0.282, 1.88),
  ('kling-4.0-keyframe-to-video', 0.471, 16.47),
  ('kling-4.5-image-to-video', 0.198, 11.07),
  ('kling-o1-image-to-video', 0.72, 1.44)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
