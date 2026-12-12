-- SORAHNEX Studio — catalogue commercial, marges et tarification centrale.
--
-- Objectif : séparer l'inventaire fournisseur MuAPI du catalogue SORAHNEX.
-- L'utilisateur ne voit que les modèles sélectionnés par l'administration.
-- Aucun prix n'est figé : chaque devis part du coût fournisseur mesuré et
-- applique la règle de marge (prix = coût / (1 - marge cible)).

-- 1. Paramètres de tarification (une seule ligne, auditable) ----------------
create table if not exists saas_ugc.studio_pricing_settings (
  id boolean primary key default true check (id),
  margin_target numeric(5,4) not null default 0.6000 check (margin_target >= 0 and margin_target < 1),
  usd_to_xof numeric(12,4) not null default 620 check (usd_to_xof > 0),
  credit_value_xof numeric(12,4) not null default 100 check (credit_value_xof > 0),
  processing_cost_usd numeric(12,6) not null default 0 check (processing_cost_usd >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

insert into saas_ugc.studio_pricing_settings (id) values (true)
on conflict (id) do nothing;

create table if not exists saas_ugc.studio_pricing_history (
  id bigserial primary key,
  margin_target numeric(5,4) not null,
  usd_to_xof numeric(12,4) not null,
  credit_value_xof numeric(12,4) not null,
  processing_cost_usd numeric(12,6) not null,
  changed_by uuid,
  changed_at timestamptz not null default now()
);

-- 2. Catégories commerciales ------------------------------------------------
create table if not exists saas_ugc.studio_commercial_categories (
  category_key text primary key check (category_key ~ '^[a-z0-9-]{2,40}$'),
  label_fr text not null,
  description text not null,
  icon text not null default 'sparkles',
  sort_order integer not null default 100,
  is_open boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into saas_ugc.studio_commercial_categories (category_key, label_fr, description, icon, sort_order, is_open) values
  ('image-generation', 'Images IA', 'Créez des visuels produits, décors et illustrations à partir d''une description.', 'image', 10, true),
  ('image-editing', 'Retouche d''image', 'Transformez, nettoyez ou déclinez une image existante.', 'wand', 20, true),
  ('video-generation', 'Vidéos IA', 'Générez des clips vidéo à partir d''un texte.', 'video', 30, true),
  ('video-from-image', 'Animer une image', 'Transformez une image fixe en clip vidéo animé.', 'play', 40, true),
  ('video-editing', 'Montage et effets vidéo', 'Modifiez, prolongez ou appliquez des effets à une vidéo.', 'scissors', 50, true),
  ('audio', 'Voix et audio', 'Synthèse vocale, musique et conversion audio.', 'audio', 60, true),
  ('lipsync-avatar', 'Avatars parlants', 'Animez un visage avec une piste audio (lipsync).', 'user', 70, true),
  ('3d', 'Objets 3D', 'Produisez des modèles 3D à partir d''un texte ou d''une image.', 'cube', 80, true),
  ('training', 'Entraînement LoRA', 'Créez un style ou un visage réutilisable (LoRA).', 'brain', 90, false),
  ('text-assistant', 'Textes et scripts', 'Rédaction, scripts et assistance par modèles de texte.', 'type', 100, true),
  ('other', 'Autres outils', 'Outils fournisseur hors des familles commerciales ci-dessus.', 'sparkles', 200, false)
on conflict (category_key) do nothing;

-- 3. Modèles commerciaux (sélection, niveau, visibilité) --------------------
create table if not exists saas_ugc.studio_commercial_models (
  model_id uuid primary key references saas_ugc.studio_ai_models(id) on delete cascade,
  category_key text not null references saas_ugc.studio_commercial_categories(category_key),
  tier text not null default 'standard' check (tier in ('economy','standard','premium')),
  -- draft : pas encore sélectionné · listed : visible, génération fermée
  -- published : génération ouverte (exige une validation payante réelle)
  -- hidden : retiré du catalogue utilisateur sans perdre l'historique
  visibility text not null default 'draft' check (visibility in ('draft','listed','published','hidden')),
  commercial_name text,
  commercial_description text,
  sort_order integer not null default 100,
  margin_target numeric(5,4) check (margin_target is null or (margin_target >= 0 and margin_target < 1)),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index if not exists studio_commercial_models_category_idx
  on saas_ugc.studio_commercial_models (category_key, visibility, sort_order);

create table if not exists saas_ugc.studio_commercial_history (
  id bigserial primary key,
  model_id uuid not null,
  action text not null,
  before jsonb,
  after jsonb,
  actor uuid,
  created_at timestamptz not null default now()
);
create index if not exists studio_commercial_history_model_idx
  on saas_ugc.studio_commercial_history (model_id, created_at desc);

-- 4. Correspondance fournisseur → catégorie commerciale ---------------------
-- Aucune donnée n'est publiée ici : tout entre en `draft`.
insert into saas_ugc.studio_commercial_models (model_id, category_key, tier, visibility)
select m.id,
  case m.category
    when 'Text to Image' then 'image-generation'
    when 'Image to Image' then 'image-editing'
    when 'Text to Video' then 'video-generation'
    when 'Image to Video' then 'video-from-image'
    when 'Video to Video' then 'video-editing'
    when 'Text to Audio' then 'audio'
    when 'Audio to Audio' then 'audio'
    when 'Video to Audio' then 'audio'
    when 'Audio to Video' then 'lipsync-avatar'
    when 'Image to 3D' then '3d'
    when 'Text to 3D' then '3d'
    when 'Lora Support' then 'training'
    when 'Training' then 'training'
    when 'Text to Text' then 'text-assistant'
    else 'other'
  end,
  'standard', 'draft'
from saas_ugc.studio_ai_models m
where m.provider_key = 'muapi'
on conflict (model_id) do nothing;

-- 5. Règle de prix unique ---------------------------------------------------
-- prix de vente HT = (coût fournisseur + frais fixes) / (1 - marge cible)
-- crédits = plafond(prix HT / valeur du crédit)
create or replace function ugc_private.studio_credits_for_margin(p_cost numeric)
returns integer
language plpgsql
stable
security definer
set search_path to ''
as $$
declare s saas_ugc.studio_pricing_settings%rowtype; v_price numeric; v_credits integer;
begin
  if p_cost is null or p_cost < 0 or p_cost > 1000 then raise exception 'cost_invalid'; end if;
  select * into s from saas_ugc.studio_pricing_settings where id;
  if not found then raise exception 'pricing_not_configured'; end if;
  if p_cost = 0 then return 0; end if;
  v_price := (p_cost + s.processing_cost_usd) * s.usd_to_xof / (1 - s.margin_target);
  v_credits := ceil(v_price / s.credit_value_xof)::integer;
  if v_credits < 1 then v_credits := 1; end if;
  if v_credits > 1000000 then raise exception 'credit_price_out_of_range'; end if;
  return v_credits;
end $$;

-- 6. Vue de pilotage : état réel de chaque modèle ---------------------------
create or replace view saas_ugc.studio_commercial_catalog_v as
select
  m.id,
  m.provider_model_id,
  m.category as provider_category,
  m.display_name as provider_name,
  coalesce(cm.category_key, 'other') as category_key,
  coalesce(nullif(cm.commercial_name, ''), m.display_name) as display_name,
  cm.commercial_description as description,
  coalesce(cm.tier, 'standard') as tier,
  coalesce(cm.visibility, 'draft') as visibility,
  coalesce(cm.sort_order, 100) as sort_order,
  cm.margin_target,
  (i.status = 'integration_prepared' and i.spec_hash = ugc_private.studio_spec_hash(m.id)) as integration_prepared,
  (coalesce(c.max_cost_usd, 0) > 0 and c.estimate_path is not null) as priced,
  (c.verified_at is not null and c.verified_hash = ugc_private.studio_spec_hash(m.id)) as verified,
  coalesce(c.enabled, false) as enabled,
  c.billing,
  c.output_kind,
  c.quota_kind,
  c.max_cost_usd,
  m.account_access,
  m.updated_at
from saas_ugc.studio_ai_models m
left join saas_ugc.studio_commercial_models cm on cm.model_id = m.id
left join saas_ugc.studio_model_integrations i on i.model_id = m.id
left join saas_ugc.studio_runtime_configs c on c.model_id = m.id
where m.provider_key = 'muapi';

-- 7. Lecture du catalogue utilisateur ---------------------------------------
create or replace function public.studio_shop_categories()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  if auth.role() is distinct from 'service_role' and auth.uid() is null then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'category_key', c.category_key,
      'label', c.label_fr,
      'description', c.description,
      'icon', c.icon,
      'sort_order', c.sort_order,
      'open', c.is_open and s.listed > 0,
      'listed', s.listed,
      'generation_ready', s.ready
    ) order by c.sort_order)
    from saas_ugc.studio_commercial_categories c
    join lateral (
      select
        count(*) filter (where v.visibility in ('listed', 'published')) as listed,
        count(*) filter (where v.visibility = 'published' and v.verified and v.enabled) as ready
      from saas_ugc.studio_commercial_catalog_v v
      where v.category_key = c.category_key
    ) s on true
  ), '[]'::jsonb);
