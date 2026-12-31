-- Émetteur de webhooks sortants (SORAHNEX → Make/n8n/Zapier…) ------------------
-- File de livraison persistée : chaque commande synchronisée (et, à terme,
-- chaque événement métier) pour un espace ayant une connexion « webhooks »
-- produit une livraison. Le dispatcher Edge (action webhooks.dispatch,
-- déclenchée par pg_cron) les envoie avec signature HMAC optionnelle et
-- relances bornées. Déduplication par index unique (workspace, événement,
-- enregistrement) : un rejeu du déclencheur ne crée jamais de doublon.

create table if not exists saas_business.bgc_webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  user_id uuid not null,
  connection_id uuid not null references saas_business.bgc_connections(id) on delete cascade,
  event_kind text not null default 'commande',
  record_id uuid not null,
  url text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'dead')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists bgc_webhook_deliveries_dedupe_idx
  on saas_business.bgc_webhook_deliveries (workspace_id, event_kind, record_id);
create index if not exists bgc_webhook_deliveries_due_idx
  on saas_business.bgc_webhook_deliveries (next_attempt_at) where status = 'pending';

alter table saas_business.bgc_webhook_deliveries enable row level security;
drop policy if exists bg_owner_bgc_webhook_deliveries on saas_business.bgc_webhook_deliveries;
create policy bg_owner_bgc_webhook_deliveries on saas_business.bgc_webhook_deliveries
  for all to bg_owner using (true) with check (true);

-- Horodatage de mise à jour (le dispatcher ne le porte pas dans ses PATCH).
create or replace function saas_business.bgc_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists bgc_webhook_deliveries_touch on saas_business.bgc_webhook_deliveries;
create trigger bgc_webhook_deliveries_touch
  before update on saas_business.bgc_webhook_deliveries
  for each row execute function saas_business.bgc_touch_updated_at();

-- Enqueue à l'insertion d'une commande synchronisée, pour chaque connexion
-- « webhooks » active de l'espace dont les événements incluent « commande »
-- (liste vide = tous les événements pris en charge).
create or replace function saas_business.bgc_enqueue_webhook_deliveries()
returns trigger
language plpgsql
security definer
set search_path = saas_business, pg_temp
as $$
declare
  conn record;
  evt_list text[];
begin
  if new.workspace_id is null then
    return new;
  end if;
  for conn in
    select * from saas_business.bgc_connections
    where workspace_id = new.workspace_id
      and provider = 'webhooks'
      and status in ('connected', 'configured')
  loop
    select coalesce(array_agg(btrim(x)) filter (where btrim(x) <> ''), '{}')
      into evt_list
      from unnest(string_to_array(coalesce(conn.metadata->>'evenements', ''), ',')) as x;
    if coalesce(array_length(evt_list, 1), 0) = 0 or 'commande' = any (evt_list) then
      insert into saas_business.bgc_webhook_deliveries
        (workspace_id, user_id, connection_id, event_kind, record_id, url, payload)
      values (
        new.workspace_id, conn.user_id, conn.id, 'commande', new.id,
        coalesce(conn.metadata->>'url', ''),
        jsonb_build_object(
          'event', 'bg.commande',
          'occurred_at', now(),
          'workspace_id', new.workspace_id,
          'record_id', new.id,
          'dedupe_key', new.dedupe_key,
          'order', new.data
        )
      )
      on conflict (workspace_id, event_kind, record_id) do nothing;
    end if;
  end loop;
  return new;
end;
$$;

drop trigger if exists bgc_enqueue_webhooks on saas_business.module_records;
create trigger bgc_enqueue_webhooks
  after insert on saas_business.module_records
  for each row
  when (new.category = 'bg_module_sales_orders')
  execute function saas_business.bgc_enqueue_webhook_deliveries();
