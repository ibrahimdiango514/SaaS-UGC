-- Correctif de la salve `other` n°6 (30 déc. 2026) --------------------------------
-- La migration studio_cap_corrections_salve_o6 a été appliquée de façon
-- tronquée (7 modèles sur 10) et une valeur de trace erronée pour
-- vidu-q3-turbo-spicy-image-to-video (min_cost_usd = 1.472 au lieu de 0.0403 ;
-- plafond et crédits de ce modèle sont corrects, seule la trace JSON est fausse).
-- Cette migration termine les 3 modèles manquants et rétablit la trace exacte.
-- Le fichier 20261229205000 reste la référence complète des 10 corrections : les
-- effets combinés des deux migrations appliquées sont identiques à son contenu.
-- Aucun statut modifié.

-- vidu-q3-turbo-spicy-image-to-video : trace min erronée rétablie (0.0403 mesuré).
update saas_ugc.studio_runtime_configs c
set credits = ugc_private.studio_credits_for_margin(0.0403),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.0403,
      'max_cost_usd', 1.472,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'vidu-q3-turbo-spicy-image-to-video'
  and c.credit_pricing->>'min_cost_usd' = '1.472';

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
