-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-generation n°5).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150474–150485, lignes de
-- matrice relues. Neuf modèles au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun statut
-- modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   ltx-2.5 : 5–20 s, 720p/1080p/2k/4k ; magi-2 : 4–30 s, 540p/720p/1080p ;
--   variantes minimax-h3 : 5–15 s (résolutions selon modèle) ;
--   hailuo standard : 6/10 s ; openai-sora : 480p/720p/1080p.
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
  ('ltx-2.5-text-to-video', 0.65::numeric, 8.58::numeric),
  ('magi-2-text-to-video', 0.12, 2.4),
  ('minimax-h3-max-spicy-text-to-video', 0.287, 1.38),
  ('minimax-h3-max-text-to-video', 0.25, 3.12),
  ('minimax-h3-max-turbo-spicy-text-to-video', 0.144, 0.69),
  ('minimax-h3-text-to-video', 0.5, 2.1),
  ('minimax-hailuo-02-standard-t2v', 0.3, 0.5),
  ('minimax-hailuo-2.3-standard-t2v', 0.84, 1.4),
  ('openai-sora', 0.3, 1.8)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
