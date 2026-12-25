/**
 * Phase 2 Studio — exécution SQL réelle hors production (PGlite).
 * Aucun paiement réel, aucune génération fournisseur, aucun accès réseau.
 */
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (name: string) => readFileSync(`supabase/migrations/${name}.sql`, 'utf8');
const UID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

async function basePrete(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(`
    create schema saas_ugc;
    create schema ugc_private;
    create schema auth;
    create role anon;
    create role authenticated;
    create role service_role;

    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('test.uid', true), '')::uuid
    $$;
    create function auth.role() returns text language sql stable as $$
      select current_setting('test.role', true)
    $$;

    create function ugc_private.studio_spec_hash(p_model_id uuid) returns text
      language sql stable as $$ select 'hash-' || p_model_id::text $$;
    create function ugc_private.vyora_assert_service_role() returns void
      language plpgsql as $$ begin
        if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
      end $$;
    create table auth.users(id uuid primary key);
    insert into auth.users values ('${UID}'), ('${OTHER}');

    create table saas_ugc.ugc_app_settings(
      setting_key text primary key, setting_value jsonb not null default '{}',
      updated_at timestamptz default now());
    insert into saas_ugc.ugc_app_settings(setting_key, setting_value) values
      ('studio_pricing_config', '{
        "usd_to_xof":620,"credit_value_xof":100,"target_margin_percent":60,
        "processing_cost_usd":0.01,
        "packs":[
          {"pack_key":"creator","label":"Essentiel","price_xof":5000,"credits":50,"recommended":false},
          {"pack_key":"pro_creator","label":"Créateur","price_xof":15000,"credits":150,"recommended":true},
          {"pack_key":"studio_business","label":"Studio","price_xof":35000,"credits":350,"recommended":false}
        ],
        "custom_recharge":{"min_xof":5000,"max_xof":350000,"step_xof":1000}
      }'::jsonb),
      ('studio_recharge_ladder', '{
        "max_xof":1000000,"min_xof":5000,"rounding_xof":100,"step_xof":1000,
        "tiers":[
          {"max_credits":499,"min_credits":1,"xof_per_credit":100},
          {"max_credits":4999,"min_credits":500,"xof_per_credit":95},
          {"max_credits":null,"min_credits":5000,"xof_per_credit":90}
        ]
      }'::jsonb),
      ('studio_billing_mode', '{"mode":"credits"}'::jsonb);

    create table saas_ugc.studio_pricing_settings(
      id boolean primary key default true, margin_target numeric not null,
      usd_to_xof numeric not null, credit_value_xof numeric not null,
      processing_cost_usd numeric not null default 0, updated_at timestamptz default now());
    insert into saas_ugc.studio_pricing_settings(id, margin_target, usd_to_xof, credit_value_xof, processing_cost_usd)
      values (true, 0.6000, 620, 100, 0.01);
    create table saas_ugc.studio_pricing_history(
      id uuid primary key default gen_random_uuid(), margin_target numeric, usd_to_xof numeric,
      credit_value_xof numeric, processing_cost_usd numeric, changed_by uuid,
      created_at timestamptz default now());

    create table saas_ugc.studio_commercial_categories(
      category_key text primary key, label_fr text, description text, icon text,
      sort_order integer, is_open boolean default true,
      created_at timestamptz default now(), updated_at timestamptz default now());
    create table saas_ugc.studio_ai_models(
      id uuid primary key default gen_random_uuid(), provider_key text,
      provider_model_id text unique, display_name text, category text,
      provider_enabled boolean default true, coming_soon boolean default false,
      public_catalog_present boolean default true, account_access text default 'available',
      input_schema jsonb default '{}'::jsonb, updated_at timestamptz default now());
    create table saas_ugc.studio_runtime_configs(
      model_id uuid primary key, credits integer, max_cost_usd numeric,
      quota_kind text default 'video', billing text default 'metered',
      enabled boolean default false, output_kind text default 'media',
      estimate_path text, allowed_plans text[] default '{}', revision integer default 1,
      verified_hash text, verified_at timestamptz, updated_at timestamptz default now());
    create table saas_ugc.studio_commercial_models(
      model_id uuid primary key, category_key text, visibility text default 'draft',
      sort_order integer, updated_at timestamptz default now());
    create view saas_ugc.studio_commercial_catalog_v as
      select cm.model_id, cm.category_key, cm.visibility,
             (cm.visibility = 'published') as operational
        from saas_ugc.studio_commercial_models cm;

    create table saas_ugc.ugc_plans(
      plan_key text primary key, display_name text, active boolean not null default true,
      updated_at timestamptz default now());
    create table public.reelora_plans(
      plan_key text primary key, display_name text, active boolean not null default true,
      updated_at timestamptz default now());
    create table saas_ugc.ugc_subscriptions(
      user_id uuid primary key, plan_key text, status text not null default 'active',
      updated_at timestamptz default now());
    insert into saas_ugc.ugc_plans values
      ('free', 'Découverte', true, now()), ('studio', 'Studio', true, now());
    insert into public.reelora_plans values ('free', 'Découverte', true, now());
    insert into saas_ugc.ugc_subscriptions values ('${UID}', 'free', 'active', now());

    create function ugc_private.studio_billing_mode() returns text
      language sql stable set search_path = '' as $$
        select coalesce((select s.setting_value->>'mode' from saas_ugc.ugc_app_settings s
                          where s.setting_key = 'studio_billing_mode'), 'credits')
      $$;

    create table saas_ugc.ugc_wallets(
      user_id uuid primary key, available_balance bigint not null default 0,
      reserved_balance bigint not null default 0, lifetime_purchased bigint not null default 0,
      lifetime_bonus bigint not null default 0, updated_at timestamptz default now());
    create table saas_ugc.ugc_credit_ledger(
      id uuid primary key default gen_random_uuid(), user_id uuid not null,
      recharge_order_id uuid, generation_job_id uuid, operation_type text not null,
      available_delta bigint not null, reserved_delta bigint not null,
      idempotency_key text not null, description text, metadata jsonb default '{}'::jsonb,
      created_at timestamptz default now(), unique(user_id, idempotency_key));
    create function ugc_private.apply_wallet_delta(
      p_user_id uuid, p_operation_type text, p_available_delta bigint, p_reserved_delta bigint,
      p_idempotency_key text, p_description text default null, p_metadata jsonb default '{}'::jsonb,
      p_recharge_order_id uuid default null, p_generation_job_id uuid default null
    ) returns uuid language plpgsql security definer set search_path = '' as $$
    declare v_wallet saas_ugc.ugc_wallets%rowtype; v_ledger_id uuid;
    begin
      select id into v_ledger_id from saas_ugc.ugc_credit_ledger
       where user_id = p_user_id and idempotency_key = p_idempotency_key;
      if v_ledger_id is not null then return v_ledger_id; end if;
      select * into v_wallet from saas_ugc.ugc_wallets where user_id = p_user_id for update;
      if not found then raise exception 'Wallet not found'; end if;
      if v_wallet.available_balance + p_available_delta < 0
         or v_wallet.reserved_balance + p_reserved_delta < 0 then
        raise exception 'Insufficient or inconsistent credit balance';
      end if;
      insert into saas_ugc.ugc_credit_ledger(
        user_id, recharge_order_id, generation_job_id, operation_type,
        available_delta, reserved_delta, idempotency_key, description, metadata)
      values (p_user_id, p_recharge_order_id, p_generation_job_id, p_operation_type,
        p_available_delta, p_reserved_delta, p_idempotency_key, p_description,
        coalesce(p_metadata, '{}'::jsonb))
      on conflict (user_id, idempotency_key) do nothing returning id into v_ledger_id;
      if v_ledger_id is null then
        select id into v_ledger_id from saas_ugc.ugc_credit_ledger
         where user_id = p_user_id and idempotency_key = p_idempotency_key;
        return v_ledger_id;
      end if;
      update saas_ugc.ugc_wallets
         set available_balance = available_balance + p_available_delta,
             reserved_balance = reserved_balance + p_reserved_delta,
             lifetime_purchased = lifetime_purchased + case when p_operation_type = 'purchase' then p_available_delta else 0 end,
             lifetime_bonus = lifetime_bonus + case when p_operation_type in ('signup_bonus', 'promo_bonus') then p_available_delta else 0 end,
             updated_at = now()
       where user_id = p_user_id;
      return v_ledger_id;
    end $$;

    create table saas_ugc.ugc_recharge_orders(
      id uuid primary key default gen_random_uuid(), user_id uuid not null,
      amount_minor bigint not null check (amount_minor > 0),
      currency char(3) not null default 'XOF', country_code char(2) not null,
      credits_to_grant bigint not null check (credits_to_grant > 0),
      provider text not null, idempotency_key text not null,
      internal_reference text not null unique, order_kind text, pack_key text,
      order_label text, pricing_snapshot jsonb, pricing_quote jsonb,
      status text not null default 'pending', provider_reference text,
      provider_payment_id text, provider_status text, payment_flow text, network_code text,
      paid_at timestamptz, last_verified_at timestamptz, verify_count integer default 0,
      failure_code text, fee_charge_mode text, fee_amount numeric, charged_amount numeric,
      net_amount numeric, created_at timestamptz default now(),
      updated_at timestamptz default now(), unique(user_id, idempotency_key));
    create table saas_ugc.ugc_credit_purchases(
      id uuid primary key default gen_random_uuid(), user_id uuid not null,
      recharge_order_id uuid not null, pack_key text, label text not null,
      price_xof bigint not null check (price_xof > 0),
      credits_granted bigint not null check (credits_granted > 0),
      price_per_credit_xof numeric not null, config_updated_at timestamptz not null,
      created_at timestamptz default now());
    create table saas_ugc.ugc_payment_events(
      id uuid primary key default gen_random_uuid(), provider text, provider_event_id text,
      recharge_order_id uuid, event_type text, processing_status text default 'received',
      payload jsonb default '{}'::jsonb, processed_at timestamptz,
      unique(provider, provider_event_id));
    create table saas_ugc.ugc_notifications(
      id uuid primary key default gen_random_uuid(), user_id uuid, title text, body text,
      kind text, href text, created_at timestamptz default now());
    create table saas_ugc.ugc_audit_logs(
      id uuid primary key default gen_random_uuid(), actor_user_id uuid, action text,
      target_type text, target_id text, details jsonb, created_at timestamptz default now());

    create table saas_ugc.studio_runtime_limits(
      id boolean primary key default true, enabled boolean default true, daily_usd numeric default 0);
    insert into saas_ugc.studio_runtime_limits(id, enabled) values (true, true);
    create table saas_ugc.studio_runtime_quotes(
      id uuid primary key default gen_random_uuid(), user_id uuid, model_id uuid,
      params jsonb default '{}'::jsonb, spec_hash text, config_revision integer,
      credits integer, estimated_usd numeric, pricing_version text,
      expires_at timestamptz default now() + interval '10 minutes');
    create table saas_ugc.studio_runtime_jobs(
      id uuid primary key default gen_random_uuid(), user_id uuid, workspace_id uuid,
      quote_id uuid unique, request_key uuid, model_id uuid, status text,
      credits integer, estimated_usd numeric, quota_kind text, output_kind text,
      created_at timestamptz default now(),
      reservation_deadline timestamptz default now() + interval '20 minutes',
      unique(user_id, request_key));

    create function ugc_private.vyora_studio_order_json(o saas_ugc.ugc_recharge_orders)
      returns jsonb language sql stable set search_path = '' as $$
      select jsonb_build_object(
        'product', 'studio', 'id', o.id, 'user_id', o.user_id, 'status', o.status,
        'amount', trim(to_char(o.amount_minor::numeric / 100, 'FM9999999999999990.00')),
        'currency', trim(o.currency::text), 'internal_reference', o.internal_reference,
        'label', o.order_label, 'kind', o.order_kind, 'pack_key', o.pack_key,
        'credits', o.credits_to_grant)
    $$;

    create function public.ugc_confirm_recharge(
      p_order_id uuid, p_provider text, p_provider_event_id text,
      p_provider_reference text, p_amount_minor bigint, p_currency character,
      p_event_type text, p_payload jsonb default '{}'::jsonb
    ) returns uuid language plpgsql security definer set search_path = '' as $$
    declare v_order saas_ugc.ugc_recharge_orders%rowtype; v_ledger uuid;
    begin
      select * into v_order from saas_ugc.ugc_recharge_orders where id = p_order_id for update;
      if not found then raise exception 'Recharge order not found'; end if;
      if v_order.provider <> p_provider or v_order.amount_minor <> p_amount_minor
         or v_order.currency <> upper(p_currency) then
        raise exception 'Payment verification mismatch';
      end if;
      if v_order.status = 'paid' then
        select id into v_ledger from saas_ugc.ugc_credit_ledger
         where recharge_order_id = p_order_id and operation_type = 'purchase' limit 1;
        return v_ledger;
      end if;
      update saas_ugc.ugc_recharge_orders
         set status = 'paid', provider_reference = coalesce(p_provider_reference, provider_reference),
             paid_at = now(), updated_at = now()
       where id = p_order_id;
      v_ledger := ugc_private.apply_wallet_delta(
        v_order.user_id, 'purchase', v_order.credits_to_grant, 0,
        'recharge:' || v_order.id::text, 'Recharge confirmée', '{}'::jsonb, v_order.id, null);
      return v_ledger;
    end $$;

    create function public.reelora_admin_confirm_recharge(
      p_order_id uuid, p_provider_reference text default null
    ) returns boolean language plpgsql security definer set search_path = '' as $$
    declare v_order saas_ugc.ugc_recharge_orders%rowtype;
    begin
      if current_setting('test.admin', true) is distinct from 'yes' then raise exception 'forbidden'; end if;
      select * into v_order from saas_ugc.ugc_recharge_orders where id = p_order_id for update;
      if not found then raise exception 'order_not_found'; end if;
      if v_order.status = 'paid' then return true; end if;
      perform ugc_private.apply_wallet_delta(
        v_order.user_id, 'purchase', v_order.credits_to_grant, 0,
        'recharge:' || v_order.id::text, 'Recharge validée par un administrateur',
        '{}'::jsonb, v_order.id, null);
      update saas_ugc.ugc_recharge_orders
         set status = 'paid', provider_reference = coalesce(p_provider_reference, provider_reference),
             paid_at = now(), updated_at = now()
       where id = p_order_id;
      return true;
    end $$;

    create function public.studio_runtime_access() returns jsonb
      language plpgsql security definer set search_path = '' as $$
    begin
      if auth.uid() is null then raise exception 'not_authenticated'; end if;
      return jsonb_build_object(
        'user_id', auth.uid(), 'workspace_id', auth.uid(),
        'credits', coalesce((select available_balance from saas_ugc.ugc_wallets where user_id = auth.uid()), 0),
        'reserved_credits', coalesce((select reserved_balance from saas_ugc.ugc_wallets where user_id = auth.uid()), 0),
        'mode', 'credits', 'credit_value_xof', 100, 'plan', 'credits');
    end $$;
  `);

  // 25 modèles vérifiés + 1 modèle non vérifié déjà publiés dans video-editing.
  await db.exec(`
    insert into saas_ugc.studio_ai_models(
      id, provider_key, provider_model_id, display_name, category)
    select ('00000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid,
           'muapi', 'model-' || lpad(i::text, 2, '0'), 'Modèle ' || i, 'Video Editing'
      from generate_series(1, 26) i;
    insert into saas_ugc.studio_runtime_configs(
      model_id, credits, max_cost_usd, quota_kind, billing, enabled, output_kind,
      estimate_path, revision, verified_at, verified_hash)
    select m.id, 5, 1.00, 'video', 'metered', true, 'media',
           '/api/v1/models/' || m.provider_model_id || '/estimate-cost', 1,
           case when m.provider_model_id = 'model-26' then null else now() end,
           case when m.provider_model_id = 'model-26' then null
                else ugc_private.studio_spec_hash(m.id) end
      from saas_ugc.studio_ai_models m;
    insert into saas_ugc.studio_commercial_models(model_id, category_key, visibility, sort_order)
    select m.id, 'video-editing', 'published',
           row_number() over (order by m.provider_model_id)
      from saas_ugc.studio_ai_models m;
    insert into saas_ugc.ugc_wallets(user_id, available_balance, reserved_balance)
      values ('${UID}', 10, 0), ('${OTHER}', 1, 0);
  `);
  return db;
}

