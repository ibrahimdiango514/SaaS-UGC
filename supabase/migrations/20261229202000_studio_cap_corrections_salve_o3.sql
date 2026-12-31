-- Corrections de plafonds de coût sur mesures réelles (audit devis gratuit, 30 déc. 2026, salve `other` n°3).
-- Même classe de défaut que les salves n°1/n°2 : plafonds historiques limités à la configuration minimale.
-- Matrices seedance-2.6 déclarées (durées 4-30 s x résolutions) : coûts linéaires mesurés par estimate-cost.
-- Plafond relevé au maximum mesuré ; crédits alignés sur le minimum mesuré ; aucun statut modifié.
-- Les 5 lignes PROVIDER_HTTP_429 de la salve sont couvertes : coût prévisible par linéarité sous le nouveau plafond.

-- seedance-2.6-first-last-frame : 1.368 USD (min) -> 41.04 USD (max mesuré, 30 s/4k) ; ancien plafond 1.9 USD.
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
  and m.provider_model_id = 'seedance-2.6-first-last-frame'
  and c.max_cost_usd < 41.04;

-- seedance-2.6-flash-first-last-frame : 0.288 USD (min) -> 8.64 USD (max mesuré, 30 s/1080p) ; ancien plafond 0.8 USD.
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
  and m.provider_model_id = 'seedance-2.6-flash-first-last-frame'
  and c.max_cost_usd < 8.64;

-- seedance-2.6-flash-image-to-video : 0.288 USD (min) -> 8.64 USD (max mesuré, 30 s/1080p) ; ancien plafond 0.8 USD.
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
  and m.provider_model_id = 'seedance-2.6-flash-image-to-video'
  and c.max_cost_usd < 8.64;

-- seedance-2.6-flash-intl-first-last-frame : 0.288 USD (min) -> 8.64 USD (max mesuré, 30 s/1080p) ; ancien plafond 0.8 USD.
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
  and m.provider_model_id = 'seedance-2.6-flash-intl-first-last-frame'
  and c.max_cost_usd < 8.64;

-- seedance-2.6-flash-intl-image-to-video : 0.288 USD (min) -> 8.64 USD (max mesuré, 30 s/1080p) ; ancien plafond 0.8 USD.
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
  and m.provider_model_id = 'seedance-2.6-flash-intl-image-to-video'
  and c.max_cost_usd < 8.64;

-- seedance-2.6-flash-intl-reference-to-video : 0.288 USD (min) -> 8.64 USD (max mesuré, 30 s/1080p) ; ancien plafond 0.8 USD.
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
  and m.provider_model_id = 'seedance-2.6-flash-intl-reference-to-video'
  and c.max_cost_usd < 8.64;

-- seedance-2.6-flash-intl-text-to-video : 0.288 USD (min) -> 8.64 USD (max mesuré, 30 s/1080p) ; ancien plafond 0.8 USD.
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
  and m.provider_model_id = 'seedance-2.6-flash-intl-text-to-video'
  and c.max_cost_usd < 8.64;

-- seedance-2.6-flash-intl-video-edit : 0.45 USD (min) -> 1.71 USD (max mesuré, config max de la matrice (3 lignes)) ; ancien plafond 0.855 USD.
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
  and m.provider_model_id = 'seedance-2.6-flash-intl-video-edit'
  and c.max_cost_usd < 1.71;

-- seedance-2.6-flash-intl-video-extend : 0.405 USD (min) -> 8.55 USD (max mesuré, 30 s/1080p) ; ancien plafond 0.855 USD.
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
  and m.provider_model_id = 'seedance-2.6-flash-intl-video-extend'
  and c.max_cost_usd < 8.55;

-- seedance-2.6-flash-reference-to-video : 0.288 USD (min) -> 8.64 USD (max mesuré, 30 s/1080p) ; ancien plafond 0.8 USD.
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
  and m.provider_model_id = 'seedance-2.6-flash-reference-to-video'
  and c.max_cost_usd < 8.64;
