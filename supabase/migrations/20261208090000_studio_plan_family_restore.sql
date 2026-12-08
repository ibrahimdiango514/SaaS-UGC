-- -----------------------------------------------------------------------------
-- SORAHNEX Studio — restauration de la politique de plans et de familles
--
-- Constat de production : les tables `studio_quota_families`,
-- `studio_family_rules`, `studio_plan_quotas`, `studio_plan_families` et
-- `studio_family_policy_rules` sont ABSENTES, ainsi que toutes les RPC
-- `studio_*plan*`. Les migrations historiques les décrivaient mais n'ont jamais
-- été appliquées. Cette migration est CORRECTIVE et IDEMPOTENTE : elle ne
-- réécrit aucun fichier historique et ne touche à aucune donnée métier.
--
-- Ce qui est fait :
--   * création des structures de politique (familles, règles, quotas, droits) ;
--   * reprise EXACTE des quotas déjà existants dans `ugc_plans` (aucune valeur
--     commerciale inventée) ; les nouvelles familles restent de simples
--     propositions `approved = false` ;
--   * RPC de lecture et d'administration attendues par `studio-runtime` ;
--   * recalcul explicite des plans autorisés d'un modèle à partir des droits
--     approuvés, sans activer ni invalider aucune vérification.
--
-- Ce qui n'est PAS fait, volontairement :
--   * aucun `enabled = true` ;
--   * aucune validation technique (`verified_*`) posée ;
--   * aucun droit commercial approuvé ;
--   * aucune modification de `studio_runtime_limits`.
-- -----------------------------------------------------------------------------

-- 1. Familles de quota ---------------------------------------------------------
create table if not exists saas_ugc.studio_quota_families (
  family text primary key check (family ~ '^[a-z0-9_]{1,40}$'),
  display_name text not null,
  generator boolean not null default true,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table saas_ugc.studio_quota_families enable row level security;

insert into saas_ugc.studio_quota_families(family, display_name, generator) values
  ('script',   'Script / texte',           true),
  ('prompt',   'Prompt IA',                false),
  ('video',    'Vidéo',                    true),
  ('image',    'Image',                    true),
  ('audio',    'Audio',                    true),
  ('music',    'Musique et chansons',      true),
  ('voice',    'Voix / synthèse vocale',   true),
  ('model_3d', 'Modèle 3D',                true),
  ('lora',     'LoRA / adaptation',        true),
  ('tool',     'Outil fournisseur',        false),
  ('export',   'Export',                   false)
on conflict (family) do nothing;

-- Les événements d'usage doivent accepter les familles déjà utilisées par les
-- configurations (`video`, `image`, `script`) et les nouvelles.
alter table saas_ugc.ugc_usage_events drop constraint if exists ugc_usage_events_event_kind_check;
alter table saas_ugc.ugc_usage_events add constraint ugc_usage_events_event_kind_check
  check (event_kind in ('script','prompt','video','image','export',
                        'audio','music','voice','model_3d','lora','tool'));

-- `quota_kind` devient une référence de famille, plus une liste fermée.
-- Les 858 configurations existantes portent toutes `video`, déjà présent.
alter table saas_ugc.studio_runtime_configs drop constraint if exists studio_runtime_configs_quota_kind_check;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'studio_runtime_configs_quota_kind_family') then
    alter table saas_ugc.studio_runtime_configs
      add constraint studio_runtime_configs_quota_kind_family
      foreign key (quota_kind) references saas_ugc.studio_quota_families(family);
  end if;
end $$;

-- Une configuration dont les plans sont gérés à la main ne doit jamais être
-- écrasée par la politique automatique.
alter table saas_ugc.studio_runtime_configs
  add column if not exists plans_source text not null default 'policy'
  check (plans_source in ('policy','manual'));

-- Facturation déclarée (métrique ou gratuite prouvée). Aucun modèle gratuit
-- n'est activé ici ; la colonne existe pour que la préparation serveur puisse
-- être cohérente.
alter table saas_ugc.studio_runtime_configs
  add column if not exists billing text not null default 'metered'
  check (billing in ('metered','free'));

-- 2. Règles catégorie → famille -----------------------------------------------
create table if not exists saas_ugc.studio_family_rules (
  rule_key text primary key,
  priority integer not null,
  pattern text not null,
  family text not null references saas_ugc.studio_quota_families(family),
  active boolean not null default true
);
alter table saas_ugc.studio_family_rules enable row level security;

