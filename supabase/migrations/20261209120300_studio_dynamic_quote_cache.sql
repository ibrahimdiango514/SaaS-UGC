-- -----------------------------------------------------------------------------
-- SORAHNEX Studio — DEVIS DYNAMIQUE PAR CONFIGURATION + CACHE MAÎTRISÉ
--
-- Défaut corrigé (mesuré en production le 2026-12-09) :
--   `studio_runtime_issue_quote` enregistrait `c.credits`, c'est-à-dire un
--   nombre de crédits FIXE par modèle. Le coût `p_cost` (durée, résolution,
--   paramètres) était stocké mais n'entrait pas dans le calcul. Un devis de
--   2,50 USD et un devis de 0,20 USD produisaient donc le même prix.
--
-- Ce que cette migration change :
--   1. une fonction unique `ugc_private.studio_credits_for_cost` applique la
--      seule formule commerciale : crédits = plafond((coût + 0,01) / 0,064516129),
--      0 crédit uniquement pour un modèle déclaré gratuit ;
--   2. `studio_runtime_issue_quote` calcule les crédits à partir du coût réel
--      du devis, plus depuis un tarif figé par modèle ;
--   3. `studio_runtime_start` revalide ce calcul (un devis modifié ne démarre
--      pas), au lieu de comparer à `c.credits` ;
--   4. un cache de devis fournisseur, à durée de vie bornée, évite de rappeler
--      MuAPI pour une configuration identique. La clé couvre le modèle, la
--      révision de configuration, l'empreinte de la fiche et l'empreinte des
--      paramètres. Un appel avec `refresh` force une nouvelle mesure.
--
-- Ce que cette migration NE fait PAS :
--   * aucun prix commercial modifié (100 FCFA/crédit, marge cible 60 %) ;
--   * aucun modèle activé, aucun crédit offert, aucune dépense ;
--   * aucune donnée supprimée (le cache est un ajout).
--
-- Migration PRÉPARÉE, NON APPLIQUÉE en production.
-- -----------------------------------------------------------------------------

begin;

-- 1. La formule unique, côté base --------------------------------------------
create or replace function ugc_private.studio_credits_for_cost(p_cost numeric, p_billing text)
returns integer language plpgsql immutable set search_path = '' as $$
begin
  if p_cost is null or p_cost < 0 then
    raise exception 'cost_invalid';
  end if;
  if p_billing = 'free' then
    -- Un modèle gratuit ne facture que s'il est réellement à 0 USD.
    if p_cost <> 0 then raise exception 'free_cost_invalid'; end if;
    return 0;
  end if;
  if p_cost <= 0 then raise exception 'cost_invalid'; end if;
  -- 100 FCFA par crédit, 620 FCFA par USD, marge cible 60 % :
  -- 40 FCFA de coût fournisseur couvert par crédit = 0,064516129 USD.
  -- Les 0,01 USD de coût fixe s'ajoutent au coût total de la génération.
  return greatest(1, ceil((p_cost + 0.01) / 0.064516129)::integer);
end $$;
revoke all on function ugc_private.studio_credits_for_cost(numeric, text) from public, anon, authenticated;

comment on function ugc_private.studio_credits_for_cost(numeric, text) is
  'Formule commerciale unique : crédits = plafond((coût USD + 0,01) / 0,064516129). 0 crédit seulement pour un modèle gratuit à 0 USD.';

-- 2. Version de tarification conservée avec le devis --------------------------
alter table saas_ugc.studio_runtime_quotes
  add column if not exists pricing_version text not null default 'marge60-v1';

comment on column saas_ugc.studio_runtime_quotes.pricing_version is
  'Version de la formule utilisée pour calculer les crédits du devis.';

-- 3. Devis : crédits calculés depuis le coût, jamais depuis un tarif figé -----
create or replace function public.studio_runtime_issue_quote(
  p_user_id uuid,
  p_model_id uuid,
  p_params jsonb,
  p_cost numeric,
  p_hash text,
  p_revision integer
)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
     or octet_length(p_params::text) > 131072
  then
    raise exception 'quote_unavailable';
  end if;

  if not (select enabled from saas_ugc.studio_runtime_limits where id) then
    raise exception 'runtime_disabled';
  end if;

  v_credits := ugc_private.studio_credits_for_cost(p_cost, c.billing);

  insert into saas_ugc.studio_runtime_quotes
    (user_id, model_id, params, spec_hash, config_revision, credits, estimated_usd, pricing_version)
  values
    (p_user_id, p_model_id, p_params, p_hash, p_revision, v_credits, p_cost, 'marge60-v1')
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

