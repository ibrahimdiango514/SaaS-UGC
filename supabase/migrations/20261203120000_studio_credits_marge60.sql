-- -----------------------------------------------------------------------------
-- Studio SORAHNEX — crédits à 60 % de marge, packs sans remise, curseur au même
-- prix par crédit, crédits par modèle administrables (date + auteur).
--
-- Périmètre STRICT : `saas_ugc.*` uniquement. Aucune table, aucun portefeuille
-- et aucune règle de `saas_business.*` (SORAHNEX Grow) n'est lue ni modifiée.
-- Additif et rejouable. Ne déploie rien : les valeurs de crédits ci-dessous sont
-- celles demandées par écrit le 2026-12-03 (50 / 150 / 350 crédits). Aucun
-- encaissement, aucune activation `studio_enabled`, aucun paiement simulé.
-- -----------------------------------------------------------------------------

-- 1. Grille commerciale : marge 60 %, packs sans remise, curseur à 5 000 FCFA -----
do $$
declare
  cfg jsonb;
  packs jsonb := jsonb_build_array(
    jsonb_build_object('pack_key', 'creator', 'label', 'Essentiel', 'price_xof', 5000, 'credits', 50, 'recommended', false),
    jsonb_build_object('pack_key', 'pro_creator', 'label', 'Créateur', 'price_xof', 15000, 'credits', 150, 'recommended', true),
    jsonb_build_object('pack_key', 'studio_business', 'label', 'Studio', 'price_xof', 35000, 'credits', 350, 'recommended', false)
  );
begin
  select setting_value into cfg
    from saas_ugc.ugc_app_settings
   where setting_key = 'studio_pricing_config'
   for update;
  if cfg is null then return; end if;

  -- Rien à faire si la grille est déjà exactement celle demandée.
  if cfg->'packs' = packs
     and (cfg->>'target_margin_percent')::numeric = 60
     and (cfg->'custom_recharge'->>'min_xof')::numeric = 5000
     and (cfg->'custom_recharge'->>'max_xof')::numeric = 350000
     and (cfg->'custom_recharge'->>'step_xof')::numeric = 1000 then
    return;
  end if;

  update saas_ugc.ugc_app_settings
     set setting_value = cfg || jsonb_build_object(
           'target_margin_percent', 60,
           'packs', packs,
           'custom_recharge', jsonb_build_object('min_xof', 5000, 'max_xof', 350000, 'step_xof', 1000)
         ),
         updated_at = now()
   where setting_key = 'studio_pricing_config';
end $$;

-- 2. Coût par crédit et calcul serveur -----------------------------------------
-- coût par crédit = (1 − 0,60) × 100 ÷ 620 USD ; crédits = plafond((coût + 0,01)
-- ÷ coût par crédit), minimum 1. Le navigateur ne calcule jamais ce prix.
create or replace function ugc_private.studio_credit_price(p_cost_usd numeric)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  cfg jsonb;
  usd_xof numeric;
  credit_xof numeric;
  margin numeric;
  processing numeric;
  credit_cost_usd numeric;
  credits integer;
begin
  if p_cost_usd is null or p_cost_usd <= 0 or p_cost_usd > 1000 then
    raise exception 'cost_out_of_range';
  end if;
  select setting_value into cfg
    from saas_ugc.ugc_app_settings
   where setting_key = 'studio_pricing_config';
  if cfg is null then raise exception 'studio_pricing_not_configured'; end if;

  usd_xof := (cfg->>'usd_to_xof')::numeric;
  credit_xof := (cfg->>'credit_value_xof')::numeric;
  margin := (cfg->>'target_margin_percent')::numeric;
  processing := coalesce((cfg->>'processing_cost_usd')::numeric, 0);
  -- La marge doit laisser une part strictement positive du prix au coût.
  if usd_xof is null or credit_xof is null or margin is null
     or usd_xof <= 0 or credit_xof <= 0 or margin < 0 or margin >= 100 or processing < 0 then
    raise exception 'studio_pricing_not_configured';
  end if;

  credit_cost_usd := credit_xof * (1 - margin / 100) / usd_xof;
  if credit_cost_usd <= 0 then raise exception 'studio_pricing_not_configured'; end if;

  credits := ceil((p_cost_usd + processing) / credit_cost_usd)::integer;
  if credits < 1 or credits > 1000000 then raise exception 'credit_price_out_of_range'; end if;
  return credits;
end $$;

revoke all on function ugc_private.studio_credit_price(numeric) from public, anon, authenticated;

