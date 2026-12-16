-- SORAHNEX Studio — majoration 100 %, catégories complètes et états de disponibilité.
--
-- Décision : le prix de vente est le coût fournisseur × 2 (marge 50 % dans la
-- formule prix = coût / (1 - marge cible)). La marge reste administrable.
-- Exemple : coût 500 FCFA → prix 1 000 FCFA → 10 crédits (valeur 100 FCFA).
--
-- La publication ne dépend plus d'une génération payante : la disponibilité
-- commerciale repose sur quatre dimensions distinctes :
--   1. disponibilité API        (modèle présent, activé, accès attesté) ;
--   2. disponibilité technique  (endpoint résolu, schéma + protocole prêts) ;
--   3. disponibilité tarifaire  (coût fournisseur + devis estimate-cost) ;
--   4. génération réellement testée (information de fiabilité, pas un verrou).

begin;

-- 1. Règle commerciale : majoration 100 % (marge 50 %), configurable -----------
alter table saas_ugc.studio_pricing_settings
  alter column margin_target set default 0.5000;

do $$
declare s saas_ugc.studio_pricing_settings%rowtype;
begin
  select * into s from saas_ugc.studio_pricing_settings where id for update;
  if s.margin_target = 0.6000 then
    update saas_ugc.studio_pricing_settings
       set margin_target = 0.5000, updated_at = now()
     where id;
    insert into saas_ugc.studio_pricing_history
      (margin_target, usd_to_xof, credit_value_xof, processing_cost_usd, changed_by)
    values (0.5000, s.usd_to_xof, s.credit_value_xof, s.processing_cost_usd, null);
  end if;
end $$;

-- 1 bis. Contraintes runtime : familles audio / LoRA / 3D et modèles gratuits --
alter table saas_ugc.studio_runtime_configs drop constraint if exists studio_runtime_configs_quota_kind_check;
alter table saas_ugc.studio_runtime_configs add constraint studio_runtime_configs_quota_kind_check
  check (quota_kind = any (array['video','image','script','audio','lora','other']));
alter table saas_ugc.studio_runtime_configs drop constraint if exists studio_runtime_configs_credits_check;
alter table saas_ugc.studio_runtime_configs add constraint studio_runtime_configs_credits_check
  check (credits >= 0 and credits <= 1000000 and ((billing = 'free' and credits = 0) or (billing <> 'free' and credits >= 1)));
alter table saas_ugc.studio_runtime_configs drop constraint if exists studio_runtime_configs_max_cost_usd_check;
alter table saas_ugc.studio_runtime_configs add constraint studio_runtime_configs_max_cost_usd_check
  check (max_cost_usd >= 0 and max_cost_usd <= 1000 and (billing = 'free' or max_cost_usd > 0));

-- 2. Catégories commerciales complètes ----------------------------------------
insert into saas_ugc.studio_commercial_categories (category_key, label_fr, description, icon, sort_order, is_open) values
  ('llm', 'LLM et assistants', 'Rédaction, raisonnement et assistants par grands modèles de langage.', 'brain', 92, true),
  ('lora', 'LoRA (styles et visages)', 'Appliquez un style ou un visage entraîné à une génération.', 'layers', 95, true),
  ('image-to-3d', 'Image vers 3D', 'Transformez une image en objet 3D.', 'cube', 82, true),
  ('text-to-3d', 'Texte vers 3D', 'Créez un objet 3D à partir d’une description.', 'box', 84, true)
on conflict (category_key) do update set is_open = true, label_fr = excluded.label_fr;

update saas_ugc.studio_commercial_categories set label_fr = 'Texte vers image', icon = 'image', sort_order = 10, is_open = true where category_key = 'image-generation';
update saas_ugc.studio_commercial_categories set label_fr = 'Édition d’image', icon = 'wand', sort_order = 20, is_open = true where category_key = 'image-editing';
update saas_ugc.studio_commercial_categories set label_fr = 'Texte vers vidéo', icon = 'video', sort_order = 30, is_open = true where category_key = 'video-generation';
update saas_ugc.studio_commercial_categories set label_fr = 'Image vers vidéo', icon = 'play', sort_order = 40, is_open = true where category_key = 'video-from-image';
update saas_ugc.studio_commercial_categories set label_fr = 'Édition vidéo et prolongement', icon = 'scissors', sort_order = 50, is_open = true where category_key = 'video-editing';
update saas_ugc.studio_commercial_categories set label_fr = 'Audio et voix', icon = 'audio', sort_order = 60, is_open = true where category_key = 'audio';
update saas_ugc.studio_commercial_categories set label_fr = 'Lipsync et avatars parlants', icon = 'user', sort_order = 70, is_open = true where category_key = 'lipsync-avatar';
update saas_ugc.studio_commercial_categories set label_fr = 'Entraînement LoRA', icon = 'brain', sort_order = 90, is_open = true where category_key = 'training';
update saas_ugc.studio_commercial_categories set label_fr = 'Génération de texte', icon = 'type', sort_order = 91, is_open = true where category_key = 'text-assistant';
update saas_ugc.studio_commercial_categories set label_fr = 'Autres outils', icon = 'sparkles', sort_order = 200, is_open = true where category_key = 'other';

