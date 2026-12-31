-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-generation n°8).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150589–150600, lignes de
-- matrice relues. Douze modèles au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun statut
-- modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   variantes Seedance 2.5 fixes : 4–30 s ; spicy généraliste : 4–16 s, 480p–4k ;
--   seedance-lite : 5/10 s, 480p–1080p ; seedance-pro : 3–12 s, 480p–1080p.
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
  ('seedance-2.5-intl-text-to-video-1080p', 3.74::numeric, 28.05::numeric),
  ('seedance-2.5-intl-text-to-video-480p', 0.748, 5.61),
  ('seedance-2.5-intl-text-to-video-4k', 7.48, 56.1),
  ('seedance-2.5-spicy-text-to-video', 0.748, 29.92),
  ('seedance-2.5-spicy-text-to-video-1080p', 3.74, 28.05),
  ('seedance-2.5-spicy-text-to-video-480p', 0.748, 5.61),
  ('seedance-2.5-spicy-text-to-video-4k', 7.48, 56.1),
  ('seedance-2.5-text-to-video-1080p', 3.4, 25.5),
  ('seedance-2.5-text-to-video-480p', 0.68, 5.1),
  ('seedance-2.5-text-to-video-4k', 6.8, 51),
  ('seedance-lite-t2v', 0.1, 1),
  ('seedance-pro-t2v', 0.18, 1.24)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
