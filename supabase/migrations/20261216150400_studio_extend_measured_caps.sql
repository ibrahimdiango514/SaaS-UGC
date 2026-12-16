-- Plafonds et prix indicatifs Extend mesurés auprès de MuAPI (estimate-cost).
-- Le coût réel reste calculé par le devis dynamique ; ces bornes servent
-- uniquement de plafond de sécurité et de prix « Dès » fiable.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = v.max_cost_usd,
    credits = ceil(v.min_cost_usd * 620 / 0.5 / 100)::integer,
    credit_pricing = jsonb_build_object('min_cost_usd', v.min_cost_usd, 'max_cost_usd', v.max_cost_usd, 'measured_at', now())
from (values
  ('flux-3-video-extend', 1.25, 8.40),
  ('flux-3-video-extend-draft', 0.45, 1.80),
  ('happywan-extend', 0.10, 9.00),
  ('happywan-prime-extend', 0.375, 13.50),
  ('ltx-2.3-video-extend', 0.13, 2.60),
  ('pixverse-v6-extend', 0.033, 2.25),
  ('seedance-2-extend', 0.84, 4.50),
  ('seedance-2-vip-extend', 0.84, 10.125),
  ('seedance-2.5-flash-intl-video-extend', 0.734, 5.706),
  ('seedance-2.5-flash-video-extend', 0.667, 5.187),
  ('seedance-2.5-intl-video-extend', 1.216, 43.758),
  ('seedance-2.5-video-extend', 1.105, 39.78),
  ('seedance-v1.5-pro-video-extend', 0.064, 0.816),
  ('seedance-v1.5-pro-video-extend-fast', 0.104, 0.936),
  ('wan2.2-spicy-video-extend', 0.20, 0.63)
) as v(provider_model_id, min_cost_usd, max_cost_usd)
join saas_ugc.studio_ai_models m on m.provider_model_id = v.provider_model_id
where c.model_id = m.id;