-- 3. Correspondance de tous les modèles MuAPI vers les catégories commerciales -
create or replace function ugc_private.studio_commercial_category_for(p_model saas_ugc.studio_ai_models)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_model.category = 'Text to Image' then 'image-generation'
    when p_model.category = 'Image to Image' then 'image-editing'
    when p_model.category = 'Text to Video' then 'video-generation'
    when p_model.category = 'Image to Video' then 'video-from-image'
    when p_model.category = 'Video to Video' then 'video-editing'
    when p_model.category in ('Text to Audio', 'Audio to Audio', 'Video to Audio') then 'audio'
    when p_model.category = 'Audio to Video' then 'lipsync-avatar'
    when p_model.category = 'Lora Support' then 'lora'
    when p_model.category = 'Training' then 'training'
    when p_model.category = 'Image to 3D' then 'image-to-3d'
    when p_model.category = 'Text to 3D' then 'text-to-3d'
    when p_model.category = 'Text to Text' then
      case when coalesce(p_model.metadata->>'family', '') in ('text-generation', 'llm', 'llama-character-chat', 'qwen-character-chat', 'cydonia-character-chat', 'abliterated-model', 'low-refusal-llm')
             or p_model.provider_model_id ~* '(claude|gpt|gemini|llama|deepseek|grok|mistral|kimi|glm|gemma|mimo|sonnet|opus|haiku|qwen)' then 'llm'
           else 'text-assistant' end
    when p_model.category = 'other' then 'other'
    else 'other'
  end
$$;
revoke all on function ugc_private.studio_commercial_category_for(saas_ugc.studio_ai_models) from public, anon, authenticated;

insert into saas_ugc.studio_commercial_models (model_id, category_key, tier, visibility)
select m.id, ugc_private.studio_commercial_category_for(m), 'standard', 'draft'
from saas_ugc.studio_ai_models m
where m.provider_key = 'muapi'
on conflict (model_id) do nothing;

update saas_ugc.studio_commercial_models cm
   set category_key = ugc_private.studio_commercial_category_for(m)
  from saas_ugc.studio_ai_models m
 where m.id = cm.model_id and m.provider_key = 'muapi'
   and cm.category_key is distinct from ugc_private.studio_commercial_category_for(m);

-- 4. Vue de pilotage : quatre dimensions et huit états -------------------------
drop view if exists saas_ugc.studio_commercial_catalog_v;
create view saas_ugc.studio_commercial_catalog_v as
with base as (
  select
    m.id, m.provider_model_id, m.category as provider_category, m.display_name as provider_name,
    m.description as provider_description, m.metadata, m.input_schema, m.account_access,
    coalesce(cm.category_key, 'other') as category_key,
    coalesce(nullif(cm.commercial_name, ''), m.display_name) as display_name,
    cm.commercial_description as description,
    coalesce(cm.tier, 'standard') as tier,
    coalesce(cm.visibility, 'draft') as visibility,
    coalesce(cm.sort_order, 100) as sort_order,
    cm.margin_target,
    i.model_id as integration_model_id,
    (i.status = 'integration_prepared' and i.spec_hash = ugc_private.studio_spec_hash(m.id)) as integration_prepared,
    i.stages, i.protocol,
    c.model_id as config_model_id, c.estimate_path, c.max_cost_usd, c.credits, c.quota_kind,
    c.output_kind, c.billing, c.adapter, c.enabled, c.verified_at, c.verified_hash,
    (m.account_access = 'available' and m.public_catalog_present
      and m.provider_enabled is true and m.coming_soon is not true) as api_available
  from saas_ugc.studio_ai_models m
  left join saas_ugc.studio_commercial_models cm on cm.model_id = m.id
  left join saas_ugc.studio_model_integrations i on i.model_id = m.id
  left join saas_ugc.studio_runtime_configs c on c.model_id = m.id
  where m.provider_key = 'muapi'
), flags as (
  select b.*,
    (b.api_available and b.integration_prepared
      and coalesce((b.stages->>'endpoint_confirmed')::boolean, false)
      and b.protocol is not null
      and b.input_schema is not null
      and coalesce((b.stages->>'schema_confirmed')::boolean, false)) as technical_available,
    (b.config_model_id is not null
      and b.adapter = 'muapi_prediction_v1'
      and b.estimate_path = '/api/v1/models/' || b.provider_model_id || '/estimate-cost'
      and b.quota_kind is not null and b.output_kind is not null and b.credits is not null) as configured
  from base b
), priced as (
  select f.*,
    (f.configured and f.max_cost_usd is not null
      and ((f.billing = 'free' and f.max_cost_usd = 0) or (f.billing <> 'free' and f.max_cost_usd > 0))) as pricing_available
  from flags f
)
select
  p.id, p.provider_model_id, p.provider_category, p.provider_name,
  p.category_key, p.display_name, p.description, p.tier, p.visibility, p.sort_order,
  p.margin_target, p.integration_prepared,
  p.api_available,
  p.technical_available,
  p.pricing_available,
  p.configured,
  (p.technical_available and p.pricing_available) as priced,
  (p.pricing_available and coalesce(p.enabled, false)) as ready_runtime,
  (p.verified_at is not null and p.verified_hash = ugc_private.studio_spec_hash(p.id)) as verified,
  (p.verified_at is not null and p.verified_hash = ugc_private.studio_spec_hash(p.id)) as generation_tested,
  coalesce(p.enabled, false) as enabled,
  (p.visibility = 'published' and coalesce(p.enabled, false)
    and p.technical_available and p.pricing_available) as operational,
  case
    when not p.api_available then 'unavailable'
    when p.integration_model_id is null or p.input_schema is null then 'discovered'
    when p.integration_prepared is not true then 'configuration_error'
    when not p.configured then 'available'
    when not p.pricing_available then 'pricing_unavailable'
    when p.visibility = 'published' and coalesce(p.enabled, false) then 'published'
    else 'priced'
  end as availability_state,
  p.billing, p.output_kind, p.quota_kind, p.max_cost_usd, p.credits,
  p.account_access, p.provider_description, p.updated_at
from (
  select p.*, m.updated_at
  from priced p join saas_ugc.studio_ai_models m on m.id = p.id
) p;

commit;
