-- Corrections de plafonds de coût sur mesures réelles (audit devis gratuit, 30 déc. 2026, salve `other` n°4).
-- Même classe de défaut que les salves n°1-n°3 : plafonds historiques limités à la configuration minimale.
-- Plafond relevé au maximum mesuré sur la matrice déclarée ; crédits alignés sur le minimum mesuré ; aucun statut modifié.

-- seedance-2.6-flash-spicy-first-last-frame : 0.368 USD (min) -> 11.04 USD (max mesuré) ; ancien plafond 0.92 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 11.04,
    credits = ugc_private.studio_credits_for_margin(0.368),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.368,
      'max_cost_usd', 11.04,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'seedance-2.6-flash-spicy-first-last-frame'
  and c.max_cost_usd < 11.04;

-- seedance-2.6-flash-spicy-image-to-video : 0.368 USD (min) -> 11.04 USD (max mesuré) ; ancien plafond 0.92 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 11.04,
    credits = ugc_private.studio_credits_for_margin(0.368),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.368,
      'max_cost_usd', 11.04,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'seedance-2.6-flash-spicy-image-to-video'
  and c.max_cost_usd < 11.04;

-- seedance-2.6-flash-spicy-reference-to-video : 0.368 USD (min) -> 11.04 USD (max mesuré) ; ancien plafond 0.92 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 11.04,
    credits = ugc_private.studio_credits_for_margin(0.368),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.368,
      'max_cost_usd', 11.04,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'seedance-2.6-flash-spicy-reference-to-video'
  and c.max_cost_usd < 11.04;

-- seedance-2.6-flash-spicy-text-to-video : 0.368 USD (min) -> 11.04 USD (max mesuré) ; ancien plafond 0.92 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 11.04,
    credits = ugc_private.studio_credits_for_margin(0.368),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.368,
      'max_cost_usd', 11.04,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'seedance-2.6-flash-spicy-text-to-video'
  and c.max_cost_usd < 11.04;

-- seedance-2.6-flash-spicy-video-edit : 0.575 USD (min) -> 2.185 USD (max mesuré) ; ancien plafond 0.983 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 2.185,
    credits = ugc_private.studio_credits_for_margin(0.575),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.575,
      'max_cost_usd', 2.185,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'seedance-2.6-flash-spicy-video-edit'
  and c.max_cost_usd < 2.185;

-- seedance-2.6-flash-spicy-video-extend : 0.517 USD (min) -> 10.925 USD (max mesuré) ; ancien plafond 0.983 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 10.925,
    credits = ugc_private.studio_credits_for_margin(0.517),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.517,
      'max_cost_usd', 10.925,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'seedance-2.6-flash-spicy-video-extend'
  and c.max_cost_usd < 10.925;

-- seedance-2.6-flash-text-to-video : 0.288 USD (min) -> 8.64 USD (max mesuré) ; ancien plafond 0.8 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 8.64,
    credits = ugc_private.studio_credits_for_margin(0.288),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.288,
      'max_cost_usd', 8.64,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'seedance-2.6-flash-text-to-video'
  and c.max_cost_usd < 8.64;

-- seedance-2.6-flash-video-edit : 0.45 USD (min) -> 1.71 USD (max mesuré) ; ancien plafond 0.855 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 1.71,
    credits = ugc_private.studio_credits_for_margin(0.45),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.45,
      'max_cost_usd', 1.71,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'seedance-2.6-flash-video-edit'
  and c.max_cost_usd < 1.71;

-- seedance-2.6-flash-video-extend : 0.405 USD (min) -> 8.55 USD (max mesuré) ; ancien plafond 0.855 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 8.55,
    credits = ugc_private.studio_credits_for_margin(0.405),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.405,
      'max_cost_usd', 8.55,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'seedance-2.6-flash-video-extend'
  and c.max_cost_usd < 8.55;

-- seedance-2.6-image-to-video : 1.368 USD (min) -> 41.04 USD (max mesuré) ; ancien plafond 1.9 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 41.04,
    credits = ugc_private.studio_credits_for_margin(1.368),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 1.368,
      'max_cost_usd', 41.04,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'seedance-2.6-image-to-video'
  and c.max_cost_usd < 41.04;

-- seedance-2.6-intl-first-last-frame : 1.368 USD (min) -> 41.04 USD (max mesuré) ; ancien plafond 1.9 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 41.04,
    credits = ugc_private.studio_credits_for_margin(1.368),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 1.368,
      'max_cost_usd', 41.04,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'seedance-2.6-intl-first-last-frame'
  and c.max_cost_usd < 41.04;

-- seedance-2.6-intl-image-to-video : 1.368 USD (min) -> 41.04 USD (max mesuré) ; ancien plafond 1.9 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 41.04,
    credits = ugc_private.studio_credits_for_margin(1.368),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 1.368,
      'max_cost_usd', 41.04,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'seedance-2.6-intl-image-to-video'
  and c.max_cost_usd < 41.04;
