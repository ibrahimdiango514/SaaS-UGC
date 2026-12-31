-- Corrections de plafonds de coût sur mesures réelles (audit devis gratuit, 30 déc. 2026, salve `other` n°1).
--
-- L'audit `audit_quotes` du runtime Studio (estimate-cost uniquement, aucun débit) a
-- balayé la matrice déclarée durations x resolutions de chaque modèle. Les plafonds
-- historiques ne couvraient que la configuration minimale : toute configuration
-- au-delà aurait été refusée par `COST_ABOVE_CAP` alors que le fournisseur les
-- tarife. Chaque plafond est relevé au maximum mesuré ; le coût réel reste calculé
-- par le devis dynamique serveur. `credits` est aligné sur la configuration minimale
-- mesurée (formule unique en base) et `credit_pricing` consigne la plage mesurée.
-- Aucun statut de vérification n'est modifié (PAID_VALIDATION_PENDING inchangé).
--
-- kling-4.5-reference-to-video : 0.198 USD (min) -> 11.07 USD (max, 45 s/1080p) ; ancien plafond 2.46 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 11.07,
    credits = ugc_private.studio_credits_for_margin(0.198),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.198,
      'max_cost_usd', 11.07,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'kling-4.5-reference-to-video'
  and c.max_cost_usd < 11.07;

-- magi-2-spicy-image-to-video : 0.15 USD (min) -> 3.0 USD (max, 30 s/1080p) ; ancien plafond 0.5 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 3.0,
    credits = ugc_private.studio_credits_for_margin(0.15),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.15,
      'max_cost_usd', 3.0,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'magi-2-spicy-image-to-video'
  and c.max_cost_usd < 3.0;

-- magi-2-spicy-reference-to-video : 0.15 USD (min) -> 3.0 USD (max, 30 s/1080p) ; ancien plafond 0.5 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 3.0,
    credits = ugc_private.studio_credits_for_margin(0.15),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.15,
      'max_cost_usd', 3.0,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'magi-2-spicy-reference-to-video'
  and c.max_cost_usd < 3.0;

-- magi-2-spicy-text-to-video : 0.15 USD (min) -> 3.0 USD (max, 30 s/1080p) ; ancien plafond 0.5 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 3.0,
    credits = ugc_private.studio_credits_for_margin(0.15),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.15,
      'max_cost_usd', 3.0,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'magi-2-spicy-text-to-video'
  and c.max_cost_usd < 3.0;

-- magi-2.5-image-to-video : 0.4 USD (min) -> 3.0 USD (max, 30 s (résolution par défaut)) ; ancien plafond 0.5 USD.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 3.0,
    credits = ugc_private.studio_credits_for_margin(0.4),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.4,
      'max_cost_usd', 3.0,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'magi-2.5-image-to-video'
  and c.max_cost_usd < 3.0;

