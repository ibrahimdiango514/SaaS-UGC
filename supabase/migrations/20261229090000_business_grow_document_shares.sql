-- Business Grow — partages sécurisés de documents commerciaux (devis/factures).
--
-- Objectif : un lien de partage dont les consultations sont RÉELLEMENT
-- enregistrées côté serveur. Le vendeur crée un partage depuis son espace
-- (authentifié, workspace vérifié) ; le client ouvre le lien sans compte :
-- la RPC publique `bg_document_share_open` retrouve l'instantané du document
-- par l'empreinte SHA-256 du jeton, incrémente les vues et horodate la
-- première/dernière consultation. Le client peut accepter/refuser un devis
-- (`bg_document_share_respond`). Aucune autre donnée de l'entreprise n'est
-- exposée : la RPC ne retourne que l'instantané figé au moment du partage.
--
-- Le jeton n'est jamais stocké en clair (empreinte seulement) et n'est
-- retourné qu'à la création. Révocation = suppression de la ligne (le lien
-- cesse immédiatement de fonctionner).
--
-- Application : **APPLIQUÉE le 2026-12-29** sur autorisation explicite de
-- l'utilisateur (connecteur Supabase). Idempotente. Correctif du même jour :
-- `bg_document_share_list` — l'ORDER BY sur la requête agrégée était rejeté
-- par PostgreSQL (42803) à l'exécution ; tri déplacé dans une sous-requête
-- ordonnée (fonction remplacée en base puis corrigée ici). Avant cette
-- application, le frontend basculait sur l'ancien lien stateless sans
-- jamais afficher de statut « consulté » fabriqué.

begin;

create extension if not exists pgcrypto with schema extensions;

create table if not exists saas_business.bg_document_shares (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('devis', 'facture', 'commande')),
  document_ref text not null check (char_length(document_ref) between 1 and 80),
  document_number text not null check (char_length(document_number) between 1 and 60),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object' and pg_column_size(snapshot) <= 32768),
  token_hash text not null unique check (char_length(token_hash) = 64),
  expires_at timestamptz,
  views integer not null default 0 check (views >= 0),
  first_viewed_at timestamptz,
  last_viewed_at timestamptz,
  response text check (response is null or response in ('accepte', 'refuse')),
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists bg_document_shares_workspace_created
  on saas_business.bg_document_shares (workspace_id, created_at desc);