-- 3. Grille administrable : refuse toute remise ---------------------------------
-- Chaque pack doit valoir exactement `credits × valeur du crédit` : aucun pack ne
-- peut vendre le crédit moins cher qu'un autre ni moins cher que le curseur.
create or replace function public.studio_admin_set_credit_grid(p_config jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_credit_value numeric;
  v_packs jsonb;
begin
  perform ugc_private.reelora_assert_admin();

  v_credit_value := (p_config->>'credit_value_xof')::numeric;
  v_packs := coalesce(p_config->'packs', '[]'::jsonb);

  if v_credit_value is null or v_credit_value <= 0 or v_credit_value > 1000000 then
    raise exception 'invalid_credit_value';
  end if;
  if jsonb_array_length(v_packs) = 0 then raise exception 'packs_required'; end if;
  if exists (
    select 1 from jsonb_array_elements(v_packs) p
     where coalesce((p.value->>'price_xof')::numeric, 0) <= 0
        or coalesce((p.value->>'credits')::numeric, 0) <= 0
  ) then
    raise exception 'invalid_pack_values';
  end if;
  -- Aucune remise : prix du pack = nombre de crédits × valeur d'un crédit.
  if exists (
    select 1 from jsonb_array_elements(v_packs) p
     where (p.value->>'credits') !~ '^[0-9]{1,7}$'
        or (p.value->>'price_xof')::numeric
           <> (p.value->>'credits')::numeric * v_credit_value
  ) then
    raise exception 'pack_ladder_must_be_flat';
  end if;

  select setting_value into v_old
    from saas_ugc.ugc_app_settings
   where setting_key = 'studio_pricing_config'
   for update;

  insert into saas_ugc.ugc_app_settings(setting_key, setting_value, description)
  values ('studio_pricing_config', p_config, 'Grille tarifaire du Studio VYORA')
  on conflict (setting_key) do update
    set setting_value = excluded.setting_value, updated_at = now();

  insert into saas_ugc.ugc_audit_logs(actor_user_id, action, target_type, target_id, details)
  values ((select auth.uid()), 'set_studio_credit_grid', 'setting', 'studio_pricing_config',
          jsonb_build_object('previous', coalesce(v_old, '{}'::jsonb), 'new', p_config));
  return true;
end $$;

revoke all on function public.studio_admin_set_credit_grid(jsonb) from public, anon;
grant execute on function public.studio_admin_set_credit_grid(jsonb) to authenticated, service_role;

-- 4. Journal des crédits par modèle : date et auteur à chaque modification --------
create table if not exists saas_ugc.studio_model_credit_changes (
  id uuid primary key default gen_random_uuid(),
  model_id uuid not null references saas_ugc.studio_ai_models(id) on delete cascade,
  provider_model_id text not null,
  previous_credits integer check (previous_credits is null or previous_credits between 1 and 1000000),
  new_credits integer not null check (new_credits between 1 and 1000000),
  note text check (note is null or char_length(note) <= 300),
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_email text,
  created_at timestamptz not null default now()
);
create index if not exists studio_model_credit_changes_model_idx
  on saas_ugc.studio_model_credit_changes(model_id, created_at desc);

alter table saas_ugc.studio_model_credit_changes enable row level security;
revoke all on saas_ugc.studio_model_credit_changes from public, anon, authenticated;

-- 5. Lecture administrateur : prix publié ou « Prix non publié », crédits, auteur --
create or replace function public.studio_admin_model_credits(
  p_query text default '', p_after text default '', p_limit integer default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_query text := trim(coalesce(p_query, ''));
  v_after text := coalesce(p_after, '');
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
begin
  perform ugc_private.reelora_assert_admin();
  if char_length(v_query) > 200 or char_length(v_after) > 160 then
    raise exception 'invalid_filter';
  end if;

  return (
    with base as (
      select m.id, m.provider_model_id, m.display_name, m.category,
             case when coalesce(m.provider_pricing->>'cost_usd', '')
                       ~ '^[0-9]{1,6}(\.[0-9]{1,6})?$'
                  then (m.provider_pricing->>'cost_usd')::numeric end as cost_usd
        from saas_ugc.studio_ai_models m
       where m.provider_key = 'muapi'
         and (v_query = ''
              or strpos(lower(m.provider_model_id || ' ' || m.display_name || ' ' || m.category),
                        lower(v_query)) > 0)
    ), rows as (
      select b.*, c.credits as stored_credits, c.updated_at as config_updated_at,
             l.created_at as changed_at, l.actor_email as changed_by,
             l.previous_credits, l.new_credits
        from base b
        left join saas_ugc.studio_runtime_configs c on c.model_id = b.id
        left join lateral (
          select x.created_at, x.actor_email, x.previous_credits, x.new_credits
            from saas_ugc.studio_model_credit_changes x
           where x.model_id = b.id
           order by x.created_at desc
           limit 1
        ) l on true
    ), page as (
      select * from rows
       where provider_model_id collate "C" > v_after collate "C"
       order by provider_model_id collate "C"
       limit v_limit
    )
    select jsonb_build_object(
      'total', (select count(*) from rows),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
          'provider_model_id', p.provider_model_id,
          'display_name', p.display_name,
          'category', p.category,
          'cost_usd', p.cost_usd,
          'price_published', p.cost_usd is not null and p.cost_usd > 0,
          'credits', p.stored_credits,
          'updated_at', p.config_updated_at,
          'last_change', case
            when p.changed_at is null then null
            else jsonb_build_object(
              'at', p.changed_at,
              'actor_email', p.changed_by,
              'previous_credits', p.previous_credits,
              'new_credits', p.new_credits
            ) end
        ) order by p.provider_model_id collate "C")
          from page p
      ), '[]'::jsonb),
      'next_cursor', case when (select count(*) from page) = v_limit
        then (select provider_model_id from page order by provider_model_id collate "C" desc limit 1)
        else null end
    )
  );
