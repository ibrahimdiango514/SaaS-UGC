-- SORAHNEX Studio — phase 2 : circuit d'achat Studio isolé, recharge unifiée
-- à 100 FCFA/crédit, runtime sans branche gratuite, publication vérifiée et
-- neutralisation des anciens abonnements.
--
-- Cette migration ne touche pas SORAHNEX Grow et ne supprime aucune donnée
-- historique d'utilisateur ni de paiement.
-- Prérequis : `20261222120000_studio_credits_50_single_library.sql`.
-- Additive et rejouable.

begin;

-- 1. Configuration unique : 50 %, frais 0, recharge fixe 100 FCFA/crédit ----
update saas_ugc.ugc_app_settings
   set setting_value = setting_value || jsonb_build_object(
         'usd_to_xof', 620,
         'credit_value_xof', 100,
         'target_margin_percent', 50,
         'processing_cost_usd', 0,
         'require_known_provider_cost', true,
         'custom_recharge', jsonb_build_object('min_xof', 5000, 'max_xof', 350000, 'step_xof', 1000),
         'packs', jsonb_build_array(
           jsonb_build_object('pack_key', 'creator', 'label', 'Essentiel', 'price_xof', 5000, 'credits', 50, 'recommended', false),
           jsonb_build_object('pack_key', 'pro_creator', 'label', 'Créateur', 'price_xof', 15000, 'credits', 150, 'recommended', true),
           jsonb_build_object('pack_key', 'studio_business', 'label', 'Studio', 'price_xof', 35000, 'credits', 350, 'recommended', false)
         )
       ),
       updated_at = now()
 where setting_key = 'studio_pricing_config';

insert into saas_ugc.ugc_app_settings(setting_key, setting_value)
values (
  'studio_recharge_ladder',
  jsonb_build_object(
    'min_xof', 5000, 'max_xof', 350000, 'step_xof', 1000, 'rounding_xof', 100,
    'tiers', jsonb_build_array(
      jsonb_build_object('min_credits', 1, 'max_credits', null, 'xof_per_credit', 100)
    )
  )
)
on conflict (setting_key) do update
  set setting_value = excluded.setting_value, updated_at = now();

-- Le Studio fonctionne uniquement avec les crédits achetés.
update saas_ugc.ugc_app_settings
   set setting_value = jsonb_set(coalesce(setting_value, '{}'::jsonb), '{mode}', '"credits"'::jsonb, true),
       updated_at = now()
 where setting_key = 'studio_billing_mode';

-- Les paramètres de marge et de change restent aussi alignés côté table.
update saas_ugc.studio_pricing_settings
   set margin_target = 0.5000, usd_to_xof = 620, credit_value_xof = 100,
       processing_cost_usd = 0, updated_at = now()
 where id and (margin_target <> 0.5000 or usd_to_xof <> 620
               or credit_value_xof <> 100 or processing_cost_usd <> 0);

-- 2. Grille publique sans ancien barème dégressif ----------------------------
create or replace function public.studio_credit_grid()
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare v_cfg jsonb;
begin
  select s.setting_value into v_cfg
    from saas_ugc.ugc_app_settings s
   where s.setting_key = 'studio_pricing_config';
  if v_cfg is null then
    raise exception 'studio_pricing_not_configured';
  end if;

  return jsonb_build_object(
    'credit_value_xof', coalesce((v_cfg->>'credit_value_xof')::numeric, 100),
    'xof_per_credit', coalesce((v_cfg->>'credit_value_xof')::numeric, 100),
    'packs', coalesce(v_cfg->'packs', '[]'::jsonb),
    'custom_recharge', coalesce(v_cfg->'custom_recharge',
      '{"min_xof":5000,"max_xof":350000,"step_xof":1000}'::jsonb),
    'examples', coalesce(v_cfg->'examples', '[]'::jsonb),
    'target_margin_percent', coalesce((v_cfg->>'target_margin_percent')::numeric, 50),
    'updated_at', (select s.updated_at from saas_ugc.ugc_app_settings s
                    where s.setting_key = 'studio_pricing_config')
  );
