-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-editing n°2).
-- Source des coûts : réponses `estimate-cost` pg_net ids 148167–148178, lignes de
-- matrice relues (résolution/durée incluses). Six modèles ont une configuration
-- déclarée au-dessus du plafond historique : plafond relevé au maximum mesuré,
-- crédits alignés sur le minimum mesuré, aucun statut modifié.
-- Détail mesuré : happywan-prime-spicy-extend, 176 lignes (durées 2–45 s ×
-- 480p/720p/1080p/4K), 0.1725→28.4625 USD ; happy-horse-1-video-edit 720p/1080p
-- 1.05→2.1 USD ; gemini-omni-flash-1-2-video-edit 360p→4k 0.144→0.816 USD.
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
  ('gemini-omni-flash-1-2-video-edit', 0.144::numeric, 0.816::numeric),
  ('happy-horse-1-video-edit', 1.05, 2.1),
  ('happy-horse-1.1-video-edit', 0.7, 0.9),
  ('happywan-prime-spicy-extend', 0.1725, 28.4625),
  ('happywan-prime-spicy-video-edit', 0.4312, 3.1625),
  ('happywan-prime-video-edit', 0.375, 2.75)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
