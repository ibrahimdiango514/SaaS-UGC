-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve video-generation n°7).
-- Source des coûts : réponses `estimate-cost` pg_net ids 150552–150563, lignes de
-- matrice relues (un premier envoi ids 150540–150551 a échoué en résolution DNS
-- avant tout appel fournisseur). Douze modèles au-dessus du plafond historique :
-- plafond relevé au maximum mesuré, crédits statiques alignés sur le minimum
-- mesuré, aucun statut modifié ; débit dynamique inchangé (marge 50 % sur le coût
-- estimé, vérifié au maximum par modèle).
--   seedance-2 t2v/vip et vip-extend-1080p : 4–15 s (vip généraliste 720p–4k) ;
--   seedance-2.5 flash : 4–30 s, 480p/720p ; seedance-2.5-intl : 4–30 s, 480p–4k.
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
  ('seedance-2-t2v-480p', 0.48::numeric, 1.8::numeric),
  ('seedance-2-text-to-video', 1, 3.75),
  ('seedance-2-text-to-video-fast', 0.6, 2.25),
  ('seedance-2-vip-extend-1080p', 2.7, 10.125),
  ('seedance-2-vip-text-to-video', 1.2, 20.25),
  ('seedance-2-vip-text-to-video-1080p', 2.7, 10.125),
  ('seedance-2-vip-text-to-video-4k', 5.4, 20.25),
  ('seedance-2-vip-text-to-video-fast-1080p', 1.89, 7.087),
  ('seedance-2.5-flash-intl-text-to-video', 0.502, 7.524),
  ('seedance-2.5-flash-spicy-text-to-video', 0.502, 7.524),
  ('seedance-2.5-flash-text-to-video', 0.456, 6.84),
  ('seedance-2.5-intl-text-to-video', 0.748, 56.1)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