end $$;

create or replace function public.studio_shop_models(
  p_category text default ''::text,
  p_tier text default ''::text,
  p_query text default ''::text,
  p_limit integer default 24,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  if auth.role() is distinct from 'service_role' and auth.uid() is null then raise exception 'forbidden'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 60 or p_offset is null or p_offset < 0 or p_offset > 5000 then
    raise exception 'invalid_pagination';
  end if;
  if p_tier is null or p_tier not in ('', 'economy', 'standard', 'premium') then raise exception 'invalid_tier'; end if;
  if p_query is null or length(p_query) > 200 then raise exception 'invalid_query'; end if;
  return jsonb_build_object(
    'total', (select count(*) from saas_ugc.studio_commercial_catalog_v v
      where v.visibility in ('listed', 'published')
        and (p_category = '' or v.category_key = p_category)
        and (p_tier = '' or v.tier = p_tier)
        and (p_query = '' or strpos(lower(v.display_name || ' ' || v.provider_model_id), lower(p_query)) > 0)),
    'items', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.ready desc, x.sort_order, x.display_name)
      from (
        select v.provider_model_id, v.display_name, v.category_key, v.tier, v.description,
          v.provider_category, v.output_kind, v.billing,
          (v.visibility = 'published' and v.verified and v.enabled) as ready,
          case
            when v.visibility = 'published' and v.verified and v.enabled then 'operational'
            when v.visibility = 'published' then 'validation_pending'
            else 'soon'
          end as availability,
          (v.billing = 'free') as free
        from saas_ugc.studio_commercial_catalog_v v
        where v.visibility in ('listed', 'published')
          and (p_category = '' or v.category_key = p_category)
          and (p_tier = '' or v.tier = p_tier)
          and (p_query = '' or strpos(lower(v.display_name || ' ' || v.provider_model_id), lower(p_query)) > 0)
        order by (v.visibility = 'published' and v.verified and v.enabled) desc, v.sort_order, v.display_name
        limit p_limit offset p_offset
      ) x
    ), '[]'::jsonb)
  );
