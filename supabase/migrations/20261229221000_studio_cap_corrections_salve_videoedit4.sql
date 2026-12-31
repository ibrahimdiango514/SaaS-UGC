-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-editing n°4).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150162–150173, lignes de
-- matrice relues. Deux modèles ont un coût mesuré au-dessus du plafond historique :
-- plafond relevé au maximum mesuré, crédits alignés sur le minimum mesuré, aucun
-- statut modifié ; le débit réel reste dynamique (marge 50 % sur le coût estimé de
-- la configuration demandée). `seed-audio-1.5-video-translation` n'est pas corrigé
-- ici : son estimation de base retourne PROVIDER_HTTP_400 sans coût mesuré (voir
-- rapport de phase, échec réel distinct d'un dépassement de plafond).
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
  ('kling-v3.0-std-motion-control', 0.815::numeric, 0.815::numeric),
  ('mmaudio-v2-video-to-video', 0.001, 0.03)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
