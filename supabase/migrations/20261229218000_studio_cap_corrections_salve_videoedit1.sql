-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-editing n°1).
-- Source des coûts : réponses `estimate-cost` pg_net ids 148139–148150, lignes de
-- matrice relues une à une (résolution/durée incluses). Sept modèles ont une
-- configuration déclarée au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits alignés sur le minimum mesuré, aucun statut modifié.
-- Détail mesuré : ai-dance-effects 480p 0.25 / 720p 0.5 USD ; ai-video-upscaler
-- 720p→4k 0.05→0.2 USD ; gemini-omni-flash-1-1-edit 360p→4k 0.24→2.4 USD ;
-- gemini-omni-flash-1-2-extend durées 3–10 s, 0.15→0.5 USD.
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
  ('ai-dance-effects', 0.25::numeric, 0.5::numeric),
  ('ai-video-face-swap', 0.47, 0.47),
  ('ai-video-upscaler', 0.05, 0.2),
  ('ai-video-upscaler-pro', 0.1, 0.25),
  ('autocrop', 0.1, 0.1),
  ('gemini-omni-flash-1-1-edit', 0.24, 2.4),
  ('gemini-omni-flash-1-2-extend', 0.15, 0.5)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
