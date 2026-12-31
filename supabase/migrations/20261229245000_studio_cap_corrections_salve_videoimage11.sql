-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-from-image n°11).
-- Source des coûts : réponses `estimate-cost` pg_net ids 151048–151059, lignes de
-- matrice relues. Onze modèles au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun statut
-- modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   seedance-2 vip fast/omni : 4–15 s, résolutions fixes ou 720p/1080p/4k selon variante ;
--   seedance-2.5 première-dernière frame : 4–30 s, 480p/720p/1080p/4k (max 51 USD).
-- `seedance-2.1-image-to-video` : PROVIDER_REQUEST_FAILED 27/27 (audit id 151055,
-- retry espacé id 151064 idem, aucun coût mesuré) → échec réel au registre, hors migration.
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
  ('seedance-2-vip-image-to-video-fast', 0.84::numeric, 14.175::numeric),
  ('seedance-2-vip-image-to-video-fast-1080p', 1.89, 7.087),
  ('seedance-2-vip-omni-reference', 1.2, 20.25),
  ('seedance-2-vip-omni-reference-1080p', 2.7, 10.125),
  ('seedance-2-vip-omni-reference-4k', 5.4, 20.25),
  ('seedance-2-vip-omni-reference-fast', 0.84, 14.175),
  ('seedance-2-vip-omni-reference-fast-1080p', 1.89, 7.087),
  ('seedance-2.5-first-last-frame', 0.68, 51),
  ('seedance-2.5-first-last-frame-1080p', 3.4, 25.5),
  ('seedance-2.5-first-last-frame-480p', 0.68, 5.1),
  ('seedance-2.5-first-last-frame-4k', 6.8, 51)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
