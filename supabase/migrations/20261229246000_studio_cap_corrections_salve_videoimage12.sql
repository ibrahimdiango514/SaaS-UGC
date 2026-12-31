-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-from-image n°12).
-- Source des coûts : réponses `estimate-cost` pg_net ids 151087–151098, lignes de
-- matrice relues. Douze modèles au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun statut
-- modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   seedance-2.5 flash (intl/spicy) : 4–30 s, 480p/720p ; image-to-video : 480p–4k (max 51 USD).
-- Quelques lignes en PROVIDER_HTTP_429 temporaire (151089, 151094, 151096, 151098) :
-- durées intermédiaires sans coût ; le max mesuré (30 s) couvre déjà ces configs,
-- ré-audit complet exigé vert avant consignation.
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
  ('seedance-2.5-flash-first-last-frame', 0.456::numeric, 6.84::numeric),
  ('seedance-2.5-flash-image-to-video', 0.456, 6.84),
  ('seedance-2.5-flash-intl-first-last-frame', 0.502, 7.524),
  ('seedance-2.5-flash-intl-image-to-video', 0.502, 7.524),
  ('seedance-2.5-flash-intl-reference-to-video', 0.502, 7.524),
  ('seedance-2.5-flash-spicy-first-last-frame', 0.502, 7.524),
  ('seedance-2.5-flash-spicy-image-to-video', 0.502, 7.524),
  ('seedance-2.5-flash-spicy-reference-to-video', 0.502, 7.524),
  ('seedance-2.5-image-to-video', 0.68, 51),
  ('seedance-2.5-image-to-video-1080p', 3.4, 25.5),
  ('seedance-2.5-image-to-video-480p', 0.68, 5.1),
  ('seedance-2.5-image-to-video-4k', 6.8, 51)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