alter table saas_business.bg_document_shares enable row level security;
revoke all on table saas_business.bg_document_shares from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Création (vendeur authentifié, accès workspace verrouillé comme le journal)
-- ---------------------------------------------------------------------------
create or replace function public.bg_document_share_create(
  p_workspace_id uuid,
  p_kind text,
  p_document_ref text,
  p_document_number text,
  p_snapshot jsonb,
  p_expires_days integer default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_token text;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_workspace_id is null then raise exception 'invalid_workspace'; end if;
  perform saas_business.bg_lock_workspace_access(v_uid, p_workspace_id, true);
  if p_kind is null or p_kind not in ('devis', 'facture', 'commande') then
    raise exception 'invalid_kind';
  end if;
  if p_document_ref is null or char_length(p_document_ref) < 1 or char_length(p_document_ref) > 80
     or p_document_number is null or char_length(p_document_number) < 1 or char_length(p_document_number) > 60 then
    raise exception 'invalid_document_ref';
  end if;
  if p_snapshot is null or jsonb_typeof(p_snapshot) <> 'object' or pg_column_size(p_snapshot) > 32768 then
    raise exception 'invalid_snapshot';
  end if;
  if p_expires_days is not null and (p_expires_days < 1 or p_expires_days > 365) then
    raise exception 'invalid_expiry';
  end if;

  v_token := translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');
  insert into saas_business.bg_document_shares
    (workspace_id, created_by, kind, document_ref, document_number, snapshot, token_hash, expires_at)
  values (
    p_workspace_id, v_uid, p_kind, p_document_ref, p_document_number, p_snapshot,
    encode(extensions.digest(v_token, 'sha256'), 'hex'),
    case when p_expires_days is null then null else now() + make_interval(days => p_expires_days) end
  )
  returning id into v_id;

  return jsonb_build_object('share_id', v_id, 'token', v_token);
end $$;
revoke all on function public.bg_document_share_create(uuid, text, text, text, jsonb, integer) from public, anon;
grant execute on function public.bg_document_share_create(uuid, text, text, text, jsonb, integer) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Statistiques vendeur (authentifié, workspace verrouillé en lecture)
-- ---------------------------------------------------------------------------
create or replace function public.bg_document_share_list(p_workspace_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_rows jsonb;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_workspace_id is null then raise exception 'invalid_workspace'; end if;
  perform saas_business.bg_lock_workspace_access(v_uid, p_workspace_id, false);

  -- Tri dans une sous-requête ordonnée AVANT l'agrégat : l'ancienne forme
  -- (ORDER BY s.created_at sur la requête agrégée) est rejetée par PostgreSQL
  -- (42803) à l'exécution. Corrigé en base puis ici le 2026-12-29 (activation).
  select coalesce(jsonb_agg(elem), '[]'::jsonb)
    into v_rows
  from (
    select (to_jsonb(s) - 'snapshot' - 'token_hash') as elem
    from saas_business.bg_document_shares s
    where s.workspace_id = p_workspace_id
    order by s.created_at desc
    limit 500
  ) sub;

  return jsonb_build_object('shares', v_rows);
end $$;
revoke all on function public.bg_document_share_list(uuid) from public, anon;
grant execute on function public.bg_document_share_list(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Ouverture publique : enregistre la consultation, retourne l'instantané seul
-- ---------------------------------------------------------------------------
create or replace function public.bg_document_share_open(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text;
  v_share saas_business.bg_document_shares%rowtype;
begin
  if p_token is null or char_length(p_token) < 16 or char_length(p_token) > 200 then
    raise exception 'share_not_found';
  end if;
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');

  select * into v_share
  from saas_business.bg_document_shares
  where token_hash = v_hash
  for update;

  if not found then raise exception 'share_not_found'; end if;
  if v_share.expires_at is not null and v_share.expires_at < now() then
    raise exception 'share_expired';
  end if;

  update saas_business.bg_document_shares
  set views = views + 1,
      first_viewed_at = coalesce(first_viewed_at, now()),
      last_viewed_at = now(),
      updated_at = now()
  where id = v_share.id;

  return jsonb_build_object(
    'snapshot', v_share.snapshot,
    'response', v_share.response,
    'views', v_share.views + 1
  );
end $$;
revoke all on function public.bg_document_share_open(text) from public, authenticated;
grant execute on function public.bg_document_share_open(text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Réponse publique (devis) : accepté / refusé, une seule fois
-- ---------------------------------------------------------------------------
create or replace function public.bg_document_share_respond(p_token text, p_response text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text;
  v_share saas_business.bg_document_shares%rowtype;
begin
  if p_response is null or p_response not in ('accepte', 'refuse') then
    raise exception 'invalid_response';
  end if;
  if p_token is null or char_length(p_token) < 16 or char_length(p_token) > 200 then
    raise exception 'share_not_found';
  end if;
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');

  select * into v_share
  from saas_business.bg_document_shares
  where token_hash = v_hash
  for update;

  if not found then raise exception 'share_not_found'; end if;
  if v_share.expires_at is not null and v_share.expires_at < now() then
    raise exception 'share_expired';
  end if;
  if v_share.kind <> 'devis' then raise exception 'response_not_allowed'; end if;
  if v_share.response is not null and v_share.response <> p_response then
    raise exception 'already_responded';
  end if;

  update saas_business.bg_document_shares
  set response = p_response,
      responded_at = coalesce(responded_at, now()),
      updated_at = now()
  where id = v_share.id;

  return jsonb_build_object('ok', true, 'response', p_response);
end $$;
revoke all on function public.bg_document_share_respond(text, text) from public, authenticated;
grant execute on function public.bg_document_share_respond(text, text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Révocation (vendeur authentifié) : le lien cesse immédiatement de fonctionner
-- ---------------------------------------------------------------------------
create or replace function public.bg_document_share_revoke(p_workspace_id uuid, p_share_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_deleted integer;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_workspace_id is null or p_share_id is null then raise exception 'invalid_workspace'; end if;
  perform saas_business.bg_lock_workspace_access(v_uid, p_workspace_id, true);

  delete from saas_business.bg_document_shares
  where id = p_share_id and workspace_id = p_workspace_id;
  get diagnostics v_deleted = row_count;
  if v_deleted = 0 then raise exception 'share_not_found'; end if;

  return jsonb_build_object('revoked', true, 'share_id', p_share_id);
end $$;
revoke all on function public.bg_document_share_revoke(uuid, uuid) from public, anon;
grant execute on function public.bg_document_share_revoke(uuid, uuid) to authenticated, service_role;

commit;