end $$;

-- 3. Devis de recharge : formule fixe, sans palier ni remise ----------------
create or replace function public.studio_recharge_quote(p_amount_xof bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_cfg jsonb;
  v_cr jsonb;
  v_min bigint;
  v_max bigint;
  v_step bigint;
  v_credits bigint;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  select s.setting_value->'custom_recharge' into v_cfg
    from saas_ugc.ugc_app_settings s
   where s.setting_key = 'studio_pricing_config';
  v_cr := coalesce(v_cfg, '{"min_xof":5000,"max_xof":350000,"step_xof":1000}'::jsonb);
  v_min := (v_cr->>'min_xof')::bigint;
  v_max := (v_cr->>'max_xof')::bigint;
  v_step := greatest(coalesce((v_cr->>'step_xof')::bigint, 1000), 1);
  if v_min is null or v_max is null or v_min <= 0 or v_max <= v_min or v_step % 100 <> 0 then
    raise exception 'recharge_config_invalid';
  end if;
  if p_amount_xof is null or p_amount_xof < v_min or p_amount_xof > v_max
     or p_amount_xof % v_step <> 0 or p_amount_xof % 100 <> 0 then
    raise exception 'custom_amount_out_of_bounds';
  end if;

  v_credits := p_amount_xof / 100;
  if v_credits < 1 then raise exception 'custom_amount_out_of_bounds'; end if;

  return jsonb_build_object(
    'amount_xof', p_amount_xof,
    'credits', v_credits,
    'price_xof', p_amount_xof,
    'currency', 'XOF',
    'min_xof', v_min,
    'max_xof', v_max,
    'step_xof', v_step,
    'xof_per_credit', 100
  );
end $$;

-- 4. Prix serveur unique : packs exacts et recharge à 100 FCFA/crédit --------
create or replace function ugc_private.vyora_studio_price(
  p_kind text, p_pack_key text, p_amount_xof bigint
)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_cfg jsonb;
  v_cfg_at timestamptz;
  v_cr jsonb;
  v_pack jsonb;
  v_price bigint;
  v_credits bigint;
  v_label text;
  v_key text;
  v_min bigint;
  v_max bigint;
  v_step bigint;
begin
  select s.setting_value, s.updated_at into v_cfg, v_cfg_at
    from saas_ugc.ugc_app_settings s where s.setting_key = 'studio_pricing_config';
  if v_cfg is null then raise exception 'studio_pricing_not_configured'; end if;

  if p_kind = 'pack' then
    select p.value into v_pack
      from jsonb_array_elements(coalesce(v_cfg->'packs', '[]'::jsonb)) p
     where p.value->>'pack_key' = p_pack_key
     limit 1;
    if v_pack is null then raise exception 'unknown_pack'; end if;
    v_price := (v_pack->>'price_xof')::bigint;
    v_credits := (v_pack->>'credits')::bigint;
    if v_price is null or v_price <= 0 or v_credits is null or v_credits <= 0
       or v_price <> v_credits * 100 then
      raise exception 'invalid_pack_values';
    end if;
    v_label := 'Pack ' || coalesce(v_pack->>'label', p_pack_key);
    v_key := v_pack->>'pack_key';
  elsif p_kind = 'custom' then
    v_cr := coalesce(v_cfg->'custom_recharge',
      '{"min_xof":5000,"max_xof":350000,"step_xof":1000}'::jsonb);
    v_min := (v_cr->>'min_xof')::bigint;
    v_max := (v_cr->>'max_xof')::bigint;
    v_step := greatest(coalesce((v_cr->>'step_xof')::bigint, 1000), 1);
    if v_min is null or v_max is null or v_min <= 0 or v_max <= v_min or v_step % 100 <> 0 then
      raise exception 'recharge_config_invalid';
    end if;
    if p_amount_xof is null or p_amount_xof < v_min or p_amount_xof > v_max
       or p_amount_xof % v_step <> 0 or p_amount_xof % 100 <> 0 then
      raise exception 'custom_amount_out_of_bounds';
    end if;
    v_price := p_amount_xof;
    v_credits := p_amount_xof / 100;
    v_label := 'Recharge personnalisée';
    v_key := null;
    select p.value into v_pack
      from jsonb_array_elements(coalesce(v_cfg->'packs', '[]'::jsonb)) p
     where (p.value->>'price_xof')::bigint <= p_amount_xof
       and (p.value->>'price_xof')::bigint > 0
       and (p.value->>'credits')::bigint > 0
     order by (p.value->>'price_xof')::bigint desc
     limit 1;
  else
    raise exception 'invalid_order_kind';
  end if;

  if v_price is null or v_price <= 0 or v_credits is null or v_credits <= 0 then
    raise exception 'invalid_pack_values';
  end if;

  return jsonb_build_object(
    'kind', p_kind, 'pack_key', v_key, 'label', v_label,
    'price_xof', v_price, 'credits', v_credits, 'currency', 'XOF',
    'tier_pack_key', v_pack->>'pack_key', 'config_updated_at', v_cfg_at
  );
end $$;

revoke all on function ugc_private.vyora_studio_price(text, text, bigint) from public, anon, authenticated;

-- 5. Circuit d'achat Studio isolé : jamais ugc_create_recharge_order ----------
-- Crée une commande Studio pour un pack ou une recharge personnalisée, fige
-- prix et crédits, et garantit l'idempotence par (user_id, idempotency_key).
create or replace function ugc_private.studio_purchase_order(
  p_kind text,
  p_pack_key text,
  p_amount_xof bigint,
  p_provider text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_provider text := trim(coalesce(p_provider, ''));
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_price jsonb;
  v_order saas_ugc.ugc_recharge_orders%rowtype;
  v_purchase uuid;
  v_price_xof bigint;
  v_credits bigint;
  v_cfg_at timestamptz;
begin
  if v_user is null then raise exception 'not_authenticated'; end if;
  if p_kind not in ('pack', 'custom') then raise exception 'invalid_order_kind'; end if;
  if length(v_provider) = 0 or length(v_provider) > 40 or length(v_key) < 8 then
    raise exception 'invalid_purchase_request';
  end if;
  if regexp_replace(lower(v_provider), '[^a-z0-9]', '', 'g') like '%saspay%' then
    raise exception 'saspay_provider_name_reserved';
  end if;

  -- Une seule création à la fois par utilisateur : pas de double commande.
  perform pg_advisory_xact_lock(hashtextextended('studio-order:' || v_user::text, 0));

  v_price := ugc_private.vyora_studio_price(p_kind, p_pack_key, p_amount_xof);
  v_price_xof := (v_price->>'price_xof')::bigint;
  v_credits := (v_price->>'credits')::bigint;
  v_cfg_at := (v_price->>'config_updated_at')::timestamptz;

  if v_price_xof is null or v_price_xof <= 0 or v_credits is null or v_credits <= 0
     or v_price_xof <> v_credits * 100 then
    raise exception 'invalid_pack_values';
  end if;

  select * into v_order
    from saas_ugc.ugc_recharge_orders o
   where o.user_id = v_user and o.idempotency_key = v_key
   for update;
  if found then
    if v_order.provider is distinct from v_provider
       or v_order.order_kind is distinct from (v_price->>'kind')
       or v_order.pack_key is distinct from (v_price->>'pack_key')
       or v_order.amount_minor <> v_price_xof * 100
       or v_order.credits_to_grant <> v_credits then
      raise exception 'idempotency_key_reused';
    end if;
    select p.id into v_purchase
      from saas_ugc.ugc_credit_purchases p
     where p.recharge_order_id = v_order.id
     limit 1;
    return ugc_private.vyora_studio_order_json(v_order)
      || jsonb_build_object(
        'purchase_id', v_purchase,
        'price_xof', v_price_xof,
        'reused', true
      );
  end if;

  insert into saas_ugc.ugc_recharge_orders(
    user_id, amount_minor, currency, country_code, credits_to_grant, provider,
    idempotency_key, internal_reference, order_kind, pack_key, order_label,
    pricing_snapshot, pricing_quote
  ) values (
    v_user, v_price_xof * 100, 'XOF', 'ML', v_credits, v_provider,
    v_key, 'STU-' || upper(replace(gen_random_uuid()::text, '-', '')),
    p_kind, v_price->>'pack_key', v_price->>'label',
    v_price, null
  ) returning * into v_order;

  insert into saas_ugc.ugc_credit_purchases(
    user_id, recharge_order_id, pack_key, label, price_xof, credits_granted,
    price_per_credit_xof, config_updated_at
  ) values (
    v_user, v_order.id, nullif(v_price->>'pack_key', ''), v_price->>'label',
    v_price_xof, v_credits, 100, coalesce(v_cfg_at, now())
  ) returning id into v_purchase;

  return ugc_private.vyora_studio_order_json(v_order)
    || jsonb_build_object(
      'purchase_id', v_purchase,
      'price_xof', v_price_xof,
      'reused', false
    );
end $$;

revoke all on function ugc_private.studio_purchase_order(text, text, bigint, text, text) from public, anon, authenticated;

-- Achat d'un pack : 50/150/350 crédits exactement, sans passer par le circuit
-- générique ML (minimum 100 000 FCFA inchangé).
create or replace function public.studio_purchase_pack(
  p_pack_key text, p_provider text, p_idempotency_key text
)
returns jsonb
language sql
security definer
set search_path to ''
as $$
  select ugc_private.studio_purchase_order('pack', p_pack_key, null, p_provider, p_idempotency_key);
$$;

revoke all on function public.studio_purchase_pack(text, text, text) from public, anon;
grant execute on function public.studio_purchase_pack(text, text, text) to authenticated, service_role;

-- Recharge personnalisée Studio : 100 FCFA = 1 crédit, sans barème dégressif.
create or replace function public.studio_purchase_recharge(
  p_amount_xof bigint, p_provider text, p_idempotency_key text
)
returns jsonb
language sql
security definer
set search_path to ''
as $$
  select ugc_private.studio_purchase_order('custom', null, p_amount_xof, p_provider, p_idempotency_key);
$$;

revoke all on function public.studio_purchase_recharge(bigint, text, text) from public, anon;
grant execute on function public.studio_purchase_recharge(bigint, text, text) to authenticated, service_role;

-- 6. Runtime : refus serveur de la branche gratuite et du mode abonnement -----
create or replace function public.studio_runtime_issue_quote(
  p_user_id uuid,
  p_model_id uuid,
  p_params jsonb,
  p_cost numeric,
  p_hash text,
  p_revision integer
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  c saas_ugc.studio_runtime_configs%rowtype;
  q saas_ugc.studio_runtime_quotes%rowtype;
  m saas_ugc.studio_ai_models%rowtype;
  v_credits integer;
  v_expected text;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
  select * into m from saas_ugc.studio_ai_models where id = p_model_id;
  if not found then raise exception 'quote_unavailable'; end if;
  v_expected := '/api/v1/models/' || m.provider_model_id || '/estimate-cost';
  select * into c from saas_ugc.studio_runtime_configs where model_id = p_model_id;
  if not found
     or not c.enabled
     or c.billing is distinct from 'metered'
     or c.estimate_path is distinct from v_expected
     or c.revision is distinct from p_revision
     or p_hash is distinct from ugc_private.studio_spec_hash(p_model_id)
     or c.verified_at is null
     or c.verified_hash is distinct from ugc_private.studio_spec_hash(p_model_id)
     or c.max_cost_usd is null
     or c.max_cost_usd <= 0
     or p_cost is null or p_cost <= 0 or p_cost > c.max_cost_usd
     or p_params is null or jsonb_typeof(p_params) <> 'object'
     or octet_length(p_params::text) > 131072
     or not exists (
       select 1 from saas_ugc.studio_commercial_models cm
        where cm.model_id = p_model_id and cm.visibility = 'published')
     or not exists (
       select 1 from saas_ugc.studio_ai_models mm
        where mm.id = p_model_id and mm.account_access = 'available'
          and mm.public_catalog_present and mm.provider_enabled is true
          and mm.coming_soon is not true)
  then
    raise exception 'quote_unavailable';
  end if;
  if not (select enabled from saas_ugc.studio_runtime_limits where id) then
    raise exception 'runtime_disabled';
  end if;

  v_credits := ugc_private.studio_credits_for_margin(p_cost);
  if v_credits is null or v_credits < 1 then raise exception 'quote_unavailable'; end if;

  insert into saas_ugc.studio_runtime_quotes
    (user_id, model_id, params, spec_hash, config_revision, credits, estimated_usd, pricing_version)
  values
    (p_user_id, p_model_id, p_params, p_hash, p_revision, v_credits, p_cost, 'marge50-majoration100-v3')
  returning * into q;

  return jsonb_build_object(
    'quote_id', q.id,
    'credits', q.credits,
    'expires_at', q.expires_at,
    'cost_usd', q.estimated_usd,
    'pricing_version', q.pricing_version
  );
end $$;

revoke all on function public.studio_runtime_issue_quote(uuid, uuid, jsonb, numeric, text, integer) from public, anon, authenticated;
grant execute on function public.studio_runtime_issue_quote(uuid, uuid, jsonb, numeric, text, integer) to service_role;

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
  m saas_ugc.studio_ai_models%rowtype;
  ctx jsonb;
  jid uuid := gen_random_uuid();
  v_mode text := ugc_private.studio_billing_mode();
  v_available bigint;
  v_credits integer;
  v_expected text;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  ctx := public.studio_runtime_access();
  perform pg_advisory_xact_lock(hashtext('studio-start-' || uid::text));

  -- Bon de commande déjà créé : on renvoie le même job (idempotence).
  select * into j from saas_ugc.studio_runtime_jobs
   where user_id = uid and (request_key = p_request_key or quote_id = p_quote_id);
  if found then return jsonb_build_object('id', j.id, 'new', false); end if;

  -- Le Studio fonctionne uniquement avec les crédits achetés.
  if v_mode is distinct from 'credits' then raise exception 'subscription_not_available'; end if;

  select * into q from saas_ugc.studio_runtime_quotes
   where id = p_quote_id and user_id = uid for update;
  if not found or q.expires_at <= now() then raise exception 'quote_expired'; end if;

  select * into c from saas_ugc.studio_runtime_configs where model_id = q.model_id for update;
  select * into m from saas_ugc.studio_ai_models where id = q.model_id;
  if m.id is null then raise exception 'model_unavailable'; end if;
  v_expected := '/api/v1/models/' || m.provider_model_id || '/estimate-cost';

  if q.estimated_usd is null or q.estimated_usd <= 0 then raise exception 'model_unavailable'; end if;
  v_credits := ugc_private.studio_credits_for_margin(q.estimated_usd);

  if c.model_id is null
     or not c.enabled
     or c.billing is distinct from 'metered'
     or c.max_cost_usd is null or c.max_cost_usd <= 0
     or c.estimate_path is distinct from v_expected
     or c.revision <> q.config_revision
     or c.verified_at is null
     or c.verified_hash is distinct from ugc_private.studio_spec_hash(q.model_id)
     or q.spec_hash is distinct from c.verified_hash
     or q.credits <> v_credits
     or v_credits < 1
     or q.estimated_usd > c.max_cost_usd
     or not exists (
       select 1 from saas_ugc.studio_commercial_models cm
        where cm.model_id = q.model_id and cm.visibility = 'published')
     or m.account_access is distinct from 'available'
     or m.public_catalog_present is not true
     or m.provider_enabled is not true
     or m.coming_soon is true
  then
    raise exception 'model_unavailable';
  end if;

  select * into lim from saas_ugc.studio_runtime_limits where id for update;
  if not lim.enabled then raise exception 'runtime_disabled'; end if;

  if (select count(*) from saas_ugc.studio_runtime_jobs
       where user_id = uid and status in ('submitting', 'processing', 'uncertain')) >= 3
  then raise exception 'concurrency_limit'; end if;

  -- Solde et réservation : toujours contrôlés, jamais court-circuités.
  v_available := coalesce((select w.available_balance from saas_ugc.ugc_wallets w where w.user_id = uid), 0);
  if v_available < q.credits then raise exception 'insufficient_credits'; end if;

  perform ugc_private.apply_wallet_delta(
    uid, 'reserve', -q.credits::bigint, q.credits::bigint,
    'studio:reserve:' || jid::text, 'Réservation Studio universel',
    jsonb_build_object('studio_job_id', jid));

  insert into saas_ugc.studio_runtime_jobs
    (id, user_id, workspace_id, quote_id, request_key, model_id, status, credits, estimated_usd, quota_kind)
  values
    (jid, uid, (ctx->>'workspace_id')::uuid, q.id, p_request_key, q.model_id, 'submitting',
     q.credits, q.estimated_usd, c.quota_kind);
  update saas_ugc.studio_runtime_jobs set output_kind = c.output_kind where id = jid;
  return jsonb_build_object('id', jid, 'new', true);
end $$;

revoke all on function public.studio_runtime_start(uuid, uuid) from public, anon;
grant execute on function public.studio_runtime_start(uuid, uuid) to authenticated, service_role;

-- 7. Paiement en ligne : le prix de base (5000/15000/35000 ou montant libre)
-- est conservé dans l'historique d'achat, pas le montant majoré des frais.
create or replace function public.vyora_payment_studio_settle(
  p_order_id uuid, p_payment_id text, p_provider_status text,
  p_requested_amount numeric, p_currency text, p_fee numeric,
  p_charged numeric, p_net numeric, p_fee_mode text, p_reference text,
  p_source text, p_failure_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_order saas_ugc.ugc_recharge_orders%rowtype;
  v_status text := upper(coalesce(p_provider_status, ''));
  v_payment text := nullif(trim(coalesce(p_payment_id, '')), '');
  v_expected numeric;
  v_ledger uuid;
  v_base_xof bigint;
begin
  perform ugc_private.vyora_assert_service_role();
  if v_status not in ('PENDING', 'SUCCESS', 'FAILED', 'CANCELLED') then
    raise exception 'unknown_provider_status';
  end if;
  select * into v_order from saas_ugc.ugc_recharge_orders o where o.id = p_order_id for update;
  if not found or v_order.provider <> 'saspay' then raise exception 'payment_order_not_found'; end if;
  if v_order.provider_payment_id is not null and v_payment is not null
     and v_order.provider_payment_id <> v_payment then
    raise exception 'provider_reference_conflict';
  end if;
  if v_status = 'SUCCESS' and v_payment is null then raise exception 'payment_id_required'; end if;

  -- Déjà réglée : aucun second crédit, quel que soit le nombre d'appels.
  if v_order.status in ('paid', 'refunded') then
    update saas_ugc.ugc_recharge_orders
       set last_verified_at = now(), verify_count = verify_count + 1
     where id = p_order_id returning * into v_order;
    return ugc_private.vyora_studio_order_json(v_order)
      || jsonb_build_object('outcome', 'already_paid', 'credited', false);
  end if;

  if v_status = 'SUCCESS' then
    v_expected := v_order.amount_minor::numeric / 100;
    if p_requested_amount is null or p_requested_amount <> v_expected
       or upper(coalesce(trim(p_currency), '')) <> trim(v_order.currency::text) then
      update saas_ugc.ugc_recharge_orders
         set provider_payment_id = coalesce(provider_payment_id, v_payment),
             provider_status = v_status, failure_code = 'amount_mismatch',
             last_verified_at = now(), verify_count = verify_count + 1
       where id = p_order_id returning * into v_order;
      insert into saas_ugc.ugc_audit_logs(actor_user_id, action, target_type, target_id, details)
      values (v_order.user_id, 'saspay_amount_mismatch', 'recharge_order', p_order_id::text,
        jsonb_build_object('actor', 'system', 'expected', v_expected::text,
          'received', p_requested_amount::text, 'currency', p_currency, 'source', p_source));
      return ugc_private.vyora_studio_order_json(v_order)
        || jsonb_build_object('outcome', 'amount_mismatch', 'credited', false);
    end if;

    if v_order.status in ('failed', 'cancelled') then
      update saas_ugc.ugc_recharge_orders set status = 'processing', failure_code = null where id = p_order_id;
      insert into saas_ugc.ugc_audit_logs(actor_user_id, action, target_type, target_id, details)
      values (v_order.user_id, 'saspay_order_reopened', 'recharge_order', p_order_id::text,
        jsonb_build_object('actor', 'system', 'previous_status', v_order.status, 'source', p_source));
    end if;

    update saas_ugc.ugc_recharge_orders
       set provider_payment_id = coalesce(provider_payment_id, v_payment),
           provider_status = v_status,
           fee_charge_mode = case when p_fee_mode in ('ADD_ON', 'DEDUCTED') then p_fee_mode else fee_charge_mode end,
           fee_amount = coalesce(p_fee, fee_amount),
           charged_amount = coalesce(p_charged, charged_amount),
           net_amount = coalesce(p_net, net_amount),
           failure_code = null,
           last_verified_at = now(), verify_count = verify_count + 1
     where id = p_order_id;

    v_ledger := public.ugc_confirm_recharge(
      p_order_id, 'saspay', 'saspay:success:' || v_payment, coalesce(nullif(p_reference, ''), v_payment),
      v_order.amount_minor, v_order.currency, 'transaction.success',
      jsonb_build_object('source', p_source, 'payment_id', v_payment,
        'requested_amount', p_requested_amount::text, 'fee', p_fee::text,
        'charged', p_charged::text, 'net', p_net::text, 'fee_charge_mode', p_fee_mode)
    );

    v_base_xof := coalesce(
      nullif(v_order.pricing_snapshot->>'price_xof', '')::bigint,
      v_order.credits_to_grant * 100
    );

    insert into saas_ugc.ugc_credit_purchases(
      user_id, recharge_order_id, pack_key, label, price_xof, credits_granted,
      price_per_credit_xof, config_updated_at
    )
    select v_order.user_id, v_order.id, v_order.pack_key,
           coalesce(v_order.order_label, 'Recharge de crédits Studio'),
           v_base_xof, v_order.credits_to_grant,
           round(v_base_xof::numeric / v_order.credits_to_grant::numeric, 4),
           coalesce((v_order.pricing_snapshot->>'config_updated_at')::timestamptz, now())
     where not exists (
       select 1 from saas_ugc.ugc_credit_purchases p where p.recharge_order_id = v_order.id
     );

    insert into saas_ugc.ugc_notifications(user_id, title, body, kind, href)
    values (v_order.user_id, 'Paiement confirmé',
      v_order.credits_to_grant::text || ' crédits Studio ont été ajoutés à votre solde.',
      'success', '/app/credits');
    insert into saas_ugc.ugc_audit_logs(actor_user_id, action, target_type, target_id, details)
    values (v_order.user_id, 'saspay_payment_confirmed', 'recharge_order', p_order_id::text,
      jsonb_build_object('actor', 'system', 'credits', v_order.credits_to_grant,
        'amount_minor', v_order.amount_minor, 'payment_id', v_payment, 'source', p_source));

    select * into v_order from saas_ugc.ugc_recharge_orders o where o.id = p_order_id;
    return ugc_private.vyora_studio_order_json(v_order)
      || jsonb_build_object('outcome', 'paid', 'credited', true, 'ledger_id', v_ledger);
  end if;

  if v_status in ('FAILED', 'CANCELLED') then
    update saas_ugc.ugc_recharge_orders
       set status = case when status in ('pending', 'processing')
                         then (case when v_status = 'FAILED' then 'failed' else 'cancelled' end)
                         else status end,
           provider_payment_id = coalesce(provider_payment_id, v_payment),
           provider_status = v_status,
           failure_code = coalesce(nullif(p_failure_code, ''), lower(v_status)),
           last_verified_at = now(), verify_count = verify_count + 1
     where id = p_order_id returning * into v_order;
    return ugc_private.vyora_studio_order_json(v_order)
      || jsonb_build_object('outcome', lower(v_status), 'credited', false);
  end if;

  update saas_ugc.ugc_recharge_orders
     set status = case when status = 'pending' then 'processing' else status end,
         provider_payment_id = coalesce(provider_payment_id, v_payment),
         provider_status = v_status,
         last_verified_at = now(), verify_count = verify_count + 1
   where id = p_order_id returning * into v_order;
  return ugc_private.vyora_studio_order_json(v_order)
    || jsonb_build_object('outcome', 'pending', 'credited', false);
end $$;

revoke all on function public.vyora_payment_studio_settle(uuid, text, text, numeric, text, numeric, numeric, numeric, text, text, text, text) from public, anon, authenticated;
grant execute on function public.vyora_payment_studio_settle(uuid, text, text, numeric, text, numeric, numeric, numeric, text, text, text, text) to service_role;

-- 8. Catalogue : masquer les catégories vides côté serveur aussi ---------------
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
      'category_key', c.category_key, 'label', c.label_fr, 'description', c.description,
      'icon', c.icon, 'sort_order', c.sort_order, 'open', c.is_open and s.listed > 0,
      'listed', s.listed, 'generation_ready', s.ready) order by c.sort_order)
    from saas_ugc.studio_commercial_categories c
    cross join lateral (
      select count(*) filter (where v.visibility in ('listed', 'published')) as listed,
             count(*) filter (where v.visibility = 'published' and v.operational) as ready
      from saas_ugc.studio_commercial_catalog_v v where v.category_key = c.category_key
    ) s
    where c.is_open and s.listed > 0
  ), '[]'::jsonb);
