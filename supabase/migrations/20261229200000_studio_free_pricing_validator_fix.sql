-- Correctif de divergence lot 16 (2026-12-30) -------------------------------------
-- La section 5 de 20261121000000_studio_family_policy_lot16.sql (validateur de
-- `provider_pricing` acceptant le coût fournisseur officiellement nul) n'a
-- jamais été appliquée en base : seule 20261120210000_studio_runtime_prepare
-- l'est, et le validateur en production exige encore `cost_usd > 0`.
-- Conséquence : les fiches MuAPI déclarant `cost = 0.0` USD avec stratégie
-- nommée (add-image-watermark, add-video-watermark, gemini-omni-character,
-- gemini-omni-audio, suno-voice-clone) sont rejetées par
-- studio_save_muapi_detail ('invalid_provider_pricing'), donc jamais
-- enregistrées : modele `Non tarifé` alors que le tarif fournisseur existe.
-- Le reste du dispositif lot 16 est déjà en place en base (colonne
-- `billing`, contraintes credits/max_cost_usd assouplies pour `free`,
-- studio_prepare_runtime gère `free`) : seule cette définition est réappliquée,
-- à l'identique du fichier lot 16. La contrainte
-- `studio_ai_models_provider_pricing_shape` appelle la fonction : inchangée.
-- Aucun prix n'est inventé : `billing = 'free'` exige coût nul ET stratégie
-- de coût nommée ET source muapi.ai conservées dans `provider_pricing`.
create or replace function ugc_private.studio_provider_pricing_valid(p jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select p is null or (
    jsonb_typeof(p) = 'object'
    and p ? 'cost_usd'
    and jsonb_typeof(p->'cost_usd') = 'number'
    and (p->>'cost_usd')::numeric >= 0
    and (p->>'cost_usd')::numeric <= 1000
    and p->>'currency' = 'USD'
    and (not p ? 'estimate_path' or p->>'estimate_path' is null
         or p->>'estimate_path' ~ '^/api/v1/models/[A-Za-z0-9._~-]{1,160}/estimate-cost$')
    and (
      ((p->>'cost_usd')::numeric = 0
        and p->>'billing' = 'free'
        and coalesce(p->>'cost_strategy','') ~ '^[A-Za-z0-9._~-]{1,80}$'
        and coalesce(p->>'source_url','') ~ '^https://api\.muapi\.ai/')
      or ((p->>'cost_usd')::numeric > 0 and coalesce(p->>'billing','metered') = 'metered')
    )
    and (select count(*) from jsonb_object_keys(p)) <= 9
  );
$$;
revoke all on function ugc_private.studio_provider_pricing_valid(jsonb) from public, anon, authenticated;