-- 4. Démarrage : le devis doit encore correspondre au calcul courant ----------
create or replace function public.studio_runtime_start(p_quote_id uuid, p_request_key uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
     or q.credits <> ugc_private.studio_credits_for_cost(q.estimated_usd, c.billing)
     or (v_mode <> 'credits' and not ((ctx->>'plan') = any (c.allowed_plans)))
  then raise exception 'model_unavailable'; end if;

  if not exists (select 1 from saas_ugc.studio_ai_models
                  where id = q.model_id and account_access = 'available'
                    and public_catalog_present and provider_enabled is true
                    and coming_soon is not true)
  then raise exception 'model_unavailable'; end if;

  -- Aucun plafond de dépense global : le solde fournisseur est géré hors Studio.
  -- On garde l'interrupteur d'urgence (`enabled`) et le plafond propre au modèle
  -- (`max_cost_usd`), qui est une borne de coût vérifiée, pas un budget.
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
revoke all on function public.studio_runtime_start(uuid, uuid) from public, anon;
grant execute on function public.studio_runtime_start(uuid, uuid) to authenticated, service_role;

-- 5. Cache de devis fournisseur ----------------------------------------------
-- Le cache ne fixe aucun prix : il évite seulement un nouvel appel `estimate-cost`
-- pour la MÊME configuration, pendant une durée bornée. Le devis de crédits est
-- toujours réémis par `studio_runtime_issue_quote` avec le coût mesuré.
create table if not exists saas_ugc.studio_quote_cache (
  model_id uuid not null references saas_ugc.studio_ai_models(id) on delete cascade,
  params_hash text not null,
  spec_hash text not null,
  config_revision integer not null,
  cost_usd numeric(14,6) not null check (cost_usd >= 0),
  currency text not null default 'USD' check (currency = 'USD'),
  provider_checked_at timestamptz not null default now(),
  expires_at timestamptz not null,
  hit_count integer not null default 0,
  primary key (model_id, params_hash, spec_hash, config_revision)
);

comment on table saas_ugc.studio_quote_cache is
  'Dernier coût fournisseur mesuré pour une configuration identique. Durée de vie bornée ; ne remplace jamais un devis.';

create index if not exists studio_quote_cache_expiry_idx
  on saas_ugc.studio_quote_cache (expires_at);

alter table saas_ugc.studio_quote_cache enable row level security;
revoke all on table saas_ugc.studio_quote_cache from public, anon, authenticated;

create or replace function public.studio_quote_cache_get(
  p_model_id uuid,
  p_params_hash text,
  p_hash text,
  p_revision integer
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v saas_ugc.studio_quote_cache%rowtype;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
  select * into v from saas_ugc.studio_quote_cache
   where model_id = p_model_id
     and params_hash = p_params_hash
     and spec_hash = p_hash
     and config_revision = p_revision
     and expires_at > now();
  if not found then return null; end if;
  update saas_ugc.studio_quote_cache set hit_count = hit_count + 1
   where model_id = v.model_id and params_hash = v.params_hash
     and spec_hash = v.spec_hash and config_revision = v.config_revision;
  return jsonb_build_object(
    'cost_usd', v.cost_usd,
    'currency', v.currency,
    'checked_at', v.provider_checked_at,
    'expires_at', v.expires_at
  );
end $$;
revoke all on function public.studio_quote_cache_get(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.studio_quote_cache_get(uuid, text, text, integer) to service_role;

create or replace function public.studio_quote_cache_put(
  p_model_id uuid,
  p_params_hash text,
  p_hash text,
  p_revision integer,
  p_cost numeric,
  p_ttl_seconds integer default 300
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_ttl integer := least(greatest(coalesce(p_ttl_seconds, 300), 30), 900);
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
  if p_cost is null or p_cost < 0 then raise exception 'cost_invalid'; end if;
  if p_params_hash is null or length(p_params_hash) <> 64 then raise exception 'params_hash_invalid'; end if;
  if not exists (select 1 from saas_ugc.studio_ai_models where id = p_model_id) then
    raise exception 'model_not_found';
  end if;
  insert into saas_ugc.studio_quote_cache
    (model_id, params_hash, spec_hash, config_revision, cost_usd, provider_checked_at, expires_at)
  values
    (p_model_id, p_params_hash, p_hash, p_revision, p_cost, now(), now() + make_interval(secs => v_ttl))
  on conflict (model_id, params_hash, spec_hash, config_revision) do update
    set cost_usd = excluded.cost_usd,
        provider_checked_at = excluded.provider_checked_at,
        expires_at = excluded.expires_at,
        hit_count = 0;
  return true;
end $$;
revoke all on function public.studio_quote_cache_put(uuid, text, text, integer, numeric, integer) from public, anon, authenticated;
grant execute on function public.studio_quote_cache_put(uuid, text, text, integer, numeric, integer) to service_role;

-- Entretien : seules les entrées expirées depuis plus d'un jour sont retirées.
create or replace function public.studio_quote_cache_purge(p_days integer default 1)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
  delete from saas_ugc.studio_quote_cache
   where expires_at < now() - make_interval(days => greatest(coalesce(p_days, 1), 0));
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.studio_quote_cache_purge(integer) from public, anon, authenticated;
grant execute on function public.studio_quote_cache_purge(integer) to service_role;

notify pgrst, 'reload schema';

commit;
