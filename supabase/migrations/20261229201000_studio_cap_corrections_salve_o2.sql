-- Corrections de plafonds de coût sur mesures réelles (audit devis gratuit, 30 déc. 2026, salve `other` n°2).
-- Même classe de défaut que la salve n°1 : plafonds historiques limités à la configuration minimale.
-- Plafond relevé au maximum mesuré sur la matrice durations x resolutions ; crédits alignés sur le
-- minimum mesuré (formule unique `studio_credits_for_margin`) ; aucun statut modifié.

-- magi-2.5-reference-to-video : 0.4 USD (min) -> 3 USD (max mesuré) ; ancien plafond 0.5 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 3,
    credits = ugc_private.studio_credits_for_margin(0.4),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.4,
      'max_cost_usd', 3,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'magi-2.5-reference-to-video'
  and c.max_cost_usd < 3;

-- magi-2.5-text-to-video : 0.4 USD (min) -> 3 USD (max mesuré) ; ancien plafond 0.5 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 3,
    credits = ugc_private.studio_credits_for_margin(0.4),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.4,
      'max_cost_usd', 3,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'magi-2.5-text-to-video'
  and c.max_cost_usd < 3;

-- muse-video-2-image-to-video : 0.36 USD (min) -> 2.7 USD (max mesuré) ; ancien plafond 0.45 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 2.7,
    credits = ugc_private.studio_credits_for_margin(0.36),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.36,
      'max_cost_usd', 2.7,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'muse-video-2-image-to-video'
  and c.max_cost_usd < 2.7;

-- muse-video-2-reference-to-video : 0.36 USD (min) -> 2.7 USD (max mesuré) ; ancien plafond 0.45 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 2.7,
    credits = ugc_private.studio_credits_for_margin(0.36),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.36,
      'max_cost_usd', 2.7,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'muse-video-2-reference-to-video'
  and c.max_cost_usd < 2.7;

-- muse-video-2-reference-to-video-cheap : 0.18 USD (min) -> 1.35 USD (max mesuré) ; ancien plafond 0.225 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 1.35,
    credits = ugc_private.studio_credits_for_margin(0.18),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.18,
      'max_cost_usd', 1.35,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'muse-video-2-reference-to-video-cheap'
  and c.max_cost_usd < 1.35;

-- muse-video-2-text-to-video : 0.36 USD (min) -> 2.7 USD (max mesuré) ; ancien plafond 0.45 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 2.7,
    credits = ugc_private.studio_credits_for_margin(0.36),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.36,
      'max_cost_usd', 2.7,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'muse-video-2-text-to-video'
  and c.max_cost_usd < 2.7;

-- muse-video-2-text-to-video-cheap : 0.18 USD (min) -> 1.35 USD (max mesuré) ; ancien plafond 0.225 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 1.35,
    credits = ugc_private.studio_credits_for_margin(0.18),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.18,
      'max_cost_usd', 1.35,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'muse-video-2-text-to-video-cheap'
  and c.max_cost_usd < 1.35;

-- muse-video-2-video-extend : 0.36 USD (min) -> 2.7 USD (max mesuré) ; ancien plafond 0.45 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 2.7,
    credits = ugc_private.studio_credits_for_margin(0.36),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.36,
      'max_cost_usd', 2.7,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'muse-video-2-video-extend'
  and c.max_cost_usd < 2.7;
