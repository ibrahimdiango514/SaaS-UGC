-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-generation n°6).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150506–150517, lignes de
-- matrice relues. Onze modèles au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun statut
-- modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   sora-2-pro-storyboard : 10/15/25 s ; sora-2-pro : 4–20 s, 720p/1080p ;
--   sora-2 : 4–20 s ; pixverse-v7 : 3–60 s, 480p/720p/1080p/2k (232 lignes) ;
--   runway : 5/8 s, 720p/1080p ; seedance-2-mini* : 4–15 s, 480p/720p ;
--   seedance-2-spicy* : 4–15 s, 720p/1080p/4k ; seedance-2-t2v : 5/10/15 s, 480p/720p.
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
  ('openai-sora-2-pro-storyboard', 1.5::numeric, 4::numeric),
  ('openai-sora-2-pro-text-to-video', 1.2, 10),
  ('openai-sora-2-text-to-video', 0.4, 2),
  ('pixverse-v7-text-to-video', 0.12, 18),
  ('runway-text-to-video', 0.15, 0.25),
  ('seedance-2-mini-spicy-omni-reference', 0.32, 2.25),
  ('seedance-2-mini-spicy-text-to-video', 0.32, 2.25),
  ('seedance-2-mini-text-to-video', 0.32, 2.25),
  ('seedance-2-spicy-text-to-video', 1.2, 20.25),
  ('seedance-2-spicy-text-to-video-fast', 0.84, 14.175),
  ('seedance-2-t2v', 0.6, 2.25)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