end $$;

-- 9. Neutralisation des anciens abonnements (sans suppression d'historique) -----
-- Les lignes de plans et d'abonnements sont conservées pour l'audit et les
-- paiements passés ; seules les offres actives sont fermées.
update saas_ugc.ugc_plans
   set active = false, updated_at = now()
 where active;

update public.reelora_plans
   set active = false, updated_at = now()
 where active;

update saas_ugc.ugc_subscriptions
   set status = 'cancelled', updated_at = now()
 where status = 'active';

create or replace function ugc_private.ugc_subscription_offer_guard()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if new.status = 'active' then
    if not exists (
      select 1 from saas_ugc.ugc_plans p
       where p.plan_key = new.plan_key and p.active
    ) then
      raise exception 'subscription_offer_disabled';
    end if;
  end if;
  return new;
end $$;

revoke all on function ugc_private.ugc_subscription_offer_guard() from public, anon, authenticated;
drop trigger if exists ugc_subscriptions_offer_guard on saas_ugc.ugc_subscriptions;
create trigger ugc_subscriptions_offer_guard
  before insert or update on saas_ugc.ugc_subscriptions
  for each row execute function ugc_private.ugc_subscription_offer_guard();

-- 10. Filet de sécurité catalogue : rejouable, sans publication automatique ----
select ugc_private.studio_enforce_catalog_publication(20);

commit;
