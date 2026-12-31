-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-generation n°9).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150627–150638, lignes de
-- matrice relues. Neuf modèles au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun statut
-- modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   seedance-v1.5-pro-fast : 4–12 s, 720p/1080p ; veo3.1 : 8 s, 720p/1080p/4k
--   (4k-video : configuration unique) ; vidu-q2 : 2–8 s, 720p/1080p ;
--   vidu-v2.0 : 4 s, 1080p ; wan2.1 : 5/10 s, 480p/720p.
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
  ('seedance-v1.5-pro-t2v-fast', 0.208::numeric, 0.936::numeric),
  ('veo3.1-4k-video', 0.78, 0.78),
  ('veo3.1-fast-text-to-video', 0.6, 1.8),
  ('veo3.1-lite-text-to-video', 0.3, 1.5),
  ('veo3.1-text-to-video', 2.5, 3.7),
  ('vidu-q2-pro-text-to-video', 0.125, 0.8),
  ('vidu-q2-turbo-text-to-video', 0.06, 0.4),
  ('vidu-v2.0-t2v', 0.6, 0.6),
  ('wan2.1-text-to-video', 0.3, 0.9)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