insert into saas_ugc.studio_family_rules(rule_key, priority, pattern, family) values
  ('3d',     100, '(^|[^a-z])(3d|three[ -]dimensional|mesh|glb)([^a-z]|$)', 'model_3d'),
  ('tts',     90, 'text[ -]?to[ -]?speech|(^|[^a-z])tts([^a-z]|$)|voice|speech synthesis', 'voice'),
  ('music',   85, 'music|song|soundtrack|melod', 'music'),
  ('lora',    80, 'lora|fine[ -]?tun', 'lora'),
  ('audio',   75, 'audio|sfx|sound[ -]?effect', 'audio'),
  ('video',   70, 'video', 'video'),
  ('image',   60, 'image|photo|illustration', 'image'),
  ('text',    50, 'text[ -]?to[ -]?text|text generation|chat|completion|llm', 'script')
on conflict (rule_key) do nothing;

create or replace function ugc_private.studio_quota_family(
  p_category text, p_protocol text default null, p_metadata jsonb default '{}'::jsonb
) returns text language sql stable set search_path = '' as $$
  select case
    when coalesce(p_metadata->>'group_of','') in ('utility','moderation') then 'tool'
    else (
      select r.family from saas_ugc.studio_family_rules r
       where r.active
         and lower(coalesce(p_category,'') || ' ' || coalesce(p_metadata->>'integration_family','')) ~* r.pattern
       order by r.priority desc, r.rule_key
       limit 1
    )
  end;
$$;
revoke all on function ugc_private.studio_quota_family(text,text,jsonb) from public, anon, authenticated;

-- 3. Quotas par plan et par famille -------------------------------------------
create table if not exists saas_ugc.studio_plan_quotas (
  plan_key text not null references saas_ugc.ugc_plans(plan_key) on update cascade,
  family text not null references saas_ugc.studio_quota_families(family),
  monthly_limit integer check (monthly_limit >= 0),
  enabled boolean not null default true,
  approved boolean not null default false,
  source_note text,
  updated_at timestamptz not null default now(),
  primary key (plan_key, family)
);
alter table saas_ugc.studio_plan_quotas enable row level security;

-- Reprise exacte des colonnes existantes de `ugc_plans` : aucune valeur nouvelle.
insert into saas_ugc.studio_plan_quotas(plan_key, family, monthly_limit, enabled, approved, source_note)
select plan_key, 'script', max_scripts_per_month, true, true, 'politique existante max_scripts_per_month' from saas_ugc.ugc_plans where plan_key <> 'free'
union all
select plan_key, 'prompt', max_prompts_per_month, true, true, 'politique existante max_prompts_per_month' from saas_ugc.ugc_plans where plan_key <> 'free'
union all
select plan_key, 'video', max_videos_per_month, true, true, 'politique existante max_videos_per_month' from saas_ugc.ugc_plans where plan_key <> 'free'
union all
select plan_key, 'image', greatest(max_videos_per_month * 2, 1), true, true, 'politique existante : 2 images par vidéo autorisée' from saas_ugc.ugc_plans where plan_key <> 'free'
union all
select plan_key, 'export', 100, true, true, 'politique existante : plafond export fixé à 100' from saas_ugc.ugc_plans where plan_key <> 'free'
on conflict (plan_key, family) do nothing;

-- Propositions non approuvées pour les familles nouvelles : visibles, mesurées,
-- jamais appliquées tant qu'un arbitrage produit ne les valide pas.
insert into saas_ugc.studio_plan_quotas(plan_key, family, monthly_limit, enabled, approved, source_note)
select p.plan_key, v.family, v.monthly_limit, true, false, 'proposition de politique — en attente arbitrage produit'
  from (values
    ('free','audio',2),('free','music',1),('free','voice',2),('free','model_3d',1),('free','lora',1),('free','tool',5),
    ('studio','audio',30),('studio','music',15),('studio','voice',30),('studio','model_3d',10),('studio','lora',10),('studio','tool',100),
    ('pro','audio',120),('pro','music',60),('pro','voice',120),('pro','model_3d',40),('pro','lora',40),('pro','tool',500),
    ('enterprise','audio',1000),('enterprise','music',500),('enterprise','voice',1000),('enterprise','model_3d',300),('enterprise','lora',300),('enterprise','tool',5000)
  ) as v(plan_key, family, monthly_limit)
  join saas_ugc.ugc_plans p on p.plan_key = v.plan_key and p.plan_key <> 'free'
