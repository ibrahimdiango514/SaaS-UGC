-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-from-image n°3).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150748–150759, lignes de
-- matrice relues. Douze modèles au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun statut
-- modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   happy-horse 1/1.1 i2v/référence : 3–15 s (720p/1080p selon variante) ;
--   happywan-image : 2–45 s, 480p–1080p ; happywan-prime-image : 2–45 s, 480p–4K.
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
  ('happy-horse-1-image-to-video-720p', 0.54::numeric, 2.7::numeric),
  ('happy-horse-1-reference-to-video', 0.63, 6.3),
  ('happy-horse-1-reference-to-video-1080p', 1.26, 6.3),
  ('happy-horse-1-reference-to-video-720p', 0.63, 3.15),
  ('happy-horse-1.1-image-to-video', 0.42, 2.7),
  ('happy-horse-1.1-image-to-video-1080p', 0.54, 2.7),
  ('happy-horse-1.1-image-to-video-720p', 0.42, 2.1),
  ('happy-horse-1.1-reference-to-video', 0.42, 2.7),
  ('happy-horse-1.1-reference-to-video-1080p', 0.54, 2.7),
  ('happy-horse-1.1-reference-to-video-720p', 0.42, 2.1),
  ('happywan-image-to-video', 0.1, 9),
  ('happywan-prime-image-to-video', 0.15, 24.75)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