async function migrer(db: PGlite) {
  await db.exec(read('20261222120000_studio_credits_50_single_library'));
  await db.exec(read('20261222180000_studio_phase2_isolated_purchase_runtime_catalog'));
}

const MODEL_1 = '00000000-0000-0000-0000-000000000001';
const MODEL_2 = '00000000-0000-0000-0000-000000000002';
const MODEL_21 = '00000000-0000-0000-0000-000000000021';
const MODEL_26 = '00000000-0000-0000-0000-000000000026';
const REQUEST_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const REQUEST_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('Phase 2 SQL : migration réelle hors production', () => {
  it('migre la configuration, sécurise la publication et neutralise les abonnements', async () => {
    const db = await basePrete();
    try {
      await migrer(db);
      await db.exec(`set test.role='service_role';`);
      const cfg = (await db.query<{ v: Record<string, unknown> }>(
        `select setting_value as v from saas_ugc.ugc_app_settings where setting_key='studio_pricing_config'`
      )).rows[0].v;
      expect(cfg.target_margin_percent).toBe(50);
      expect(cfg.processing_cost_usd).toBe(0);
      expect(cfg.credit_value_xof).toBe(100);
      expect(cfg.packs).toEqual([
        { pack_key: 'creator', label: 'Essentiel', price_xof: 5000, credits: 50, recommended: false },
        { pack_key: 'pro_creator', label: 'Créateur', price_xof: 15000, credits: 150, recommended: true },
        { pack_key: 'studio_business', label: 'Studio', price_xof: 35000, credits: 350, recommended: false },
      ]);

      const ladder = (await db.query<{ v: Record<string, unknown> }>(
        `select setting_value as v from saas_ugc.ugc_app_settings where setting_key='studio_recharge_ladder'`
      )).rows[0].v;
      expect(ladder.tiers).toEqual([{ min_credits: 1, max_credits: null, xof_per_credit: 100 }]);

      // 26 publiés au départ (25 vérifiés + 1 non vérifié) -> 20 restent, 6 démarqués.
      const counts = (await db.query<{ visibility: string; n: number }>(
        `select visibility, count(*)::int as n from saas_ugc.studio_commercial_models group by visibility order by visibility`
      )).rows;
      expect(counts).toEqual([{ visibility: 'draft', n: 6 }, { visibility: 'published', n: 20 }]);
      const kept = (await db.query<{ model_id: string }>(
        `select model_id from saas_ugc.studio_commercial_models where visibility='published' order by model_id limit 1`
      )).rows[0].model_id;
      expect(kept).toBe(MODEL_1);

      // Un modèle non vérifié ne peut plus être publié.
      await expect(db.query(
        `update saas_ugc.studio_commercial_models set visibility='published' where model_id=$1`, [MODEL_26]
      )).rejects.toThrow('model_not_verified_or_unavailable');
      // La 21e publication vérifiée est refusée par la limite de 20.
      await expect(db.query(
        `update saas_ugc.studio_commercial_models set visibility='published' where model_id=$1`, [MODEL_21]
      )).rejects.toThrow('category_published_limit_reached');

      // Catégories vides masquées : seule video-editing a des modèles visibles.
      const cats = (await db.query<{ c: Array<{ category_key: string }> }>(
        `select public.studio_shop_categories() as c`
      )).rows[0].c;
      expect(cats.map((c) => c.category_key)).toEqual(['video-editing']);

      // Anciens plans et souscriptions désactivés, historique conservé.
      const plans = (await db.query<{ n: number }>(
        `select count(*)::int as n from saas_ugc.ugc_plans where active`
      )).rows[0].n;
      const reelora = (await db.query<{ n: number }>(
        `select count(*)::int as n from public.reelora_plans where active`
      )).rows[0].n;
      const subs = (await db.query<{ status: string; n: number }>(
        `select status, count(*)::int as n from saas_ugc.ugc_subscriptions group by status`
      )).rows;
      expect(plans).toBe(0);
      expect(reelora).toBe(0);
      expect(subs).toEqual([{ status: 'cancelled', n: 1 }]);
      await expect(db.query(
        `insert into saas_ugc.ugc_subscriptions(user_id, plan_key, status) values ($1, 'free', 'active')`, [OTHER]
      )).rejects.toThrow('subscription_offer_disabled');
    } finally {
      await db.close();
    }
  });

  it('achète les packs et recharge avec les crédits exacts, idempotence et confirmation', async () => {
    const db = await basePrete();
    try {
      await migrer(db);
      await db.exec(`set test.uid='${UID}'; set test.role='authenticated'; set test.admin='no';`);

      const pack = (await db.query<{ r: Record<string, unknown> }>(
        `select public.studio_purchase_pack('creator', 'admin', 'idem-pack-1') as r`
      )).rows[0].r;
      expect(pack.credits).toBe(50);
      expect(pack.price_xof).toBe(5000);
      expect(pack.status).toBe('pending');
      expect(pack.reused).toBe(false);

      const replay = (await db.query<{ r: Record<string, unknown> }>(
        `select public.studio_purchase_pack('creator', 'admin', 'idem-pack-1') as r`
      )).rows[0].r;
      expect(replay.credits).toBe(50);
      expect(replay.reused).toBe(true);
      expect(replay.id).toBe(pack.id);

      await expect(db.query(
        `select public.studio_purchase_pack('pro_creator', 'admin', 'idem-pack-1')`
      )).rejects.toThrow('idempotency_key_reused');

      const stored = (await db.query<{ amount_minor: string; credits_to_grant: number; n: number }>(
        `select max(amount_minor)::text as amount_minor, max(credits_to_grant)::int as credits_to_grant,
                count(*)::int as n from saas_ugc.ugc_recharge_orders`
      )).rows[0];
      expect(stored).toEqual({ amount_minor: '500000', credits_to_grant: 50, n: 1 });

      const creator = (await db.query<{ credits: number; price_xof: number }>(
        `select (r->>'credits')::int as credits, (r->>'price_xof')::int as price_xof
           from (select public.studio_purchase_pack('pro_creator', 'admin', 'idem-pack-2') as r) x`
      )).rows[0];
      const studio = (await db.query<{ credits: number; price_xof: number }>(
        `select (r->>'credits')::int as credits, (r->>'price_xof')::int as price_xof
           from (select public.studio_purchase_pack('studio_business', 'admin', 'idem-pack-3') as r) x`
      )).rows[0];
      expect(creator).toEqual({ credits: 150, price_xof: 15000 });
      expect(studio).toEqual({ credits: 350, price_xof: 35000 });

      const custom = (await db.query<{ r: Record<string, unknown> }>(
        `select public.studio_purchase_recharge(7000, 'admin', 'idem-custom-1') as r`
      )).rows[0].r;
      expect(custom.credits).toBe(70);
      expect(custom.price_xof).toBe(7000);
      await expect(db.query(
        `select public.studio_purchase_recharge(5550, 'admin', 'idem-custom-2')`
      )).rejects.toThrow('custom_amount_out_of_bounds');

      // Confirmation administrateur : 50 crédits exactement, une seule fois.
      await db.exec(`set test.admin='yes'`);
      const orderId = pack.id as string;
      await db.query(`select public.reelora_admin_confirm_recharge($1, 'ADMIN-1')`, [orderId]);
      await db.query(`select public.reelora_admin_confirm_recharge($1, 'ADMIN-1')`, [orderId]);
      const wallet = (await db.query<{ available_balance: number; reserved_balance: number }>(
        `select available_balance::int, reserved_balance::int from saas_ugc.ugc_wallets where user_id=$1`, [UID]
      )).rows[0];
      expect(wallet).toEqual({ available_balance: 60, reserved_balance: 0 });
      const purchases = (await db.query<{ n: number }>(
        `select count(*)::int as n from saas_ugc.ugc_credit_purchases p
           join saas_ugc.ugc_credit_purchases q on q.recharge_order_id=p.recharge_order_id`
      )).rows[0].n;
      expect(purchases).toBeGreaterThan(0);
      const creditsBought = (await db.query<{ n: number }>(
        `select count(*)::int as n from saas_ugc.ugc_credit_ledger
          where user_id=$1 and operation_type='purchase' and idempotency_key='recharge:${orderId}'`, [UID]
      )).rows[0].n;
      expect(creditsBought).toBe(1);
    } finally {
      await db.close();
    }
  });

  it('confirme un paiement en ligne sans double crédit et garde le prix de base', async () => {
    const db = await basePrete();
    try {
      await migrer(db);
      await db.exec(`set test.uid='${UID}'; set test.role='service_role';`);
      const order = (await db.query<{ id: string }>(
        `insert into saas_ugc.ugc_recharge_orders(
           user_id, amount_minor, currency, country_code, credits_to_grant, provider,
           idempotency_key, internal_reference, order_kind, pack_key, order_label,
           pricing_snapshot, payment_flow, status)
         values ($1, 515000, 'XOF', 'ML', 50, 'saspay', 'saspay-idem-1', 'VYS-TEST-1',
           'pack', 'creator', 'Pack Essentiel',
           '{"price_xof":5000,"config_updated_at":"2026-12-22T00:00:00Z"}'::jsonb,
           'checkout', 'pending')
         returning id`, [UID]
      )).rows[0].id;

      const first = (await db.query<{ r: Record<string, unknown> }>(
        `select public.vyora_payment_studio_settle($1, 'pay-1', 'SUCCESS', 5150, 'XOF',
           null, null, null, null, 'ref-1', 'test') as r`, [order]
      )).rows[0].r;
      expect(first.outcome).toBe('paid');
      expect(first.credited).toBe(true);

      const second = (await db.query<{ r: Record<string, unknown> }>(
        `select public.vyora_payment_studio_settle($1, 'pay-1', 'SUCCESS', 5150, 'XOF',
           null, null, null, null, 'ref-1', 'test') as r`, [order]
      )).rows[0].r;
      expect(second.outcome).toBe('already_paid');
      expect(second.credited).toBe(false);
      const wallet = (await db.query<{ available_balance: number }>(
        `select available_balance::int from saas_ugc.ugc_wallets where user_id=$1`, [UID]
      )).rows[0].available_balance;
      expect(wallet).toBe(60);
      const purchase = (await db.query<{ price_xof: string; credits_granted: number }>(
        `select price_xof::text, credits_granted::int from saas_ugc.ugc_credit_purchases
          where recharge_order_id=$1`, [order]
      )).rows;
      expect(purchase).toEqual([{ price_xof: '5000', credits_granted: 50 }]);
    } finally {
      await db.close();
    }
  });

  it('refuse la branche gratuite côté serveur et contrôle solde, réservation, idempotence, isolation', async () => {
    const db = await basePrete();
    try {
      await migrer(db);
      const hash1 = (await db.query<{ h: string }>(
        `select ugc_private.studio_spec_hash($1) as h`, [MODEL_1]
      )).rows[0].h;

      await db.exec(`set test.role='service_role'; set test.uid='';`);
      const quote = (await db.query<{ q: Record<string, unknown> }>(
        `select public.studio_runtime_issue_quote($1, $2, '{"prompt":"x"}'::jsonb, 0.40, $3, 1) as q`,
        [UID, MODEL_1, hash1]
      )).rows[0].q;
      // 0,40 × 620 × 2 / 100 = 4,96 -> 5 crédits.
      expect(quote.credits).toBe(5);
      expect(quote.pricing_version).toBe('marge50-majoration100-v3');

      await db.exec(`set test.role='authenticated'; set test.uid='${UID}';`);
      const start = (await db.query<{ s: Record<string, unknown> }>(
        `select public.studio_runtime_start($1, $2) as s`, [quote.quote_id, REQUEST_1]
      )).rows[0].s;
      expect(start.new).toBe(true);
      let wallet = (await db.query<{ available_balance: number; reserved_balance: number }>(
        `select available_balance::int, reserved_balance::int from saas_ugc.ugc_wallets where user_id=$1`, [UID]
      )).rows[0];
      expect(wallet).toEqual({ available_balance: 5, reserved_balance: 5 });

      // Rejeu avec la même clé ou le même devis : aucun second débit.
      const replay = (await db.query<{ s: Record<string, unknown> }>(
        `select public.studio_runtime_start($1, $2) as s`, [quote.quote_id, REQUEST_2]
      )).rows[0].s;
      expect(replay.new).toBe(false);
      expect(replay.id).toBe(start.id);
      wallet = (await db.query<{ available_balance: number; reserved_balance: number }>(
        `select available_balance::int, reserved_balance::int from saas_ugc.ugc_wallets where user_id=$1`, [UID]
      )).rows[0];
      expect(wallet).toEqual({ available_balance: 5, reserved_balance: 5 });

      // Un autre utilisateur ne peut pas démarrer le devis de UID.
      await db.exec(`set test.uid='${OTHER}';`);
      await expect(db.query(
        `select public.studio_runtime_start($1, $2)`, [quote.quote_id, REQUEST_1]
      )).rejects.toThrow('quote_expired');

      // Solde insuffisant : refus avant toute réservation.
      await db.exec(`set test.role='service_role'; set test.uid='';`);
      const quoteOther = (await db.query<{ q: Record<string, unknown> }>(
        `select public.studio_runtime_issue_quote($1, $2, '{"prompt":"x"}'::jsonb, 0.40, $3, 1) as q`,
        [OTHER, MODEL_1, hash1]
      )).rows[0].q;
      await db.exec(`set test.role='authenticated'; set test.uid='${OTHER}';`);
      await expect(db.query(
        `select public.studio_runtime_start($1, $2)`, [quoteOther.quote_id, REQUEST_1]
      )).rejects.toThrow('insufficient_credits');
      const otherWallet = (await db.query<{ available_balance: number }>(
        `select available_balance::int from saas_ugc.ugc_wallets where user_id=$1`, [OTHER]
      )).rows[0].available_balance;
      expect(otherWallet).toBe(1);

      // Branche gratuite refusée par le serveur dans issue_quote.
      await db.exec(`set test.role='service_role'; set test.uid='';`);
      await db.query(
        `update saas_ugc.studio_runtime_configs set billing='free' where model_id=$1`, [MODEL_2]
      );
      const hash2 = (await db.query<{ h: string }>(
        `select ugc_private.studio_spec_hash($1) as h`, [MODEL_2]
      )).rows[0].h;
      await expect(db.query(
        `select public.studio_runtime_issue_quote($1, $2, '{"prompt":"x"}'::jsonb, 0, $3, 1)`,
        [UID, MODEL_2, hash2]
      )).rejects.toThrow('quote_unavailable');
    } finally {
      await db.close();
    }
  });
});
