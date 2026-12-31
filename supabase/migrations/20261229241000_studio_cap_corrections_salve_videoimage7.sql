-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-from-image n°7).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150899–150910, lignes de
-- matrice relues. Douze modèles au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun statut
-- modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   magi-2 i2v/référence : 4–30 s, 540p–1080p ; midjourney-video : 480p/720p ;
--   minimax-h3 i2v/référence : 5–15 s (spicy : 3–15 s), résolutions selon variante.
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
  ('magi-2-image-to-video', 0.12::numeric, 2.4::numeric),
  ('magi-2-reference-to-video', 0.12, 2.4),
  ('midjourney-video', 0.36, 0.73),
  ('minimax-h3-image-to-video', 0.5, 2.1),
  ('minimax-h3-image-to-video-spicy', 0.174, 2.415),
  ('minimax-h3-max-image-to-video', 0.25, 3.12),
  ('minimax-h3-max-spicy-image-to-video', 0.287, 1.38),
  ('minimax-h3-max-spicy-reference-to-video', 0.287, 1.38),
  ('minimax-h3-max-turbo-image-to-video', 0.125, 1.56),
  ('minimax-h3-max-turbo-spicy-image-to-video', 0.144, 0.69),
  ('minimax-h3-open-image-to-video', 0.26, 1.56),
  ('minimax-h3-reference-to-video', 0.5, 2.1)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
