-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-from-image n°18).
-- Salve de rattrapage : contrôle exhaustif par noms (catalogue vs registre) ayant
-- révélé 15 modèles jamais audités par dérive des curseurs d'offset des salves
-- VFI11–VFI17. Source des coûts : `estimate-cost` pg_net ids 151347–151358.
--   Directs OK : seedance-2-omni-reference, pixverse-v6-transition,
--   happywan-prime-reference-to-video, minimax-h3-reference-to-video-spicy,
--   wan3.0-spicy-reference-to-video, seedance-2-spicy-omni-reference-fast,
--   vidu-q2-reference ; après retry espacé 429 (ids 151368–151371, verts) :
--   seedance-2.5-omni-reference, minimax-h3-max-reference-to-video,
--   vidu-q4-reference-to-video, wan3.0-reference-to-video (coûts max déjà égaux
--   au plafond actuel). Un seul corrigé ci-dessous.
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
  ('wan3.0-image-to-video', 0.1::numeric, 6::numeric)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