end $$;

-- Identifiants publiés : le moteur s'en sert pour ne jamais exposer les 903
-- modèles fournisseur à un client.
create or replace function public.studio_shop_published_ids()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  if auth.role() is distinct from 'service_role' and auth.uid() is null then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(v.provider_model_id order by v.provider_model_id)
    from saas_ugc.studio_commercial_catalog_v v
    where v.visibility in ('listed', 'published')
  ), '[]'::jsonb);
end $$;

-- 8. Administration du catalogue et des prix --------------------------------
create or replace function public.studio_admin_catalog_list(
  p_query text default ''::text,
  p_category text default ''::text,
  p_tier text default ''::text,
  p_visibility text default ''::text,
  p_after text default ''::text,
  p_limit integer default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare result jsonb;
begin
  perform ugc_private.reelora_assert_admin();
  if p_limit is null or p_limit < 1 or p_limit > 100 then raise exception 'invalid_limit'; end if;
  if p_visibility is null or p_visibility not in ('', 'draft', 'listed', 'published', 'hidden') then raise exception 'invalid_visibility'; end if;
  if p_tier is null or p_tier not in ('', 'economy', 'standard', 'premium') then raise exception 'invalid_tier'; end if;
  if p_query is null or length(p_query) > 200 or p_after is null or length(p_after) > 160 then raise exception 'invalid_filter'; end if;

  with rows as (
    select v.*
    from saas_ugc.studio_commercial_catalog_v v
    where (p_query = '' or strpos(lower(v.display_name || ' ' || v.provider_model_id || ' ' || v.provider_category), lower(p_query)) > 0)
      and (p_category = '' or v.category_key = p_category)
      and (p_tier = '' or v.tier = p_tier)
      and (p_visibility = '' or v.visibility = p_visibility)
      and v.provider_model_id collate "C" > p_after collate "C"
    order by v.provider_model_id collate "C"
    limit p_limit
  ), counts as (
    select
      count(*) filter (where visibility = 'draft') as draft,
      count(*) filter (where visibility = 'listed') as listed,
      count(*) filter (where visibility = 'published') as published,
      count(*) filter (where visibility = 'hidden') as hidden,
      count(*) filter (where visibility = 'published' and verified and enabled) as operational,
      count(*) filter (where priced) as priced,
      count(*) as total
    from saas_ugc.studio_commercial_catalog_v
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object(
      'provider_model_id', r.provider_model_id,
      'display_name', r.display_name,
      'provider_name', r.provider_name,
      'provider_category', r.provider_category,
      'category_key', r.category_key,
      'tier', r.tier,
      'visibility', r.visibility,
      'description', r.description,
      'priced', r.priced,
      'verified', r.verified,
      'enabled', r.enabled,
      'integration_prepared', r.integration_prepared,
      'output_kind', r.output_kind,
      'billing', r.billing,
      'max_cost_usd', r.max_cost_usd,
      'margin_target', coalesce(r.margin_target, s.margin_target)
    ) order by r.provider_model_id collate "C") from rows r cross join saas_ugc.studio_pricing_settings s), '[]'::jsonb),
    'counts', to_jsonb((select c from counts c)),
    'pricing', (select jsonb_build_object(
      'margin_target', s.margin_target, 'usd_to_xof', s.usd_to_xof,
      'credit_value_xof', s.credit_value_xof, 'processing_cost_usd', s.processing_cost_usd,
      'updated_at', s.updated_at) from saas_ugc.studio_pricing_settings s),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('category_key', c.category_key, 'label', c.label_fr, 'open', c.is_open) order by c.sort_order)
      from saas_ugc.studio_commercial_categories c), '[]'::jsonb)
  ) into result;
  return result;