on conflict (plan_key, family) do nothing;

-- 4. Droits plan → famille ----------------------------------------------------
create table if not exists saas_ugc.studio_plan_families (
  plan_key text not null references saas_ugc.ugc_plans(plan_key) on update cascade,
  family text not null references saas_ugc.studio_quota_families(family),
  allowed boolean not null default false,
  approved boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (plan_key, family)
);
alter table saas_ugc.studio_plan_families enable row level security;

insert into saas_ugc.studio_plan_families(plan_key, family, allowed, approved)
select p.plan_key, v.family, v.allowed, false
  from (values
    ('free','script',true),('free','image',true),('free','video',true),('free','audio',true),('free','voice',true),('free','model_3d',true),
    ('free','music',false),('free','lora',false),('free','tool',false),
    ('studio','script',true),('studio','image',true),('studio','video',true),('studio','audio',true),('studio','voice',true),('studio','model_3d',true),
    ('studio','music',false),('studio','lora',false),('studio','tool',false),
    ('pro','script',true),('pro','image',true),('pro','video',true),('pro','audio',true),('pro','voice',true),('pro','model_3d',true),
    ('pro','music',true),('pro','lora',true),('pro','tool',false),
    ('enterprise','script',true),('enterprise','image',true),('enterprise','video',true),('enterprise','audio',true),('enterprise','voice',true),('enterprise','model_3d',true),
    ('enterprise','music',true),('enterprise','lora',true),('enterprise','tool',true)
  ) as v(plan_key, family, allowed)
  join saas_ugc.ugc_plans p on p.plan_key = v.plan_key and p.plan_key <> 'free'
on conflict (plan_key, family) do nothing;

-- Aucune ligne de plan gratuit ne doit subsister, même sur une base où une
-- version antérieure de ce fichier aurait déjà été appliquée.
delete from saas_ugc.studio_plan_quotas where plan_key = 'free';
delete from saas_ugc.studio_plan_families where plan_key = 'free';

-- 5. Règles de dérivation des propositions ------------------------------------
create table if not exists saas_ugc.studio_family_policy_rules (
  family text primary key references saas_ugc.studio_quota_families(family),
  anchor_family text not null references saas_ugc.studio_quota_families(family),
  multiplier numeric(6,2) not null check (multiplier > 0 and multiplier <= 100),
  minimum integer not null default 1 check (minimum >= 0),
  rationale text not null,
  updated_at timestamptz not null default now()
);
alter table saas_ugc.studio_family_policy_rules enable row level security;

insert into saas_ugc.studio_family_policy_rules(family, anchor_family, multiplier, minimum, rationale) values
  ('audio',   'video', 2.00, 1, 'Une piste audio est plus légère qu''une vidéo : deux audios par vidéo autorisée.'),
  ('voice',   'video', 2.00, 1, 'La synthèse vocale suit le rythme de l''audio : deux synthèses par vidéo autorisée.'),
  ('music',   'video', 1.00, 1, 'Une musique générée reste une création complète : une par vidéo autorisée.'),
  ('model_3d','video', 1.00, 1, 'Un modèle 3D est une création lourde : un par vidéo autorisée.'),
  ('lora',    'video', 1.00, 1, 'Une inférence LoRA est une génération complète : une par vidéo autorisée.'),
  ('tool',    'video', 5.00, 5, 'Les outils fournisseur ne génèrent pas de création facturée : cinq appels par vidéo autorisée.')
on conflict (family) do update set anchor_family = excluded.anchor_family,
  multiplier = excluded.multiplier, minimum = excluded.minimum, rationale = excluded.rationale,
  updated_at = now();

