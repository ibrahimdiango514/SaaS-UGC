-- -----------------------------------------------------------------------------
-- SORAHNEX Studio — VALIDATION PAYANTE DEPUIS L'ADMINISTRATION
--
-- Problème : une configuration ne peut être activée qu'après une génération
-- réelle réussie (`verified_at` + empreinte). Or une génération exige une
-- session utilisateur, ce qui empêche un administrateur de valider les modèles
-- avant leur publication.
--
-- Ce chemin est distinct et fermé :
--   * réservé aux administrateurs (`reelora_assert_admin`) ;
--   * confirmation explicite obligatoire (`p_confirm = true`) ;
--   * le devis est mesuré par le fournisseur (Edge), jamais inventé ;
--   * les crédits sont réservés sur le portefeuille de l'administrateur,
--     capturés en cas de succès, restitués en cas d'échec (mêmes RPC) ;
--   * un modèle n'est activé QUE si une tâche de validation est `succeeded`
--     avec au moins une sortie et un coût réel dans le plafond du modèle ;
--   * un échec est conservé comme échec : il ne vérifie rien.
--
-- Aucun plafond global de dépense n'est réintroduit. Aucune activation
-- automatique depuis le simple fait que le modèle est accessible.
-- -----------------------------------------------------------------------------

begin;

-- 1. Une tâche de validation est marquée comme telle ---------------------------
alter table saas_ugc.studio_runtime_jobs
  add column if not exists admin_validation boolean not null default false,
  add column if not exists validation_purpose text;

comment on column saas_ugc.studio_runtime_jobs.admin_validation is
  'Tâche lancée par un administrateur pour prouver qu''un modèle génère réellement. Aucun client ne la voit.';

-- 2. Modèles réellement candidats à une validation ----------------------------
-- Accès confirmé, fiche et intégration prouvées, prix fournisseur présent.
create or replace function public.studio_admin_validation_candidates(p_limit integer default 200)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform ugc_private.reelora_assert_admin();
  if p_limit is null or p_limit < 1 or p_limit > 500 then raise exception 'invalid_limit'; end if;
  return coalesce((
    select jsonb_agg(x order by x->>'category', x->>'provider_model_id')
    from (
      select jsonb_build_object(
        'model_id', m.id,
        'provider_model_id', m.provider_model_id,
        'display_name', m.display_name,
        'category', m.category,
        'max_cost_usd', c.max_cost_usd,
        'estimate_path', c.estimate_path,
        'output_kind', c.output_kind,
        'quota_kind', c.quota_kind,
        'already_enabled', coalesce(c.enabled, false),
        'verified', c.verified_at is not null and c.verified_hash = ugc_private.studio_spec_hash(m.id),
        'last_validation', (
          select jsonb_build_object('job_id', j.id, 'status', j.status, 'created_at', j.created_at)
          from saas_ugc.studio_runtime_jobs j
          where j.model_id = m.id and j.admin_validation
          order by j.created_at desc limit 1)
      ) x
      from saas_ugc.studio_ai_models m
      join saas_ugc.studio_model_integrations i on i.model_id = m.id
      join saas_ugc.studio_runtime_configs c on c.model_id = m.id
      where m.provider_key = 'muapi'
        and m.public_catalog_present and m.provider_enabled is true and m.coming_soon is not true
        and m.account_access = 'available'
        and i.status = 'integration_prepared'
        and i.spec_hash = ugc_private.studio_spec_hash(m.id)
        and m.provider_pricing is not null
        and c.max_cost_usd is not null and c.max_cost_usd > 0
        and c.estimate_path is not null
      order by m.category, m.provider_model_id
      limit p_limit
    ) s
  ), '[]'::jsonb);
end $$;
revoke all on function public.studio_admin_validation_candidates(integer) from public, anon;
grant execute on function public.studio_admin_validation_candidates(integer) to authenticated, service_role;

-- 3. Devis de validation : mesuré côté Edge, enregistré ici -------------------
create or replace function public.studio_admin_validation_quote(
  p_model_id uuid, p_params jsonb, p_cost numeric
) returns jsonb language plpgsql security definer set search_path = '' as $$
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
     or (c.verified_at is not null
         and c.verified_hash is distinct from ugc_private.studio_spec_hash(p_model_id))
  then raise exception 'validation_not_ready'; end if;

  if p_cost is null or p_cost <= 0 or p_cost > c.max_cost_usd then
    raise exception 'quote_unavailable';
  end if;
  if p_params is null or jsonb_typeof(p_params) <> 'object' or octet_length(p_params::text) > 131072 then
    raise exception 'quote_unavailable';
  end if;

  v_credits := ugc_private.studio_credits_for_cost(p_cost, c.billing);

  insert into saas_ugc.studio_runtime_quotes
    (user_id, model_id, params, spec_hash, config_revision, credits, estimated_usd, pricing_version)
  values
    (uid, p_model_id, p_params, ugc_private.studio_spec_hash(p_model_id), c.revision,
     v_credits, p_cost, 'admin-validation-v1')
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
revoke all on function public.studio_admin_validation_quote(uuid, jsonb, numeric) from public, anon;
grant execute on function public.studio_admin_validation_quote(uuid, jsonb, numeric) to authenticated, service_role;

