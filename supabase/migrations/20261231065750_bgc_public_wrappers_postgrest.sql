-- =====================================================================
-- 31/12/2026 — Exposition PostgREST des RPC et tables Business Grow
-- Correctif de l'erreur production :
--   « Could not find the function public.bgc_connection_upsert(...)
--     in the schema cache »
--
-- Contexte : toutes les fonctions bgc_* / bg_* utilisées par l'Edge
-- sorahnex-connect vivent dans le schéma saas_business, absent de
-- pgrst.db_schemas (public, saas_ugc, storage, graphql_public).
-- L'Edge appelle /rest/v1/rpc/<fonction> et /rest/v1/<table> :
-- PostgREST ne résout que dans les schémas exposés — d'où l'erreur
-- RPC remontée à l'utilisateur et des lectures REST silencieusement
-- vides (restSelect renvoie [] sans lever d'erreur).
--
-- Correctif à la source, sans modifier l'Edge déployée :
--   1. wrappers public.* SECURITY DEFINER aux signatures identiques
--      (noms, types, valeurs par défaut) des fonctions saas_business,
--      EXECUTE accordé au seul rôle service_role. Les fonctions
--      internes gardent le contrôle d'appartenance au workspace
--      (saas_business.bg_require_workspace / bg_can_workspace) :
--      aucun affaiblissement des contrôles.
--   2. vues public.bgc_* (security_barrier) sur les 4 tables
--      lues/mises à jour via REST par l'Edge, accordées au seul
--      service_role (anon et authenticated : aucun droit).
--   3. rechargement du cache de schéma PostgREST (notify pgrst).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Wrappers fonctions — signatures identiques à saas_business
-- ---------------------------------------------------------------------

create or replace function public.bgc_connection_upsert(
  p_user_id uuid, p_workspace_id uuid, p_provider text, p_label text,
  p_status text, p_external_label text default null,
  p_metadata jsonb default '{}'::jsonb)
returns uuid
language plpgsql security definer
set search_path to 'pg_catalog', 'saas_business'
as $fn$
begin
  return saas_business.bgc_connection_upsert(
    p_user_id, p_workspace_id, p_provider, p_label, p_status,
    p_external_label, p_metadata);
end
$fn$;

create or replace function public.bgc_connection_set_status(
  p_user_id uuid, p_workspace_id uuid, p_connection_id uuid,
  p_status text, p_error text default null)
returns void
language plpgsql security definer
set search_path to 'pg_catalog', 'saas_business'
as $fn$
begin
  perform saas_business.bgc_connection_set_status(
    p_user_id, p_workspace_id, p_connection_id, p_status, p_error);
  return;
end
$fn$;

create or replace function public.bgc_run_append(
  p_user_id uuid, p_workspace_id uuid, p_connection_id uuid,
  p_provider text, p_action text, p_ok boolean,
  p_records integer default 0, p_detail text default null)
returns uuid
language plpgsql security definer
set search_path to 'pg_catalog', 'saas_business'
as $fn$
begin
  return saas_business.bgc_run_append(
    p_user_id, p_workspace_id, p_connection_id, p_provider, p_action,
    p_ok, p_records, p_detail);
end
$fn$;

create or replace function public.bgc_social_account_upsert(
  p_user_id uuid, p_workspace_id uuid, p_connection_id uuid,
  p_platform text, p_zernio_account_id text,
  p_profile_id text default null, p_username text default null,
  p_display_name text default null, p_status text default 'connected',
  p_needs_reconnect boolean default false, p_avatar_url text default null)
returns uuid
language plpgsql security definer
set search_path to 'pg_catalog', 'saas_business'
as $fn$
begin
  return saas_business.bgc_social_account_upsert(
    p_user_id, p_workspace_id, p_connection_id, p_platform,
    p_zernio_account_id, p_profile_id, p_username, p_display_name,
    p_status, p_needs_reconnect, p_avatar_url);
end
$fn$;

create or replace function public.bgc_social_account_set_status(
  p_workspace_id uuid, p_zernio_account_id text, p_status text)
returns void
language plpgsql security definer
set search_path to 'pg_catalog', 'saas_business'
as $fn$
begin
  perform saas_business.bgc_social_account_set_status(
    p_workspace_id, p_zernio_account_id, p_status);
  return;
end
$fn$;

create or replace function public.bgc_social_post_upsert(
  p_user_id uuid, p_workspace_id uuid, p_connection_id uuid,
  p_external_id text, p_zernio_post_id text default null,
  p_source text default 'connect', p_content text default '',
  p_media jsonb default '[]'::jsonb, p_destinations jsonb default '[]'::jsonb,
  p_scheduled_for text default null, p_status text default 'publishing',
  p_error text default null, p_payload jsonb default '{}'::jsonb)
returns uuid
language plpgsql security definer
set search_path to 'pg_catalog', 'saas_business'
as $fn$
begin
  return saas_business.bgc_social_post_upsert(
    p_user_id, p_workspace_id, p_connection_id, p_external_id,
    p_zernio_post_id, p_source, p_content, p_media, p_destinations,
    p_scheduled_for, p_status, p_error, p_payload);
end
$fn$;

create or replace function public.bgc_social_post_set_status(
  p_zernio_post_id text, p_status text, p_error text default null,
  p_published_urls jsonb default '[]'::jsonb)
returns void
language plpgsql security definer
set search_path to 'pg_catalog', 'saas_business'
as $fn$
begin
  perform saas_business.bgc_social_post_set_status(
    p_zernio_post_id, p_status, p_error, p_published_urls);
  return;
end
$fn$;

create or replace function public.bgc_social_post_set_module_record(
  p_local_id uuid, p_module_record_id uuid)
returns void
language plpgsql security definer
set search_path to 'pg_catalog', 'saas_business'
as $fn$
begin
  perform saas_business.bgc_social_post_set_module_record(
    p_local_id, p_module_record_id);
  return;
end
$fn$;

create or replace function public.bgc_vault_get(
  p_connection_id uuid, p_kind text)
returns text
language plpgsql security definer
set search_path to 'pg_catalog', 'saas_business'
as $fn$
begin
  return saas_business.bgc_vault_get(p_connection_id, p_kind);
end
$fn$;

create or replace function public.bgc_vault_set(
  p_connection_id uuid, p_kind text, p_secret text)
returns void
language plpgsql security definer
set search_path to 'pg_catalog', 'saas_business'
as $fn$
begin
  perform saas_business.bgc_vault_set(p_connection_id, p_kind, p_secret);
  return;
end
$fn$;

create or replace function public.bgc_vault_purge(
  p_connection_id uuid)
returns integer
language plpgsql security definer
set search_path to 'pg_catalog', 'saas_business'
as $fn$
begin
  return saas_business.bgc_vault_purge(p_connection_id);
end
$fn$;

create or replace function public.bgc_webhook_seen(
  p_workspace_id uuid, p_provider text, p_event_key text,
  p_payload_hash text default null)
returns boolean
language plpgsql security definer
set search_path to 'pg_catalog', 'saas_business'
as $fn$
begin
  return saas_business.bgc_webhook_seen(
    p_workspace_id, p_provider, p_event_key, p_payload_hash);
end
$fn$;

create or replace function public.bg_create_scoped_module_record(
  p_user_id uuid, p_workspace_id uuid, p_category text, p_data jsonb,
  p_dedupe_key text default null)
returns uuid
language plpgsql security definer
set search_path to 'pg_catalog', 'saas_business'
as $fn$
begin
  return saas_business.bg_create_scoped_module_record(
    p_user_id, p_workspace_id, p_category, p_data, p_dedupe_key);
end
$fn$;

create or replace function public.bg_update_module_record(
  p_user_id uuid, p_record_id uuid, p_data jsonb)
returns boolean
language plpgsql security definer
set search_path to 'pg_catalog', 'saas_business'
as $fn$
begin
  return saas_business.bg_update_module_record(
    p_user_id, p_record_id, p_data);
end
$fn$;

-- Droits : EXECUTE au seul service_role (retrait PUBLIC / anon /
-- authenticated — les wrappers ne doivent jamais être appelables
-- directement par un client authentifié).
revoke all on function public.bgc_connection_upsert(uuid, uuid, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.bgc_connection_set_status(uuid, uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.bgc_run_append(uuid, uuid, uuid, text, text, boolean, integer, text) from public, anon, authenticated;
revoke all on function public.bgc_social_account_upsert(uuid, uuid, uuid, text, text, text, text, text, text, boolean, text) from public, anon, authenticated;
revoke all on function public.bgc_social_account_set_status(uuid, text, text) from public, anon, authenticated;
revoke all on function public.bgc_social_post_upsert(uuid, uuid, uuid, text, text, text, text, jsonb, jsonb, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.bgc_social_post_set_status(text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.bgc_social_post_set_module_record(uuid, uuid) from public, anon, authenticated;
revoke all on function public.bgc_vault_get(uuid, text) from public, anon, authenticated;
revoke all on function public.bgc_vault_set(uuid, text, text) from public, anon, authenticated;
revoke all on function public.bgc_vault_purge(uuid) from public, anon, authenticated;
revoke all on function public.bgc_webhook_seen(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.bg_create_scoped_module_record(uuid, uuid, text, jsonb, text) from public, anon, authenticated;
revoke all on function public.bg_update_module_record(uuid, uuid, jsonb) from public, anon, authenticated;

grant execute on function public.bgc_connection_upsert(uuid, uuid, text, text, text, text, jsonb) to service_role;
grant execute on function public.bgc_connection_set_status(uuid, uuid, uuid, text, text) to service_role;
grant execute on function public.bgc_run_append(uuid, uuid, uuid, text, text, boolean, integer, text) to service_role;
grant execute on function public.bgc_social_account_upsert(uuid, uuid, uuid, text, text, text, text, text, text, boolean, text) to service_role;
grant execute on function public.bgc_social_account_set_status(uuid, text, text) to service_role;
grant execute on function public.bgc_social_post_upsert(uuid, uuid, uuid, text, text, text, text, jsonb, jsonb, text, text, text, jsonb) to service_role;
grant execute on function public.bgc_social_post_set_status(text, text, text, jsonb) to service_role;
grant execute on function public.bgc_social_post_set_module_record(uuid, uuid) to service_role;
grant execute on function public.bgc_vault_get(uuid, text) to service_role;
grant execute on function public.bgc_vault_set(uuid, text, text) to service_role;
grant execute on function public.bgc_vault_purge(uuid) to service_role;
grant execute on function public.bgc_webhook_seen(uuid, text, text, text) to service_role;
grant execute on function public.bg_create_scoped_module_record(uuid, uuid, text, jsonb, text) to service_role;
grant execute on function public.bg_update_module_record(uuid, uuid, jsonb) to service_role;

-- ---------------------------------------------------------------------
-- 2. Vues tables (lues/mises à jour via REST par l'Edge)
-- ---------------------------------------------------------------------

create or replace view public.bgc_connections
  with (security_barrier = true) as
  select * from saas_business.bgc_connections;

create or replace view public.bgc_social_accounts
  with (security_barrier = true) as
  select * from saas_business.bgc_social_accounts;

create or replace view public.bgc_social_posts
  with (security_barrier = true) as
  select * from saas_business.bgc_social_posts;

create or replace view public.bgc_webhook_deliveries
  with (security_barrier = true) as
  select * from saas_business.bgc_webhook_deliveries;

revoke all on public.bgc_connections from public, anon, authenticated;
revoke all on public.bgc_social_accounts from public, anon, authenticated;
revoke all on public.bgc_social_posts from public, anon, authenticated;
revoke all on public.bgc_webhook_deliveries from public, anon, authenticated;

grant select, insert, update, delete on public.bgc_connections to service_role;
grant select, insert, update, delete on public.bgc_social_accounts to service_role;
grant select, insert, update, delete on public.bgc_social_posts to service_role;
grant select, insert, update, delete on public.bgc_webhook_deliveries to service_role;

-- ---------------------------------------------------------------------
-- 3. Rechargement immédiat du cache de schéma PostgREST
-- ---------------------------------------------------------------------

notify pgrst, 'reload schema';
