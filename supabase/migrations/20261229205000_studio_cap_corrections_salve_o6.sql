-- Corrections de plafonds de coût sur mesures réelles (audit devis gratuit, 30 déc. 2026, salve `other` n°6).
-- Même classe de défaut que les salves n°1-n°5 : plafonds historiques limités à la configuration minimale.
-- Plafond relevé au maximum mesuré sur la matrice déclarée ; crédits alignés sur le minimum mesuré ; aucun statut modifié.

-- seedance-2.6-video-edit : 2.07 USD (min) -> 8.28 USD (max mesuré) ; ancien plafond 2.07 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 8.28,
    credits = ugc_private.studio_credits_for_margin(2.07),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 2.07,
      'max_cost_usd', 8.28,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'seedance-2.6-video-edit'
  and c.max_cost_usd < 8.28;

-- seedance-2.6-video-extend : 1.863 USD (min) -> 41.4 USD (max mesuré) ; ancien plafond 2.07 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 41.4,
    credits = ugc_private.studio_credits_for_margin(1.863),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 1.863,
      'max_cost_usd', 41.4,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'seedance-2.6-video-extend'
  and c.max_cost_usd < 41.4;

-- vidu-q3-pro-spicy-first-last-frames : 0.0575 USD (min) -> 2.944 USD (max mesuré) ; ancien plafond 0.8625 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 2.944,
    credits = ugc_private.studio_credits_for_margin(0.0575),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.0575,
      'max_cost_usd', 2.944,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'vidu-q3-pro-spicy-first-last-frames'
  and c.max_cost_usd < 2.944;

-- vidu-q3-pro-spicy-image-to-video : 0.0575 USD (min) -> 2.944 USD (max mesuré) ; ancien plafond 0.8625 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 2.944,
    credits = ugc_private.studio_credits_for_margin(0.0575),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.0575,
      'max_cost_usd', 2.944,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'vidu-q3-pro-spicy-image-to-video'
  and c.max_cost_usd < 2.944;

-- vidu-q3-pro-spicy-text-to-video : 0.0575 USD (min) -> 2.944 USD (max mesuré) ; ancien plafond 0.8625 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 2.944,
    credits = ugc_private.studio_credits_for_margin(0.0575),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.0575,
      'max_cost_usd', 2.944,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'vidu-q3-pro-spicy-text-to-video'
  and c.max_cost_usd < 2.944;

-- vidu-q3-turbo-spicy-first-last-frames : 0.0403 USD (min) -> 1.472 USD (max mesuré) ; ancien plafond 0.345 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 1.472,
    credits = ugc_private.studio_credits_for_margin(0.0403),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.0403,
      'max_cost_usd', 1.472,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'vidu-q3-turbo-spicy-first-last-frames'
  and c.max_cost_usd < 1.472;

-- vidu-q3-turbo-spicy-image-to-video : 0.0403 USD (min) -> 1.472 USD (max mesuré) ; ancien plafond 0.345 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 1.472,
    credits = ugc_private.studio_credits_for_margin(0.0403),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.0403,
      'max_cost_usd', 1.472,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'vidu-q3-turbo-spicy-image-to-video'
  and c.max_cost_usd < 1.472;

-- vidu-q3-turbo-spicy-text-to-video : 0.0403 USD (min) -> 1.472 USD (max mesuré) ; ancien plafond 0.345 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 1.472,
    credits = ugc_private.studio_credits_for_margin(0.0403),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.0403,
      'max_cost_usd', 1.472,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'vidu-q3-turbo-spicy-text-to-video'
  and c.max_cost_usd < 1.472;

-- vidu-q4-spicy-image-to-video : 0.1552 USD (min) -> 7.176 USD (max mesuré) ; ancien plafond 0.5462 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 7.176,
    credits = ugc_private.studio_credits_for_margin(0.1552),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.1552,
      'max_cost_usd', 7.176,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'vidu-q4-spicy-image-to-video'
  and c.max_cost_usd < 7.176;

-- vidu-q4-spicy-reference-to-video : 0.1552 USD (min) -> 7.176 USD (max mesuré) ; ancien plafond 0.5462 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 7.176,
    credits = ugc_private.studio_credits_for_margin(0.1552),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.1552,
      'max_cost_usd', 7.176,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'vidu-q4-spicy-reference-to-video'
  and c.max_cost_usd < 7.176;