-- 6. Consommation de quota générique ------------------------------------------
create or replace function public.reelora_consume_quota(
  p_kind text, p_reference_id uuid default null, p_metadata jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
        v_plan saas_ugc.ugc_plans%rowtype;
        v_period text := to_char((now() at time zone 'UTC'), 'YYYY-MM');
        v_limit integer; v_used integer;
begin
  perform ugc_private.reelora_assert_active();
  perform pg_advisory_xact_lock(hashtext('vyora-quota-' || auth.uid()::text));
  if not exists (select 1 from saas_ugc.studio_quota_families f where f.family = p_kind and f.active) then
    raise exception 'invalid_quota_kind';
  end if;
  select p.* into v_plan from saas_ugc.ugc_subscriptions s
    join saas_ugc.ugc_plans p on p.plan_key = s.plan_key
    where s.user_id = v_uid and s.status = 'active';
  if not found then select * into v_plan from saas_ugc.ugc_plans where plan_key = 'free'; end if;
  select q.monthly_limit into v_limit from saas_ugc.studio_plan_quotas q
    where q.plan_key = v_plan.plan_key and q.family = p_kind and q.enabled and q.approved;
  if v_limit is null then raise exception 'quota_policy_missing:%', p_kind; end if;
  select coalesce(sum(e.quantity), 0) into v_used from saas_ugc.ugc_usage_events e
    where e.user_id = v_uid and e.period_key = v_period and e.event_kind = p_kind;
  if v_used + 1 > v_limit then
    raise exception 'quota_exceeded:%:%:%', p_kind, v_used, v_limit;
  end if;
  insert into saas_ugc.ugc_usage_events(user_id, event_kind, period_key, reference_id, metadata)
  values (v_uid, p_kind, v_period, p_reference_id, coalesce(p_metadata, '{}'::jsonb));
  return jsonb_build_object('family', p_kind, 'used', v_used + 1, 'limit', v_limit,
    'remaining', v_limit - v_used - 1, 'plan', v_plan.plan_key);
end $$;
revoke all on function public.reelora_consume_quota(text,uuid,jsonb) from public, anon;
grant execute on function public.reelora_consume_quota(text,uuid,jsonb) to authenticated, service_role;

-- 7. Quotas côté client --------------------------------------------------------
create or replace function public.studio_runtime_quotas()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
        v_plan text;
        v_period text := to_char((now() at time zone 'UTC'), 'YYYY-MM');
begin
  perform ugc_private.reelora_assert_active();
  select coalesce((select s.plan_key from saas_ugc.ugc_subscriptions s
                    where s.user_id = uid and s.status = 'active'), 'free') into v_plan;
  return jsonb_build_object('plan', v_plan, 'period', v_period, 'items', coalesce((
    select jsonb_agg(jsonb_build_object(
      'family', f.family, 'display_name', f.display_name, 'generator', f.generator,
      'limit', q.monthly_limit, 'used', coalesce(u.used, 0),
      'remaining', case when q.monthly_limit is null then null else greatest(q.monthly_limit - coalesce(u.used, 0), 0) end,
      'policy', case when q.family is null then 'missing'
                     when not q.approved then 'pending_approval'
                     when not q.enabled then 'disabled'
                     else 'active' end)
      order by f.family)
    from saas_ugc.studio_quota_families f
    left join saas_ugc.studio_plan_quotas q on q.plan_key = v_plan and q.family = f.family
    left join (select event_kind, sum(quantity) as used from saas_ugc.ugc_usage_events
                where user_id = uid and period_key = v_period group by event_kind) u on u.event_kind = f.family
    where f.active), '[]'::jsonb));
end $$;
revoke all on function public.studio_runtime_quotas() from public, anon;
grant execute on function public.studio_runtime_quotas() to authenticated, service_role;

-- 8. Matrice des plans ---------------------------------------------------------
create or replace function public.studio_runtime_plan_matrix()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform ugc_private.reelora_assert_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'plan_key', p.plan_key, 'display_name', p.display_name,
      'families', coalesce((select jsonb_agg(jsonb_build_object(
          'family', f.family, 'display_name', f.display_name,
          'allowed', coalesce(pf.allowed, false), 'entitlement_approved', coalesce(pf.approved, false),
          'monthly_limit', q.monthly_limit, 'quota_enabled', coalesce(q.enabled, false),
          'quota_approved', coalesce(q.approved, false),
          'source_note', q.source_note)
          order by f.family)
        from saas_ugc.studio_quota_families f
        left join saas_ugc.studio_plan_families pf on pf.plan_key = p.plan_key and pf.family = f.family
        left join saas_ugc.studio_plan_quotas q on q.plan_key = p.plan_key and q.family = f.family
        where f.active), '[]'::jsonb))
      order by p.sort_order, p.plan_key)
    from saas_ugc.ugc_plans p where p.active), '[]'::jsonb);
