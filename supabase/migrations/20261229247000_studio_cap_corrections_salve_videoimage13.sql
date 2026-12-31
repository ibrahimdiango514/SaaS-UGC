-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-from-image n°13).
-- Source des coûts : réponses `estimate-cost` pg_net ids 151138–151149, lignes de
-- matrice relues. Douze modèles au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun statut
-- modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   seedance-2.5 intl (première-dernière frame, image, omni-référence) : 4–30 s,
--   480p/720p/1080p/4k selon variante (max 56,1 USD → 696 crédits).
-- Une ligne en PROVIDER_HTTP_429 temporaire (151149, durée intermédiaire) :
-- le max mesuré (30 s/4k) couvre déjà cette config, ré-audit complet exigé vert.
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
  ('seedance-2.5-intl-first-last-frame', 0.748::numeric, 56.1::numeric),
  ('seedance-2.5-intl-first-last-frame-1080p', 3.74, 28.05),
  ('seedance-2.5-intl-first-last-frame-480p', 0.748, 5.61),
  ('seedance-2.5-intl-first-last-frame-4k', 7.48, 56.1),
  ('seedance-2.5-intl-image-to-video', 0.748, 56.1),
  ('seedance-2.5-intl-image-to-video-1080p', 3.74, 28.05),
  ('seedance-2.5-intl-image-to-video-480p', 0.748, 5.61),
  ('seedance-2.5-intl-image-to-video-4k', 7.48, 56.1),
  ('seedance-2.5-intl-omni-reference', 0.748, 56.1),
  ('seedance-2.5-intl-omni-reference-1080p', 3.74, 28.05),
  ('seedance-2.5-intl-omni-reference-480p', 0.748, 5.61),
  ('seedance-2.5-intl-omni-reference-4k', 7.48, 56.1)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