end $$;

create or replace function public.studio_admin_catalog_save(
  p_provider_model_id text,
  p_category_key text,
  p_tier text,
  p_visibility text,
  p_commercial_name text default null,
  p_description text default null,
  p_sort_order integer default 100
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare m saas_ugc.studio_ai_models%rowtype; before_row jsonb; after_row jsonb; v_verified boolean; v_priced boolean;
begin
  perform ugc_private.reelora_assert_admin();
  if p_provider_model_id is null or length(p_provider_model_id) > 160 then raise exception 'invalid_model'; end if;
  if p_tier not in ('economy', 'standard', 'premium') then raise exception 'invalid_tier'; end if;
  if p_visibility not in ('draft', 'listed', 'published', 'hidden') then raise exception 'invalid_visibility'; end if;
  if p_sort_order is null or p_sort_order < 0 or p_sort_order > 10000 then raise exception 'invalid_sort'; end if;
  if p_commercial_name is not null and length(p_commercial_name) > 120 then raise exception 'invalid_name'; end if;
  if p_description is not null and length(p_description) > 1000 then raise exception 'invalid_description'; end if;

  select * into m from saas_ugc.studio_ai_models where provider_key = 'muapi' and provider_model_id = p_provider_model_id;
  if not found then raise exception 'model_not_found'; end if;
  if not exists (select 1 from saas_ugc.studio_commercial_categories where category_key = p_category_key) then
    raise exception 'invalid_category';
  end if;

  select verified, priced into v_verified, v_priced from saas_ugc.studio_commercial_catalog_v where id = m.id;
  -- Publier une génération sans validation payante réelle est refusé : le
  -- modèle peut seulement être listé (« bientôt »).
  if p_visibility = 'published' and not coalesce(v_verified, false) then
    raise exception 'model_not_verified';
  end if;
  if p_visibility in ('listed', 'published') and not coalesce(v_priced, false) then
    raise exception 'model_not_priced';
  end if;

  select to_jsonb(cm) into before_row from saas_ugc.studio_commercial_models cm where cm.model_id = m.id;
  insert into saas_ugc.studio_commercial_models
    (model_id, category_key, tier, visibility, commercial_name, commercial_description, sort_order, updated_at, updated_by)
  values
    (m.id, p_category_key, p_tier, p_visibility, nullif(trim(coalesce(p_commercial_name, '')), ''),
     nullif(trim(coalesce(p_description, '')), ''), p_sort_order, now(), auth.uid())
  on conflict (model_id) do update set
    category_key = excluded.category_key,
    tier = excluded.tier,
    visibility = excluded.visibility,
    commercial_name = excluded.commercial_name,
    commercial_description = excluded.commercial_description,
    sort_order = excluded.sort_order,
    updated_at = now(),
    updated_by = auth.uid();

  select to_jsonb(cm) into after_row from saas_ugc.studio_commercial_models cm where cm.model_id = m.id;
  insert into saas_ugc.studio_commercial_history (model_id, action, before, after, actor)
  values (m.id, 'catalog_update', before_row, after_row, auth.uid());

  return jsonb_build_object('model_id', m.id, 'provider_model_id', m.provider_model_id, 'saved', true,
    'before', before_row, 'after', after_row);
end $$;

create or replace function public.studio_admin_catalog_bulk(
  p_provider_model_ids text[],
  p_visibility text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare v_saved integer := 0; v_skipped integer := 0; v_id text;
begin
  perform ugc_private.reelora_assert_admin();
  if p_visibility not in ('draft', 'listed', 'hidden') then raise exception 'invalid_visibility'; end if;
  if p_provider_model_ids is null or cardinality(p_provider_model_ids) < 1 or cardinality(p_provider_model_ids) > 200 then
    raise exception 'invalid_selection';
  end if;
  foreach v_id in array p_provider_model_ids loop
    begin
      perform public.studio_admin_catalog_save(v_id,
        (select category_key from saas_ugc.studio_commercial_catalog_v where provider_model_id = v_id),
        'standard', p_visibility, null, null, 100);
      v_saved := v_saved + 1;
    exception when others then
      v_skipped := v_skipped + 1;
    end;
  end loop;
  return jsonb_build_object('saved', v_saved, 'skipped', v_skipped);
end $$;

create or replace function public.studio_admin_catalog_history(p_provider_model_id text, p_limit integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare m_id uuid;
begin
  perform ugc_private.reelora_assert_admin();
  if p_limit is null or p_limit < 1 or p_limit > 100 then raise exception 'invalid_limit'; end if;
  select id into m_id from saas_ugc.studio_ai_models where provider_key = 'muapi' and provider_model_id = p_provider_model_id;
  if m_id is null then raise exception 'model_not_found'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('action', h.action, 'before', h.before, 'after', h.after,
      'actor', h.actor, 'created_at', h.created_at) order by h.created_at desc)
    from (select * from saas_ugc.studio_commercial_history where model_id = m_id order by created_at desc limit p_limit) h
  ), '[]'::jsonb);
