-- SORAHNEX Connect — surveillance persistante du fournisseur social.
--
-- MÉCANISME PRÉPARÉ, NON APPLIQUÉ (gel production) : ce fichier est prêt à
-- être appliqué avec la fenêtre de déploiement, dans cet ordre :
--   1. appliquer cette migration,
--   2. déployer le bundle sorahnex-connect (action système
--      `system.social-health`, chargeur réépinglé),
--   3. le cron ci-dessous commence alors à alimenter l'historique.
--
-- Chaîne : pg_cron (`sorahnex-social-health`, toutes les 30 min décalées,
-- fréquence modifiable via cron.schedule) → pg_net → Edge sorahnex-connect
-- (action système authentifiée par le jeton Vault existant `sorahnex_connect_system_token`)
-- → sonde `GET /profiles?limit=1` (aucune génération, quota quasi nul)
-- → RPC `bg_record_social_health` → table d'historique ci-dessous.
--
-- RÈGLE DE GOUVERNANCE (aucune désactivation automatique) :
--   * un verdict `quota` (429) ou `temporaire` (5xx/réseau) n'est JAMAIS
--     une indisponibilité confirmée : l'historique le montre, l'administrateur
--     décide ; aucune plateforme n'est retirée sur une erreur isolée ;
--   * la disponibilité des plateformes reste la source de vérité côté code
--     (registre frontend + refus serveur), inchangée par cette surveillance ;
--   * rétention : les contrôles de plus de 180 jours sont purgés à chaque
--     enregistrement.

create table if not exists saas_business.social_provider_health_checks (
  id              uuid primary key default gen_random_uuid(),
  checked_at      timestamptz not null default now(),
  configured      boolean not null,
  reachable       boolean not null default false,
  http_status     integer,
  latency_ms      integer,
  verdict         text not null check (verdict in ('ok', 'non_configure', 'quota', 'auth', 'temporaire', 'erreur')),
  error_code      text,
  detail          text,
  trigger_source  text not null default 'cron' check (trigger_source in ('cron', 'manuel', 'systeme')),
  created_at      timestamptz not null default now()
);

create index if not exists social_provider_health_recent_idx
  on saas_business.social_provider_health_checks (checked_at desc);

alter table saas_business.social_provider_health_checks enable row level security;

drop policy if exists social_provider_health_admin_read on saas_business.social_provider_health_checks;
create policy social_provider_health_admin_read
  on saas_business.social_provider_health_checks
  for select
  to authenticated
  using (public.is_platform_admin());

-- ---------------------------------------------------------------------------
-- Enregistrement d'un contrôle (Edge système uniquement)
-- ---------------------------------------------------------------------------

create or replace function saas_business.bg_record_social_health(
  p_configured boolean,
  p_reachable boolean,
  p_http_status integer,
  p_latency_ms integer,
  p_verdict text,
  p_error_code text default null,
  p_detail text default null,
  p_trigger_source text default 'cron'
) returns uuid
language plpgsql security definer
set search_path to 'pg_catalog', 'saas_business'
as $fn$
declare
  v_id uuid;
begin
  if p_verdict is null or p_verdict not in ('ok', 'non_configure', 'quota', 'auth', 'temporaire', 'erreur') then
    raise exception 'invalid health verdict' using errcode = '22023';
  end if;

  insert into saas_business.social_provider_health_checks
    (configured, reachable, http_status, latency_ms, verdict, error_code, detail, trigger_source)
  values
    (coalesce(p_configured, false), coalesce(p_reachable, false), p_http_status,
     greatest(coalesce(p_latency_ms, 0), 0), p_verdict,
     nullif(left(coalesce(p_error_code, ''), 80), ''),
     nullif(left(coalesce(p_detail, ''), 500), ''),
     case when p_trigger_source in ('cron', 'manuel', 'systeme') then p_trigger_source else 'cron' end)
  returning id into v_id;

  -- Rétention bornée : l'historique utile tient en mémoire d'administrateur.
  delete from saas_business.social_provider_health_checks
   where checked_at < now() - interval '180 days';

  return v_id;
end
$fn$;

revoke all on function saas_business.bg_record_social_health(boolean, boolean, integer, integer, text, text, text, text) from public, anon, authenticated;
grant execute on function saas_business.bg_record_social_health(boolean, boolean, integer, integer, text, text, text, text) to bg_edge, service_role;

-- Wrapper public réservé au service_role (l'Edge appelle via PostgREST).
create or replace function public.bg_record_social_health(
  p_configured boolean,
  p_reachable boolean,
  p_http_status integer,
  p_latency_ms integer,
  p_verdict text,
  p_error_code text default null,
  p_detail text default null,
  p_trigger_source text default 'cron'
) returns uuid
language plpgsql security definer
set search_path to 'pg_catalog', 'saas_business'
as $fn$
begin
  return saas_business.bg_record_social_health(
    p_configured, p_reachable, p_http_status, p_latency_ms,
    p_verdict, p_error_code, p_detail, p_trigger_source);
end
$fn$;

revoke all on function public.bg_record_social_health(boolean, boolean, integer, integer, text, text, text, text) from public, anon, authenticated;
grant execute on function public.bg_record_social_health(boolean, boolean, integer, integer, text, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Lecture administrateur (historique récent, contrôle interne d'accès)
-- ---------------------------------------------------------------------------

create or replace function saas_business.bg_social_health_recent(
  p_limit integer default 20
) returns table (
  checked_at     timestamptz,
  configured     boolean,
  reachable      boolean,
  http_status    integer,
  latency_ms     integer,
  verdict        text,
  error_code     text,
  trigger_source text
)
language plpgsql stable security definer
set search_path to 'pg_catalog', 'saas_business'
as $fn$
begin
  if not public.is_platform_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  return query
    select h.checked_at, h.configured, h.reachable, h.http_status,
           h.latency_ms, h.verdict, h.error_code, h.trigger_source
      from saas_business.social_provider_health_checks h
     order by h.checked_at desc
     limit least(greatest(coalesce(p_limit, 20), 1), 100);
end
$fn$;

revoke all on function saas_business.bg_social_health_recent(integer) from public, anon;
grant execute on function saas_business.bg_social_health_recent(integer) to authenticated;

-- Wrapper public (signature identique, pattern des wrappers existants).
create or replace function public.bg_social_health_recent(
  p_limit integer default 20
) returns table (
  checked_at     timestamptz,
  configured     boolean,
  reachable      boolean,
  http_status    integer,
  latency_ms     integer,
  verdict        text,
  error_code     text,
  trigger_source text
)
language plpgsql stable security definer
set search_path to 'pg_catalog', 'saas_business'
as $fn$
begin
  return query select * from saas_business.bg_social_health_recent(p_limit);
end
$fn$;

revoke all on function public.bg_social_health_recent(integer) from public, anon;
grant execute on function public.bg_social_health_recent(integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Déclenchement périodique : toutes les 30 minutes, décalées (:12/:42).
-- Fréquence configurable via cron.schedule / cron.unschedule sur ce nom.
-- ---------------------------------------------------------------------------

select cron.schedule(
  'sorahnex-social-health',
  '12,42 * * * *',
  $cmd$
    select net.http_post(
      url := 'https://xbuuhfwobrafcbgtdgjx.supabase.co/functions/v1/sorahnex-connect',
      body := '{"action":"system.social-health"}'::jsonb,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-sorahnex-system-token',
        coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'sorahnex_connect_system_token'), '')),
      timeout_milliseconds := 60000
    );
  $cmd$
);

notify pgrst, 'reload schema';
