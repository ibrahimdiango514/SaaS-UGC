-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-editing n°5).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150210–150221, lignes de
-- matrice relues (résolution/durée incluses). Cinq modèles ont une configuration
-- déclarée au-dessus du plafond historique : plafond relevé au maximum mesuré,
-- crédits statiques alignés sur le minimum mesuré, aucun statut modifié. Le débit
-- réel reste dynamique (marge 50 % sur le coût estimé de la configuration demandée,
-- vérifié au maximum pour chaque modèle corrigé).
-- Détail mesuré : seedance-2.5-intl-video-edit 108 lignes (4–30 s × 480p→4k)
-- 1.095→42.542 USD ; variantes résolution fixe 1080p/480p/4k dans la même fourchette.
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
  ('seedance-2.5-flash-spicy-video-extend', 0.734::numeric, 5.706::numeric),
  ('seedance-2.5-intl-video-edit', 1.095, 42.542),
  ('seedance-2.5-intl-video-edit-1080p', 5.47, 21.272),
  ('seedance-2.5-intl-video-edit-480p', 1.095, 4.255),
  ('seedance-2.5-intl-video-edit-4k', 10.94, 42.542)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