end $$;

create or replace function public.studio_admin_pricing()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  perform ugc_private.reelora_assert_admin();
  return (
    select jsonb_build_object('margin_target', s.margin_target, 'usd_to_xof', s.usd_to_xof,
      'credit_value_xof', s.credit_value_xof, 'processing_cost_usd', s.processing_cost_usd,
      'updated_at', s.updated_at,
      'history', coalesce((select jsonb_agg(jsonb_build_object('margin_target', h.margin_target,
        'usd_to_xof', h.usd_to_xof, 'credit_value_xof', h.credit_value_xof,
        'processing_cost_usd', h.processing_cost_usd, 'changed_at', h.changed_at) order by h.changed_at desc)
        from (select * from saas_ugc.studio_pricing_history order by changed_at desc limit 20) h), '[]'::jsonb))
    from saas_ugc.studio_pricing_settings s
  );
end $$;

create or replace function public.studio_admin_pricing_set(
  p_margin_target numeric,
  p_usd_to_xof numeric,
  p_credit_value_xof numeric,
  p_processing_cost_usd numeric
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
begin
  perform ugc_private.reelora_assert_admin();
  if p_margin_target is null or p_margin_target < 0 or p_margin_target >= 1 then raise exception 'invalid_margin'; end if;
  if p_usd_to_xof is null or p_usd_to_xof <= 0 or p_usd_to_xof > 100000 then raise exception 'invalid_rate'; end if;
  if p_credit_value_xof is null or p_credit_value_xof <= 0 or p_credit_value_xof > 100000 then raise exception 'invalid_credit_value'; end if;
  if p_processing_cost_usd is null or p_processing_cost_usd < 0 or p_processing_cost_usd > 100 then raise exception 'invalid_processing_cost'; end if;

  update saas_ugc.studio_pricing_settings
    set margin_target = p_margin_target, usd_to_xof = p_usd_to_xof,
        credit_value_xof = p_credit_value_xof, processing_cost_usd = p_processing_cost_usd,
        updated_at = now(), updated_by = auth.uid()
    where id;
  insert into saas_ugc.studio_pricing_history
    (margin_target, usd_to_xof, credit_value_xof, processing_cost_usd, changed_by)
  values (p_margin_target, p_usd_to_xof, p_credit_value_xof, p_processing_cost_usd, auth.uid());
  return public.studio_admin_pricing();
end $$;

-- 9. Les devis utilisent la règle de marge ---------------------------------
create or replace function public.studio_runtime_issue_quote(p_user_id uuid, p_model_id uuid, p_params jsonb, p_cost numeric, p_hash text, p_revision integer)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  c saas_ugc.studio_runtime_configs%rowtype;
  q saas_ugc.studio_runtime_quotes%rowtype;
  v_credits integer;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;

  select * into c from saas_ugc.studio_runtime_configs where model_id = p_model_id;
  if not found
     or not c.enabled
     or c.verified_hash is distinct from ugc_private.studio_spec_hash(p_model_id)
     or c.verified_at is null
     or c.revision is distinct from p_revision
     or c.verified_hash is distinct from p_hash
     or c.max_cost_usd is null
     or c.max_cost_usd <= 0
     or p_cost is null
     or p_cost < 0
     or p_cost > c.max_cost_usd
     or (c.billing = 'free' and p_cost <> 0)
     or (c.billing <> 'free' and p_cost <= 0)
  then
    raise exception 'quote_unavailable';
  end if;

  if not (select enabled from saas_ugc.studio_runtime_limits where id) then
    raise exception 'runtime_disabled';
  end if;

  v_credits := case when c.billing = 'free' then 0 else ugc_private.studio_credits_for_margin(p_cost) end;

  insert into saas_ugc.studio_runtime_quotes
    (user_id, model_id, params, spec_hash, config_revision, credits, estimated_usd, pricing_version)
  values
    (p_user_id, p_model_id, p_params, p_hash, p_revision, v_credits, p_cost, 'marge60-v2')
  returning * into q;

  return jsonb_build_object(
    'quote_id', q.id,
    'credits', q.credits,
    'expires_at', q.expires_at,
    'cost_usd', q.estimated_usd,
    'pricing_version', q.pricing_version
  );
end $$;

create or replace function public.studio_admin_validation_quote(p_model_id uuid, p_params jsonb, p_cost numeric)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  m saas_ugc.studio_ai_models%rowtype;
  c saas_ugc.studio_runtime_configs%rowtype;
  i saas_ugc.studio_model_integrations%rowtype;
  q saas_ugc.studio_runtime_quotes%rowtype;
  v_credits integer;
begin
  perform ugc_private.reelora_assert_admin();

  select * into m from saas_ugc.studio_ai_models where id = p_model_id;
  if not found or m.provider_key <> 'muapi' or m.account_access is distinct from 'available'
     or not m.public_catalog_present or m.provider_enabled is not true or m.coming_soon is true
  then raise exception 'model_unavailable'; end if;

  select * into i from saas_ugc.studio_model_integrations where model_id = p_model_id;
  if not found or i.status is distinct from 'integration_prepared'
     or i.spec_hash is distinct from ugc_private.studio_spec_hash(p_model_id)
  then raise exception 'validation_not_ready'; end if;

  select * into c from saas_ugc.studio_runtime_configs where model_id = p_model_id;
  if not found or c.max_cost_usd is null or c.max_cost_usd <= 0 or c.estimate_path is null
     or (c.verified_at is not null and c.verified_hash is distinct from ugc_private.studio_spec_hash(p_model_id))
  then raise exception 'validation_not_ready'; end if;

  if p_cost is null or p_cost <= 0 or p_cost > c.max_cost_usd then
    raise exception 'quote_unavailable';
  end if;
  if p_params is null or jsonb_typeof(p_params) <> 'object' or octet_length(p_params::text) > 131072 then
    raise exception 'quote_unavailable';
  end if;

  v_credits := case when c.billing = 'free' then 0 else ugc_private.studio_credits_for_margin(p_cost) end;

  insert into saas_ugc.studio_runtime_quotes
    (user_id, model_id, params, spec_hash, config_revision, credits, estimated_usd, pricing_version)
  values
    (uid, p_model_id, p_params, ugc_private.studio_spec_hash(p_model_id), c.revision,
     v_credits, p_cost, 'admin-validation-v2')
  returning * into q;

  return jsonb_build_object(
    'quote_id', q.id,
    'model_id', p_model_id,
    'provider_model_id', m.provider_model_id,
    'display_name', m.display_name,
    'category', m.category,
    'credits', q.credits,
    'cost_usd', q.estimated_usd,
    'pricing_version', q.pricing_version,
    'expires_at', q.expires_at,
    'balance', coalesce((select w.available_balance from saas_ugc.ugc_wallets w where w.user_id = uid), 0)
  );
end $$;

create or replace function public.studio_runtime_start(p_quote_id uuid, p_request_key uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  q saas_ugc.studio_runtime_quotes%rowtype;
  c saas_ugc.studio_runtime_configs%rowtype;
  j saas_ugc.studio_runtime_jobs%rowtype;
  lim saas_ugc.studio_runtime_limits%rowtype;
  ctx jsonb;
  jid uuid := gen_random_uuid();
  v_mode text := ugc_private.studio_billing_mode();
  v_available bigint;
begin
  ctx := public.studio_runtime_access();
  perform pg_advisory_xact_lock(hashtext('studio-start-' || uid::text));

  select * into j from saas_ugc.studio_runtime_jobs
   where user_id = uid and (request_key = p_request_key or quote_id = p_quote_id);
  if found then return jsonb_build_object('id', j.id, 'new', false); end if;

  select * into q from saas_ugc.studio_runtime_quotes
   where id = p_quote_id and user_id = uid for update;
  if not found or q.expires_at <= now() then raise exception 'quote_expired'; end if;

  select * into c from saas_ugc.studio_runtime_configs where model_id = q.model_id for update;
  if not found
     or not c.enabled
     or c.max_cost_usd is null
     or c.max_cost_usd <= 0
     or c.verified_at is null
     or c.verified_hash is distinct from ugc_private.studio_spec_hash(q.model_id)
     or c.verified_hash is distinct from q.spec_hash
     or c.revision <> q.config_revision
     or q.credits <> (case when c.billing = 'free' then 0 else ugc_private.studio_credits_for_margin(q.estimated_usd) end)
     or (v_mode <> 'credits' and not ((ctx->>'plan') = any (c.allowed_plans)))
  then raise exception 'model_unavailable'; end if;

  if not exists (select 1 from saas_ugc.studio_ai_models
                  where id = q.model_id and account_access = 'available'
                    and public_catalog_present and provider_enabled is true
                    and coming_soon is not true)
  then raise exception 'model_unavailable'; end if;

  select * into lim from saas_ugc.studio_runtime_limits where id for update;
  if not lim.enabled or q.estimated_usd > c.max_cost_usd then raise exception 'runtime_disabled'; end if;

  if (select count(*) from saas_ugc.studio_runtime_jobs
       where user_id = uid and status in ('submitting', 'processing', 'uncertain')) >= 3
  then raise exception 'concurrency_limit'; end if;

  if q.credits > 0 then
    v_available := coalesce((select w.available_balance from saas_ugc.ugc_wallets w where w.user_id = uid), 0);
    if v_available < q.credits then raise exception 'insufficient_credits'; end if;
  end if;

  if v_mode <> 'credits' then
    perform public.reelora_consume_quota(c.quota_kind, jid, '{"source":"studio_universal"}'::jsonb);
  end if;

  if q.credits > 0 then
    perform ugc_private.apply_wallet_delta(uid, 'reserve', -q.credits::bigint, q.credits::bigint,
      'studio:reserve:' || jid::text, 'Réservation Studio universel',
      jsonb_build_object('studio_job_id', jid));
  end if;

  insert into saas_ugc.studio_runtime_jobs
    (id, user_id, workspace_id, quote_id, request_key, model_id, status, credits, estimated_usd, quota_kind)
  values
    (jid, uid, (ctx->>'workspace_id')::uuid, q.id, p_request_key, q.model_id, 'submitting',
     q.credits, q.estimated_usd, c.quota_kind);
  update saas_ugc.studio_runtime_jobs set output_kind = c.output_kind where id = jid;
  return jsonb_build_object('id', jid, 'new', true);
end $$;

-- 10. Droits : aucune de ces fonctions n'est ouverte à `anon` --------------
revoke all on function public.studio_shop_categories() from public, anon;
revoke all on function public.studio_shop_models(text, text, text, integer, integer) from public, anon;
revoke all on function public.studio_shop_published_ids() from public, anon;
revoke all on function public.studio_admin_catalog_list(text, text, text, text, text, integer) from public, anon;
revoke all on function public.studio_admin_catalog_save(text, text, text, text, text, text, integer) from public, anon;
revoke all on function public.studio_admin_catalog_bulk(text[], text) from public, anon;
revoke all on function public.studio_admin_catalog_history(text, integer) from public, anon;
revoke all on function public.studio_admin_pricing() from public, anon;
revoke all on function public.studio_admin_pricing_set(numeric, numeric, numeric, numeric) from public, anon;
revoke all on function ugc_private.studio_credits_for_margin(numeric) from public, anon, authenticated;

grant execute on function public.studio_shop_categories() to authenticated;
grant execute on function public.studio_shop_models(text, text, text, integer, integer) to authenticated;
grant execute on function public.studio_shop_published_ids() to authenticated;
grant execute on function public.studio_admin_catalog_list(text, text, text, text, text, integer) to authenticated;
grant execute on function public.studio_admin_catalog_save(text, text, text, text, text, text, integer) to authenticated;
grant execute on function public.studio_admin_catalog_bulk(text[], text) to authenticated;
grant execute on function public.studio_admin_catalog_history(text, integer) to authenticated;
grant execute on function public.studio_admin_pricing() to authenticated;
grant execute on function public.studio_admin_pricing_set(numeric, numeric, numeric, numeric) to authenticated;

alter table saas_ugc.studio_pricing_settings enable row level security;
alter table saas_ugc.studio_commercial_categories enable row level security;
alter table saas_ugc.studio_commercial_models enable row level security;
alter table saas_ugc.studio_commercial_history enable row level security;
alter table saas_ugc.studio_pricing_history enable row level security;
