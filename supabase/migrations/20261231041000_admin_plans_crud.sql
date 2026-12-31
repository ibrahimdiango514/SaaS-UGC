-- Gestion administrative complète des formules (reelora_plans) ---------------
-- Création, modification et activation/désactivation des formules, réservées
-- aux administrateurs, validées côté serveur et journalisées dans
-- ugc_audit_logs (valeurs avant/après). Les formules existantes ne sont pas
-- modifiées par cette migration : elle ajoute uniquement les outils.
--
-- Garde-fous :
-- * plan_key immuable après création ;
-- * activation/désactivation uniquement via la RPC dédiée ;
-- * désactivation refusée si des abonnements actifs utilisent la formule ;
-- * nouvelle formule toujours créée inactive ;
-- * devise unique XOF (devise du système de paiement actuel) ;
-- * limites >= 0 (0 = aucun quota de cette ressource dans la formule).

create or replace function ugc_private.sorahnex_validate_plan(p jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_field text;
  v_features jsonb := coalesce(p -> 'features', '[]'::jsonb);
begin
  if coalesce(p ->> 'plan_key', '') !~ '^[a-z][a-z0-9_]{1,39}$' then
    raise exception 'invalid_plan_key';
  end if;
  if char_length(btrim(coalesce(p ->> 'display_name', ''))) not between 1 and 80 then
    raise exception 'invalid_display_name';
  end if;
  if char_length(coalesce(p ->> 'tagline', '')) > 160 then
    raise exception 'invalid_tagline';
  end if;
  if coalesce(p ->> 'currency', '') <> 'XOF' then
    raise exception 'currency_not_supported';
  end if;
  if (p ->> 'monthly_price_minor') is null
     or (p ->> 'monthly_price_minor') !~ '^-?[0-9]+(\.[0-9]+)?$'
     or (p ->> 'monthly_price_minor')::numeric not between 0 and 100000000000
     or (p ->> 'monthly_price_minor')::numeric <> floor((p ->> 'monthly_price_minor')::numeric) then
    raise exception 'invalid_monthly_price_minor';
  end if;
  foreach v_field in array array['monthly_credits', 'max_projects', 'max_scripts_per_month', 'max_prompts_per_month', 'max_videos_per_month', 'max_avatars'] loop
    if (p ->> v_field) is null
       or (p ->> v_field) !~ '^-?[0-9]+(\.[0-9]+)?$'
       or (p ->> v_field)::numeric not between 0 and 1000000
       or (p ->> v_field)::numeric <> floor((p ->> v_field)::numeric) then
      raise exception 'invalid_%', v_field;
    end if;
  end loop;
  if (p ->> 'sort_order') is null
     or (p ->> 'sort_order') !~ '^-?[0-9]+(\.[0-9]+)?$'
     or (p ->> 'sort_order')::numeric not between 0 and 10000
     or (p ->> 'sort_order')::numeric <> floor((p ->> 'sort_order')::numeric) then
    raise exception 'invalid_sort_order';
  end if;
  if jsonb_typeof(v_features) <> 'array' or jsonb_array_length(v_features) > 30 then
    raise exception 'invalid_features';
  end if;
  if exists (select 1 from jsonb_array_elements(v_features) e where jsonb_typeof(e) <> 'string') then
    raise exception 'invalid_features';
  end if;
  if exists (
    select 1 from jsonb_array_elements_text(v_features) f
    where char_length(btrim(f)) not between 1 and 120
  ) then
    raise exception 'invalid_feature_item';
  end if;
end;
$$;

create or replace function public.reelora_admin_list_plans()
returns table (
  plan_key text, display_name text, tagline text, monthly_price_minor bigint,
  currency text, monthly_credits integer, max_projects integer,
  max_scripts_per_month integer, max_prompts_per_month integer,
  max_videos_per_month integer, max_avatars integer, features jsonb,
  active boolean, sort_order integer, created_at timestamptz,
  updated_at timestamptz, active_subscriptions bigint
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform ugc_private.reelora_assert_admin();
  return query
    select p.plan_key, p.display_name, p.tagline, p.monthly_price_minor, p.currency,
           p.monthly_credits, p.max_projects, p.max_scripts_per_month,
           p.max_prompts_per_month, p.max_videos_per_month, p.max_avatars,
           p.features, p.active, p.sort_order, p.created_at, p.updated_at,
           (select count(*) from public.reelora_subscriptions s
             where s.plan_key = p.plan_key and s.status = 'active')
      from public.reelora_plans p
     order by p.sort_order nulls last, p.plan_key;
end;
$$;

create or replace function public.reelora_admin_create_plan(p_plan jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.reelora_plans%rowtype;
begin
  perform ugc_private.reelora_assert_admin();
  if p_plan is null or jsonb_typeof(p_plan) <> 'object' then
    raise exception 'invalid_plan';
  end if;
  if exists (
    select 1 from jsonb_object_keys(p_plan) k
    where k not in ('plan_key','display_name','tagline','monthly_price_minor','currency',
                   'monthly_credits','max_projects','max_scripts_per_month',
                   'max_prompts_per_month','max_videos_per_month','max_avatars',
                   'features','sort_order')
  ) then
    raise exception 'unknown_field';
  end if;
  perform ugc_private.sorahnex_validate_plan(p_plan);
  if exists (select 1 from public.reelora_plans where plan_key = p_plan ->> 'plan_key') then
    raise exception 'plan_key_exists';
  end if;
  insert into public.reelora_plans (
    plan_key, display_name, tagline, monthly_price_minor, currency, monthly_credits,
    max_projects, max_scripts_per_month, max_prompts_per_month, max_videos_per_month,
    max_avatars, features, active, sort_order, created_at, updated_at
  ) values (
    p_plan ->> 'plan_key',
    btrim(p_plan ->> 'display_name'),
    coalesce(btrim(p_plan ->> 'tagline'), ''),
    (p_plan ->> 'monthly_price_minor')::bigint,
    p_plan ->> 'currency',
    (p_plan ->> 'monthly_credits')::integer,
    (p_plan ->> 'max_projects')::integer,
    (p_plan ->> 'max_scripts_per_month')::integer,
    (p_plan ->> 'max_prompts_per_month')::integer,
    (p_plan ->> 'max_videos_per_month')::integer,
    (p_plan ->> 'max_avatars')::integer,
    coalesce(p_plan -> 'features', '[]'::jsonb),
    false,
    (p_plan ->> 'sort_order')::integer,
    now(), now()
  )
  returning * into v_row;
  insert into saas_ugc.ugc_audit_logs (actor_user_id, action, target_type, target_id, details)
  values ((select auth.uid()), 'create_plan', 'plan', v_row.plan_key,
          jsonb_build_object('after', to_jsonb(v_row)));
  return v_row.plan_key;
end;
$$;

create or replace function public.reelora_admin_update_plan(p_plan_key text, p_patch jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before public.reelora_plans%rowtype;
  v_after public.reelora_plans%rowtype;
  v_merged jsonb;
begin
  perform ugc_private.reelora_assert_admin();
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'invalid_patch';
  end if;
  if (p_patch ->> 'plan_key') is not null and (p_patch ->> 'plan_key') <> p_plan_key then
    raise exception 'plan_key_immutable';
  end if;
  if (p_patch ? 'active') then
    raise exception 'use_activation_rpc';
  end if;
  if exists (
    select 1 from jsonb_object_keys(p_patch) k
    where k not in ('plan_key','display_name','tagline','monthly_price_minor','currency',
                   'monthly_credits','max_projects','max_scripts_per_month',
                   'max_prompts_per_month','max_videos_per_month','max_avatars',
                   'features','sort_order')
  ) then
    raise exception 'unknown_field';
  end if;
  select * into v_before from public.reelora_plans where plan_key = p_plan_key for update;
  if not found then
    raise exception 'plan_not_found';
  end if;
  v_merged := to_jsonb(v_before) || (p_patch - 'plan_key');
  perform ugc_private.sorahnex_validate_plan(v_merged);
  update public.reelora_plans set
    display_name = btrim(v_merged ->> 'display_name'),
    tagline = coalesce(btrim(v_merged ->> 'tagline'), ''),
    monthly_price_minor = (v_merged ->> 'monthly_price_minor')::bigint,
    currency = v_merged ->> 'currency',
    monthly_credits = (v_merged ->> 'monthly_credits')::integer,
    max_projects = (v_merged ->> 'max_projects')::integer,
    max_scripts_per_month = (v_merged ->> 'max_scripts_per_month')::integer,
    max_prompts_per_month = (v_merged ->> 'max_prompts_per_month')::integer,
    max_videos_per_month = (v_merged ->> 'max_videos_per_month')::integer,
    max_avatars = (v_merged ->> 'max_avatars')::integer,
    features = coalesce(v_merged -> 'features', '[]'::jsonb),
    sort_order = (v_merged ->> 'sort_order')::integer,
    updated_at = now()
  where plan_key = p_plan_key
  returning * into v_after;
  insert into saas_ugc.ugc_audit_logs (actor_user_id, action, target_type, target_id, details)
  values ((select auth.uid()), 'update_plan', 'plan', p_plan_key,
          jsonb_build_object('before', to_jsonb(v_before), 'after', to_jsonb(v_after)));
  return true;
end;
$$;

create or replace function public.reelora_admin_set_plan_active(p_plan_key text, p_active boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before public.reelora_plans%rowtype;
  v_after public.reelora_plans%rowtype;
begin
  perform ugc_private.reelora_assert_admin();
  if p_active is null then
    raise exception 'invalid_active';
  end if;
  select * into v_before from public.reelora_plans where plan_key = p_plan_key for update;
  if not found then
    raise exception 'plan_not_found';
  end if;
  if p_active = false and exists (
    select 1 from public.reelora_subscriptions
    where plan_key = p_plan_key and status = 'active'
  ) then
    raise exception 'plan_has_active_subscriptions';
  end if;
  update public.reelora_plans
     set active = p_active, updated_at = now()
   where plan_key = p_plan_key
  returning * into v_after;
  insert into saas_ugc.ugc_audit_logs (actor_user_id, action, target_type, target_id, details)
  values ((select auth.uid()),
          case when p_active then 'activate_plan' else 'deactivate_plan' end,
          'plan', p_plan_key,
          jsonb_build_object('before_active', v_before.active, 'after_active', v_after.active));
  return true;
end;
$$;

revoke all on function public.reelora_admin_list_plans() from public;
revoke all on function public.reelora_admin_create_plan(jsonb) from public;
revoke all on function public.reelora_admin_update_plan(text, jsonb) from public;
revoke all on function public.reelora_admin_set_plan_active(text, boolean) from public;
grant execute on function public.reelora_admin_list_plans() to authenticated;
grant execute on function public.reelora_admin_create_plan(jsonb) to authenticated;
grant execute on function public.reelora_admin_update_plan(text, jsonb) to authenticated;
grant execute on function public.reelora_admin_set_plan_active(text, boolean) to authenticated;