end $$;

revoke all on function public.studio_admin_model_credits(text, text, integer) from public, anon;
grant execute on function public.studio_admin_model_credits(text, text, integer) to authenticated;

-- 6. Écriture administrateur d'un crédit par modèle -------------------------------
-- Refus explicite `price_unpublished` : sans prix publié (ou saisi), aucun crédit.
-- Chaque écriture est journalisée avec la date et l'auteur, et invalide la
-- validation payante antérieure (changer un prix ne garde jamais un test périmé).
create or replace function public.studio_admin_set_model_credits(
  p_provider_model_id text, p_credits integer, p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_model uuid;
  v_cost numeric;
  v_previous integer;
  v_email text;
  v_at timestamptz := now();
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  perform ugc_private.reelora_assert_admin();
  if p_provider_model_id is null
     or char_length(trim(p_provider_model_id)) = 0
     or char_length(p_provider_model_id) > 160 then
    raise exception 'invalid_model';
  end if;
  if p_credits is null or p_credits < 1 or p_credits > 1000000 then
    raise exception 'invalid_credits';
  end if;
  if v_note is not null and char_length(v_note) > 300 then
    raise exception 'invalid_note';
  end if;

  select m.id,
         case when coalesce(m.provider_pricing->>'cost_usd', '')
                   ~ '^[0-9]{1,6}(\.[0-9]{1,6})?$'
              then (m.provider_pricing->>'cost_usd')::numeric end
    into v_model, v_cost
    from saas_ugc.studio_ai_models m
   where m.provider_key = 'muapi'
     and m.provider_model_id = p_provider_model_id;
  if v_model is null then raise exception 'unknown_model'; end if;
  if v_cost is null or v_cost <= 0 then raise exception 'price_unpublished'; end if;

  insert into saas_ugc.studio_runtime_configs(model_id) values (v_model)
  on conflict do nothing;
  select credits into v_previous
    from saas_ugc.studio_runtime_configs
   where model_id = v_model
   for update;
  select email into v_email from auth.users where id = (select auth.uid());

  update saas_ugc.studio_runtime_configs
     set credits = p_credits,
         enabled = false,
         verified_hash = null,
         verified_at = null,
         verification_reference = null,
         revision = revision + 1,
         updated_at = v_at
   where model_id = v_model;

  insert into saas_ugc.studio_model_credit_changes(
    model_id, provider_model_id, previous_credits, new_credits, note,
    actor_user_id, actor_email, created_at
  ) values (
    v_model, p_provider_model_id, v_previous, p_credits, v_note,
    (select auth.uid()), v_email, v_at
  );

  insert into saas_ugc.ugc_audit_logs(actor_user_id, action, target_type, target_id, details)
  values ((select auth.uid()), 'set_studio_model_credits', 'model', p_provider_model_id,
          jsonb_build_object('previous_credits', v_previous, 'new_credits', p_credits,
                             'note', v_note, 'changed_at', v_at, 'actor_email', v_email));

  return jsonb_build_object(
    'provider_model_id', p_provider_model_id,
    'previous_credits', v_previous,
    'credits', p_credits,
    'changed_at', v_at,
    'actor_email', v_email
  );
end $$;

revoke all on function public.studio_admin_set_model_credits(text, integer, text) from public, anon;
grant execute on function public.studio_admin_set_model_credits(text, integer, text) to authenticated;
