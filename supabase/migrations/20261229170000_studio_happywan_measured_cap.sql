-- Plafond happywan-prime-spicy-text-to-video corrigé sur mesures réelles (audit devis gratuit, 30 déc. 2026).
--
-- L'audit `audit_quotes` du runtime Studio (estimate-cost uniquement, aucun débit) a
-- balayé toute la matrice déclarée du modèle (durées 2-45 s x 480p/720p/1080p/4K) :
--   configuration minimale 2 s/480p  -> 0,1725 USD
--   configuration maximale 45 s/4K   -> 28,4625 USD
-- L'ancien plafond (15,525 USD, instantané du 18 déc.) ne couvrait que les durées
-- jusqu'à 24 s en 4K : toute configuration au-delà (25-45 s en 4K) était refusée par
-- le garde de coût (COST_ABOVE_CAP), alors que le schéma fournisseur les déclare.
-- Le plafond est relevé au maximum mesuré ; le coût réel reste calculé par le devis
-- dynamique serveur. Aucun statut de vérification n'est modifié (le modèle reste
-- non vérifié : PAID_VALIDATION_PENDING jusqu'à une génération de validation réelle).

update saas_ugc.studio_runtime_configs c
set max_cost_usd = 28.4625,
    credits = ceil(0.1725 * 620 / 0.5 / 100)::integer,
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.1725,
      'max_cost_usd', 28.4625,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'happywan-prime-spicy-text-to-video'
  and c.max_cost_usd < 28.4625;
