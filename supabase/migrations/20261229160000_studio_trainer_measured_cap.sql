-- Plafond du trainer LoRA corrigé sur mesures réelles (estimate-cost, 30 déc. 2026).
--
-- Mesures gratuites du jour (endpoint estimate-cost, aucun débit) :
--   flux-1-dev-style-lora-trainer, training_steps=1000 -> 2,50 USD (configuration minimale)
--   flux-1-dev-style-lora-trainer, training_steps=4000 -> 10,00 USD (configuration maximale)
-- L'ancien plafond (2,50 USD, instantané du 7 déc.) ne couvrait que la configuration
-- minimale : tout entraînement au-delà de 1000 steps aurait été refusé par le garde de coût.
-- Le plafond est relevé au maximum mesuré ; le coût réel reste calculé par le devis
-- dynamique serveur. Aucun statut de vérification n'est modifié (le modèle reste
-- non vérifié : PAID_VALIDATION_PENDING jusqu'à une génération de validation réelle).

update saas_ugc.studio_runtime_configs c
set max_cost_usd = 10.00,
    credits = ceil(2.50 * 620 / 0.5 / 100)::integer,
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 2.50,
      'max_cost_usd', 10.00,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'flux-1-dev-style-lora-trainer'
  and c.max_cost_usd < 10.00;
