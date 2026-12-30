-- Corrections de plafonds de coût sur mesures réelles (audit devis gratuit, 30 déc. 2026, salve `other` n°5).
-- Même classe de défaut que les salves n°1-n°4 : plafonds historiques limités à la configuration minimale.
-- Plafond relevé au maximum mesuré sur la matrice déclarée ; crédits alignés sur le minimum mesuré ; aucun statut modifié.
-- seedance-2.6-spicy-video-edit : aucune ligne sous l'ancien plafond ; min retenu = plus petite ligne mesurée.

-- seedance-2.6-intl-reference-to-video : 1.368 USD (min) -> 41.04 USD (max mesuré) ; ancien plafond 1.9 USD.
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
  and m.provider_model_id = 'seedance-2.6-intl-reference-to-video'
  and c.max_cost_usd < 41.04;

-- seedance-2.6-intl-text-to-video : 1.368 USD (min) -> 41.04 USD (max mesuré) ; ancien plafond 1.9 USD.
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
  and m.provider_model_id = 'seedance-2.6-intl-text-to-video'
  and c.max_cost_usd < 41.04;

-- seedance-2.6-intl-video-edit : 2.07 USD (min) -> 8.28 USD (max mesuré) ; ancien plafond 2.07 USD.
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
  and m.provider_model_id = 'seedance-2.6-intl-video-edit'
  and c.max_cost_usd < 8.28;

-- seedance-2.6-intl-video-extend : 1.863 USD (min) -> 41.4 USD (max mesuré) ; ancien plafond 2.07 USD.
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
  and m.provider_model_id = 'seedance-2.6-intl-video-extend'
  and c.max_cost_usd < 41.4;

-- seedance-2.6-reference-to-video : 1.368 USD (min) -> 41.04 USD (max mesuré) ; ancien plafond 1.9 USD.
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
  and m.provider_model_id = 'seedance-2.6-reference-to-video'
  and c.max_cost_usd < 41.04;

-- seedance-2.6-spicy-first-last-frame : 1.748 USD (min) -> 52.44 USD (max mesuré) ; ancien plafond 2.185 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 52.44,
    credits = ugc_private.studio_credits_for_margin(1.748),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 1.748,
      'max_cost_usd', 52.44,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'seedance-2.6-spicy-first-last-frame'
  and c.max_cost_usd < 52.44;

-- seedance-2.6-spicy-image-to-video : 1.748 USD (min) -> 52.44 USD (max mesuré) ; ancien plafond 2.185 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 52.44,
    credits = ugc_private.studio_credits_for_margin(1.748),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 1.748,
      'max_cost_usd', 52.44,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'seedance-2.6-spicy-image-to-video'
  and c.max_cost_usd < 52.44;

-- seedance-2.6-spicy-reference-to-video : 1.748 USD (min) -> 52.44 USD (max mesuré) ; ancien plafond 2.185 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 52.44,
    credits = ugc_private.studio_credits_for_margin(1.748),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 1.748,
      'max_cost_usd', 52.44,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'seedance-2.6-spicy-reference-to-video'
  and c.max_cost_usd < 52.44;

-- seedance-2.6-spicy-text-to-video : 1.748 USD (min) -> 52.44 USD (max mesuré) ; ancien plafond 2.185 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 52.44,
    credits = ugc_private.studio_credits_for_margin(1.748),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 1.748,
      'max_cost_usd', 52.44,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'seedance-2.6-spicy-text-to-video'
  and c.max_cost_usd < 52.44;

-- seedance-2.6-spicy-video-edit : 2.645 USD (min) -> 10.58 USD (max mesuré) ; ancien plafond 2.38 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 10.58,
    credits = ugc_private.studio_credits_for_margin(2.645),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 2.645,
      'max_cost_usd', 10.58,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'seedance-2.6-spicy-video-edit'
  and c.max_cost_usd < 10.58;

-- seedance-2.6-spicy-video-extend : 2.38 USD (min) -> 52.9 USD (max mesuré) ; ancien plafond 2.38 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 52.9,
    credits = ugc_private.studio_credits_for_margin(2.38),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 2.38,
      'max_cost_usd', 52.9,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'seedance-2.6-spicy-video-extend'
  and c.max_cost_usd < 52.9;

-- seedance-2.6-text-to-video : 1.368 USD (min) -> 41.04 USD (max mesuré) ; ancien plafond 1.9 USD.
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
  and m.provider_model_id = 'seedance-2.6-text-to-video'
  and c.max_cost_usd < 41.04;
