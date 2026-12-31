-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-from-image n°9).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150971–150982, lignes de
-- matrice relues. Douze modèles au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun statut
-- modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   pixverse-v7-référence : 3–60 s, 480p–2k (232 lignes) ; runway : 5/8 s ou unique ;
--   seedance-2 first/last/i2v : 4–15 s (mini : 480p/720p) ; omni-reference-480p : 8–15 s.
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
  ('pixverse-v7-reference-to-video', 0.12::numeric, 18::numeric),
  ('runway-act-two-i2v', 0.3, 0.3),
  ('runway-image-to-video', 0.15, 0.25),
  ('seedance-2-first-last-frame', 1, 3.75),
  ('seedance-2-first-last-frame-fast', 0.6, 2.25),
  ('seedance-2-i2v', 0.6, 2.25),
  ('seedance-2-i2v-480p', 0.48, 1.8),
  ('seedance-2-image-to-video', 1, 3.75),
  ('seedance-2-image-to-video-fast', 0.6, 2.25),
  ('seedance-2-mini-image-to-video', 0.32, 2.25),
  ('seedance-2-mini-spicy-image-to-video', 0.32, 2.25),
  ('seedance-2-omni-reference-480p', 1.44, 2.7)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
