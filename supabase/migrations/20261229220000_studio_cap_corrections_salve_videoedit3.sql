-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-editing n°3).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150133–150144, lignes de
-- matrice relues (résolution/durée incluses). Six modèles ont une configuration
-- déclarée au-dessus du plafond historique : plafond relevé au maximum mesuré,
-- crédits alignés sur le minimum mesuré, aucun statut modifié. Le débit réel
-- reste dynamique (crédits recalculés sur le coût estimé de la configuration
-- demandée, marge cible 50 % dans `studio_pricing_settings`), donc la
-- configuration la plus coûteuse est couverte à la même marge.
-- Détail mesuré : happywan-spicy-extend 132 lignes (2–45 s × 480p/720p/1080p),
-- 0.115→10.35 USD ; kling-v3.0-pro-motion-control 1.09 USD (plafond 0.16).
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
  ('happywan-spicy-extend', 0.115::numeric, 10.35::numeric),
  ('happywan-spicy-video-edit', 0.2875, 1.15),
  ('happywan-video-edit', 0.25, 1.0),
  ('infinitetalk-video-to-video', 0.2, 0.4),
  ('kling-v2.6-pro-motion-control', 0.725, 0.725),
  ('kling-v3.0-pro-motion-control', 1.09, 1.09)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
