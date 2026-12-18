-- Plafonds texte-vers-vidéo mesurés sur MuAPI le 16/12/2026.
-- Le coût catalogue de base est plus bas que l'estimation réelle pour les
-- paramètres par défaut, ce qui bloquait le devis (QUOTE_UNAVAILABLE).
-- Le minimum mesuré reste le prix indicatif « Dès » ; le plafond couvre le
-- coût réel mesuré pour que le devis aboutisse.
update saas_ugc.studio_runtime_configs c
set credit_pricing = jsonb_build_object(
      'min_cost_usd', v.min_cost_usd,
      'max_cost_usd', v.max_cost_usd,
      'measured_at', now()
    )
from (values
  ('seedance-pro-t2v-fast', 0.06, 0.12),
  ('seedance-2-mini-omni-reference', 0.15, 0.75),
  ('pixverse-v4.5-t2v', 0.30, 0.50),
  ('pixverse-v5-t2v', 0.30, 0.50)
) as v(provider_model_id, min_cost_usd, max_cost_usd)
join saas_ugc.studio_ai_models m on m.provider_model_id = v.provider_model_id
where c.model_id = m.id;