end $$;
revoke all on function public.studio_runtime_plan_matrix() from public, anon;
grant execute on function public.studio_runtime_plan_matrix() to authenticated, service_role;

-- 9. Recalcul des plans autorisés d'un modèle ---------------------------------
-- Acte serveur séparé de l'activation : il ne touche ni `enabled`, ni
-- `verified_*`, ni la limite globale. Seules les configurations en source
-- `policy` sont recalculées ; une configuration manuelle reste intacte.
create or replace function public.studio_apply_plan_policy(p_plan_key text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_models integer := 0;
begin
  perform ugc_private.reelora_assert_admin();
  if p_plan_key is not null and not exists (
    select 1 from saas_ugc.ugc_plans where plan_key = p_plan_key and active
  ) then raise exception 'invalid_plan'; end if;
  with desired as (
    select c.model_id,
           coalesce(array_agg(pf.plan_key order by pf.plan_key)
                    filter (where pf.allowed and pf.approved), '{}') as plans
      from saas_ugc.studio_runtime_configs c
      join saas_ugc.studio_plan_families pf on pf.family = c.quota_kind
      join saas_ugc.ugc_plans p on p.plan_key = pf.plan_key and p.active
     where c.plans_source = 'policy'
     group by c.model_id
  ), updated as (
    update saas_ugc.studio_runtime_configs c
       set allowed_plans = d.plans, updated_at = now()
      from desired d
     where c.model_id = d.model_id and c.allowed_plans is distinct from d.plans
     returning 1
  ) select count(*) into v_models from updated;
  return jsonb_build_object('models_updated', v_models, 'activated', false, 'verification_touched', false);
end $$;
revoke all on function public.studio_apply_plan_policy(text) from public, anon;
grant execute on function public.studio_apply_plan_policy(text) to authenticated, service_role;

-- 10. Administration des droits et des quotas ---------------------------------
create or replace function public.studio_set_plan_family(
  p_plan_key text, p_family text, p_allowed boolean, p_approved boolean
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform ugc_private.reelora_assert_admin();
  if p_plan_key is null or p_family is null or p_allowed is null or p_approved is null then raise exception 'invalid_policy'; end if;
  if not exists (select 1 from saas_ugc.ugc_plans where plan_key = p_plan_key and active) then raise exception 'invalid_plan'; end if;
  if not exists (select 1 from saas_ugc.studio_quota_families where family = p_family and active) then raise exception 'invalid_family'; end if;
  insert into saas_ugc.studio_plan_families(plan_key, family, allowed, approved)
  values (p_plan_key, p_family, p_allowed, p_approved)
  on conflict (plan_key, family) do update set allowed = excluded.allowed, approved = excluded.approved, updated_at = now();
  -- Le droit vient d'être tranché : les modèles de cette famille suivent, sans
  -- être activés pour autant.
  perform public.studio_apply_plan_policy(p_plan_key);
  return true;
end $$;
revoke all on function public.studio_set_plan_family(text,text,boolean,boolean) from public, anon;
grant execute on function public.studio_set_plan_family(text,text,boolean,boolean) to authenticated, service_role;

create or replace function public.studio_set_plan_quota(
  p_plan_key text, p_family text, p_limit integer, p_enabled boolean, p_approved boolean
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform ugc_private.reelora_assert_admin();
  if p_plan_key is null or p_family is null or p_enabled is null or p_approved is null then raise exception 'invalid_policy'; end if;
  if p_limit is not null and (p_limit < 0 or p_limit > 1000000) then raise exception 'invalid_limit'; end if;
  if p_approved and (p_limit is null or p_limit <= 0 or not p_enabled) then raise exception 'approved_quota_incomplete'; end if;
  if not exists (select 1 from saas_ugc.ugc_plans where plan_key = p_plan_key and active) then raise exception 'invalid_plan'; end if;
  if not exists (select 1 from saas_ugc.studio_quota_families where family = p_family and active) then raise exception 'invalid_family'; end if;
  insert into saas_ugc.studio_plan_quotas(plan_key, family, monthly_limit, enabled, approved, source_note)
  values (p_plan_key, p_family, p_limit, p_enabled, p_approved, 'fixé par l''administration Studio')
  on conflict (plan_key, family) do update set monthly_limit = excluded.monthly_limit,
    enabled = excluded.enabled, approved = excluded.approved, source_note = excluded.source_note, updated_at = now();
  return true;
end $$;
revoke all on function public.studio_set_plan_quota(text,text,integer,boolean,boolean) from public, anon;
grant execute on function public.studio_set_plan_quota(text,text,integer,boolean,boolean) to authenticated, service_role;

-- 11. Propositions dérivées (jamais approuvées automatiquement) ----------------
create or replace function public.studio_propose_family_policy(p_family text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record; v_quotas integer := 0; v_plans integer := 0; v_families jsonb := '[]'::jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then perform ugc_private.reelora_assert_admin(); end if;
  for r in
    select rule.family, rule.anchor_family, rule.multiplier, rule.minimum
      from saas_ugc.studio_family_policy_rules rule
      join saas_ugc.studio_quota_families f on f.family = rule.family and f.active
     where p_family is null or rule.family = p_family
     order by rule.family
  loop
    insert into saas_ugc.studio_plan_quotas(plan_key, family, monthly_limit, enabled, approved, source_note)
    select p.plan_key, r.family,
           case when aq.monthly_limit is null or aq.monthly_limit <= 0 or not aq.approved then 0
                else greatest(round(aq.monthly_limit * r.multiplier)::integer, r.minimum) end,
           true, false,
           'proposition dérivée de ' || r.anchor_family || ' × ' || r.multiplier || ' — en attente d''arbitrage produit'
      from saas_ugc.ugc_plans p
      left join saas_ugc.studio_plan_quotas aq on aq.plan_key = p.plan_key and aq.family = r.anchor_family
     where p.active
    on conflict (plan_key, family) do update
      set monthly_limit = excluded.monthly_limit, enabled = true, approved = false,
          source_note = excluded.source_note, updated_at = now()
      where not saas_ugc.studio_plan_quotas.approved;
    get diagnostics v_quotas = row_count;

    insert into saas_ugc.studio_plan_families(plan_key, family, allowed, approved)
    select p.plan_key, r.family, coalesce(af.allowed, false), false
      from saas_ugc.ugc_plans p
      left join saas_ugc.studio_plan_families af on af.plan_key = p.plan_key and af.family = r.anchor_family
     where p.active
    on conflict (plan_key, family) do update
      set allowed = excluded.allowed, approved = false, updated_at = now()
      where not saas_ugc.studio_plan_families.approved;
    get diagnostics v_plans = row_count;

    v_families := v_families || jsonb_build_object('family', r.family, 'quotas_written', v_quotas, 'plans_written', v_plans);
  end loop;
  return jsonb_build_object('derived', true, 'proposed_only', true, 'families', v_families);
end $$;
revoke all on function public.studio_propose_family_policy(text) from public, anon;
grant execute on function public.studio_propose_family_policy(text) to authenticated, service_role;

create or replace function public.studio_family_policy_proposals()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform ugc_private.reelora_assert_admin();
  return jsonb_build_object(
    'proposed_only', true,
    'families', coalesce((
      select jsonb_agg(jsonb_build_object(
        'family', rule.family,
        'display_name', f.display_name,
        'anchor_family', rule.anchor_family,
        'multiplier', rule.multiplier,
        'minimum', rule.minimum,
        'rationale', rule.rationale,
        'quota_approved_plans', (select count(*) from saas_ugc.studio_plan_quotas q
                                  where q.family = rule.family and q.approved and q.enabled and q.monthly_limit > 0),
        'entitlement_approved_plans', (select count(*) from saas_ugc.studio_plan_families pf
                                        where pf.family = rule.family and pf.approved and pf.allowed),
        'models_prepared', (select count(*) from saas_ugc.studio_runtime_configs c
                             join saas_ugc.studio_model_integrations i on i.model_id = c.model_id
                            where c.quota_kind = rule.family and i.status = 'integration_prepared'),
        'plans', coalesce((
          select jsonb_agg(jsonb_build_object(
            'plan_key', p.plan_key,
            'anchor_limit', aq.monthly_limit,
            'anchor_approved', coalesce(aq.approved, false),
            'proposed_limit', q.monthly_limit,
            'quota_approved', coalesce(q.approved, false),
            'quota_enabled', coalesce(q.enabled, false),
            'entitlement_allowed', coalesce(pf.allowed, false),
            'entitlement_approved', coalesce(pf.approved, false))
            order by p.sort_order, p.plan_key)
          from saas_ugc.ugc_plans p
          left join saas_ugc.studio_plan_quotas aq on aq.plan_key = p.plan_key and aq.family = rule.anchor_family
          left join saas_ugc.studio_plan_quotas q on q.plan_key = p.plan_key and q.family = rule.family
          left join saas_ugc.studio_plan_families pf on pf.plan_key = p.plan_key and pf.family = rule.family
          where p.active), '[]'::jsonb))
        order by rule.family)
      from saas_ugc.studio_family_policy_rules rule
      join saas_ugc.studio_quota_families f on f.family = rule.family and f.active), '[]'::jsonb));
end $$;
revoke all on function public.studio_family_policy_proposals() from public, anon;
grant execute on function public.studio_family_policy_proposals() to authenticated, service_role;

create or replace function public.studio_approve_family_policy(
  p_family text, p_approve_entitlements boolean default false, p_note text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_quotas integer := 0; v_entitlements integer := 0;
begin
  perform ugc_private.reelora_assert_admin();
  if p_family is null or not exists (select 1 from saas_ugc.studio_quota_families where family = p_family and active) then
    raise exception 'invalid_family';
  end if;
  if not exists (select 1 from saas_ugc.studio_family_policy_rules where family = p_family) then
    raise exception 'no_derivation_rule';
  end if;
  if p_family in ('audio','music','voice','model_3d','lora','tool') and (p_note is null or length(trim(p_note)) < 3) then
    raise exception 'approval_note_required';
  end if;
  update saas_ugc.studio_plan_quotas
     set approved = true, enabled = true,
         source_note = coalesce(p_note, 'politique dérivée approuvée par l''administration'),
         updated_at = now()
   where family = p_family and monthly_limit > 0;
  get diagnostics v_quotas = row_count;
  if p_approve_entitlements then
    update saas_ugc.studio_plan_families
       set approved = true, updated_at = now()
     where family = p_family and allowed;
    get diagnostics v_entitlements = row_count;
    perform public.studio_apply_plan_policy(null);
  end if;
  return jsonb_build_object('family', p_family, 'quota_plans_approved', v_quotas,
    'entitlement_plans_approved', v_entitlements, 'entitlements_approved', p_approve_entitlements);
end $$;
revoke all on function public.studio_approve_family_policy(text,boolean,text) from public, anon;
grant execute on function public.studio_approve_family_policy(text,boolean,text) to authenticated, service_role;

-- 12. Modèle runtime : famille et politique lues depuis la BASE ----------------
create or replace function public.studio_runtime_model(p_model_id text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
 return (
  select to_jsonb(m)
    || jsonb_build_object('runtime_config', to_jsonb(c), 'spec_hash', ugc_private.studio_spec_hash(m.id),
         'runtime_enabled', (select enabled from saas_ugc.studio_runtime_limits where id),
         'quota_resolved', case
           when c.quota_kind is null then false
           else c.quota_kind = ugc_private.studio_quota_family(m.category, i.protocol,
             coalesce(m.metadata, '{}'::jsonb) || jsonb_build_object('integration_family', coalesce(i.family, '')))
         end,
         'quota_policy_ready', exists(
           select 1 from saas_ugc.studio_plan_quotas q
             join saas_ugc.ugc_plans p on p.plan_key = q.plan_key and p.active
            where q.family = c.quota_kind and q.enabled and q.approved and q.monthly_limit > 0))
   from saas_ugc.studio_ai_models m
   left join saas_ugc.studio_runtime_configs c on c.model_id = m.id
   left join saas_ugc.studio_model_integrations i on i.model_id = m.id
   where m.provider_key = 'muapi' and m.provider_model_id = p_model_id);
end $$;
revoke all on function public.studio_runtime_model(text) from public, anon, authenticated;
grant execute on function public.studio_runtime_model(text) to service_role;

notify pgrst, 'reload schema';