-- 4. Démarrage : confirmation + réservation, aucun contrôle ignoré ------------
create or replace function public.studio_admin_validation_start(
  p_quote_id uuid, p_request_key uuid, p_confirm boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  q saas_ugc.studio_runtime_quotes%rowtype;
  c saas_ugc.studio_runtime_configs%rowtype;
  j saas_ugc.studio_runtime_jobs%rowtype;
  lim saas_ugc.studio_runtime_limits%rowtype;
  ctx jsonb;
  jid uuid := gen_random_uuid();
  v_available bigint;
begin
  perform ugc_private.reelora_assert_admin();
  if p_confirm is not true then raise exception 'confirmation_required'; end if;

  select * into j from saas_ugc.studio_runtime_jobs
   where user_id = uid and (request_key = p_request_key or quote_id = p_quote_id);
  if found then return jsonb_build_object('id', j.id, 'new', false); end if;

  ctx := public.studio_runtime_access();
  perform pg_advisory_xact_lock(hashtext('studio-start-' || uid::text));

  select * into q from saas_ugc.studio_runtime_quotes
   where id = p_quote_id and user_id = uid for update;
  if not found or q.expires_at <= now() then raise exception 'quote_expired'; end if;

  select * into c from saas_ugc.studio_runtime_configs where model_id = q.model_id for update;
  if not found
     or q.credits <> ugc_private.studio_credits_for_cost(q.estimated_usd, c.billing)
     or q.spec_hash is distinct from ugc_private.studio_spec_hash(q.model_id)
     or q.config_revision <> c.revision
     or c.max_cost_usd is null or c.max_cost_usd <= 0
     or q.estimated_usd > c.max_cost_usd
  then raise exception 'validation_not_ready'; end if;

  select * into lim from saas_ugc.studio_runtime_limits where id for update;
  if not lim.enabled then raise exception 'runtime_disabled'; end if;

  if (select count(*) from saas_ugc.studio_runtime_jobs
       where user_id = uid and status in ('submitting', 'processing', 'uncertain')) >= 3
  then raise exception 'concurrency_limit'; end if;

  if q.credits > 0 then
    v_available := coalesce((select w.available_balance from saas_ugc.ugc_wallets w where w.user_id = uid), 0);
    if v_available < q.credits then raise exception 'insufficient_credits'; end if;
    perform ugc_private.apply_wallet_delta(uid, 'reserve', -q.credits::bigint, q.credits::bigint,
      'studio:validation-reserve:' || jid::text, 'Réservation validation administrateur',
      jsonb_build_object('studio_job_id', jid, 'admin_validation', true));
  end if;

  insert into saas_ugc.studio_runtime_jobs
    (id, user_id, workspace_id, quote_id, request_key, model_id, status, credits, estimated_usd,
     quota_kind, admin_validation, validation_purpose)
  values
    (jid, uid, (ctx->>'workspace_id')::uuid, q.id, p_request_key, q.model_id, 'submitting',
     q.credits, q.estimated_usd, c.quota_kind, true, 'admin_validation')
  returning * into j;

  update saas_ugc.studio_runtime_jobs set output_kind = c.output_kind where id = jid;

  return jsonb_build_object(
    'id', jid, 'new', true, 'credits', q.credits, 'cost_usd', q.estimated_usd,
    'model_id', q.model_id, 'quote_id', q.id
  );
end $$;
revoke all on function public.studio_admin_validation_start(uuid, uuid, boolean) from public, anon;
grant execute on function public.studio_admin_validation_start(uuid, uuid, boolean) to authenticated, service_role;

-- 5. Vérification : seulement après un succès réel et une sortie réelle -------
create or replace function public.studio_admin_validation_verify(p_job_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  j saas_ugc.studio_runtime_jobs%rowtype;
  c saas_ugc.studio_runtime_configs%rowtype;
  m saas_ugc.studio_ai_models%rowtype;
  v_hash text;
  v_outputs integer;
begin
  if auth.role() is distinct from 'service_role' then
    perform ugc_private.reelora_assert_admin();
  end if;

  select * into j from saas_ugc.studio_runtime_jobs where id = p_job_id for update;
  if not found then raise exception 'job_not_found'; end if;
  if not j.admin_validation then raise exception 'not_a_validation_job'; end if;
  if j.status is distinct from 'succeeded' then raise exception 'validation_not_succeeded'; end if;

  v_outputs := coalesce(jsonb_array_length(j.outputs), 0);
  if v_outputs < 1 then raise exception 'validation_no_output'; end if;

  select * into c from saas_ugc.studio_runtime_configs where model_id = j.model_id for update;
  if not found then raise exception 'model_unavailable'; end if;
  if j.actual_usd is null or c.max_cost_usd is null or j.actual_usd > c.max_cost_usd then
    raise exception 'cost_exceeded';
  end if;

  select * into m from saas_ugc.studio_ai_models where id = j.model_id;
  if not found or m.account_access is distinct from 'available' then
    raise exception 'access_unconfirmed';
  end if;

  v_hash := ugc_private.studio_spec_hash(j.model_id);

  update saas_ugc.studio_runtime_configs
     set verified_hash = v_hash,
         verified_at = now(),
         verification_reference = 'admin-validation:' || j.id::text,
         enabled = true,
         revision = revision + 1,
         updated_at = now()
   where model_id = j.model_id
   returning * into c;

  return jsonb_build_object(
    'model_id', j.model_id,
    'provider_model_id', m.provider_model_id,
    'job_id', j.id,
    'verified_at', c.verified_at,
    'enabled', c.enabled,
    'actual_usd', j.actual_usd,
    'outputs', v_outputs,
    'credits', j.credits
  );
end $$;
revoke all on function public.studio_admin_validation_verify(uuid) from public, anon;
grant execute on function public.studio_admin_validation_verify(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';

commit;
