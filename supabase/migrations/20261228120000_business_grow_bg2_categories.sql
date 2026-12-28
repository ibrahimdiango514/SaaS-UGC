-- Business Grow 2 : autoriser les catégories bg2_* dans module_records.
--
-- Constat de validation du 28 décembre 2026 (inspection en lecture seule du
-- projet réel) : la fonction déployée `saas_business.bg_module_validate`
-- n'acceptait que `^bg_module_[a-z0-9_]{2,60}$`. Les 9 catégories des
-- fonctionnalités reconstruites (`bg2_incoming_requests`, `bg2_proofs`,
-- `bg2_cash_closings`, `bg2_tour_visits`, `bg2_appointments`,
-- `bg2_production_days`, `bg2_vehicle_logs`, `bg2_referrals`,
-- `bg2_payment_schedules`) étaient donc rejetées en lecture comme en
-- écriture par les fonctions scopées (`bg_list_scoped_module_records`,
-- `bg_create_scoped_module_record`, ...), qui appellent toutes
-- `bg_module_validate`.
--
-- Cette migration élargit la validation aux deux préfixes, sans autre
-- changement : mêmes contrôles de taille et de type JSON, mêmes codes
-- d'erreur. `bg_journal_append` est recréée à l'identique, seul le motif de
-- la colonne `categorie` du journal est élargi de la même façon (avant :
-- toute catégorie bg2_* était silencieusement transformée en NULL).
--
-- Application : par le processus habituel de déploiement des migrations,
-- uniquement sur autorisation explicite. Idempotente (CREATE OR REPLACE).
--
-- APPLIQUÉE le 28/12/2026 sur autorisation explicite. Lors de l'application
-- réelle, le test d'écriture a révélé un TROISIÈME rejeteur, invisible dans
-- les seules définitions de fonctions : la contrainte de table
-- `module_records_category_check` portait le même motif restrictif
-- (erreur 23514 à l'insertion). La section 3 ci-dessous l'élargit de la
-- même façon ; appliquée dans la foulée, vérifiée par un aller-retour
-- réel (création → lecture → suppression d'une fiche bg2_proofs de test,
-- table revenue à 0 ligne).

create or replace function saas_business.bg_module_validate(p_category text, p_data jsonb)
 returns void
 language plpgsql
 stable
 set search_path to 'pg_catalog'
as $function$
begin
  if p_category is null or p_category !~ '^(bg_module_[a-z0-9_]{2,60}|bg2_[a-z0-9_]{2,60})$' then
    raise exception 'invalid module category' using errcode = '22023';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'module data must be a json object' using errcode = '22023';
  end if;
  if pg_column_size(p_data) > 20000 then raise exception 'module data too large' using errcode = '22001'; end if;
end $function$;

create or replace function saas_business.bg_journal_append(p_user_id uuid, p_workspace_id uuid, p_entry jsonb)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'pg_catalog', 'saas_business'
as $function$
declare
  v_entry jsonb;
  v_status text;
  v_count integer;
  v_record_id uuid;
begin
  perform saas_business.bg_lock_workspace_access(p_user_id, p_workspace_id, true);

  if p_entry is null or jsonb_typeof(p_entry) <> 'object' then
    raise exception 'journal entry must be an object' using errcode = '22023';
  end if;

  v_status := coalesce(p_entry ->> 'statut', 'proposee');
  if v_status not in ('proposee','validee','refusee','executee','echouee','annulee') then
    raise exception 'invalid journal status' using errcode = '22023';
  end if;

  select count(*) into v_count
  from saas_business.module_records r
  where r.user_id = p_user_id
    and r.workspace_id is not distinct from p_workspace_id
    and r.category = 'bg_module_agent_journal';
  if v_count >= saas_business.bg_agent_journal_limit() then
    raise exception 'journal limit reached' using errcode = '54000';
  end if;

  v_entry := jsonb_build_object(
    'horodatage', coalesce(p_entry ->> 'horodatage', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
    'outil', nullif(p_entry ->> 'outil', ''),
    'resume', left(coalesce(p_entry ->> 'resume', ''), 400),
    'statut', v_status,
    'decidePar', case when p_entry ->> 'decidePar' = 'regle' then 'regle' else 'utilisateur' end,
    'regleId', nullif(left(coalesce(p_entry ->> 'regleId', ''), 80), ''),
    'avant', case when jsonb_typeof(p_entry -> 'avant') = 'object' then p_entry -> 'avant' else null end,
    'apres', case when jsonb_typeof(p_entry -> 'apres') = 'object' then p_entry -> 'apres' else null end,
    'resultat', left(coalesce(p_entry ->> 'resultat', ''), 600),
    'enregistrementId', nullif(left(coalesce(p_entry ->> 'enregistrementId', ''), 64), ''),
    'categorie', case when coalesce(p_entry ->> 'categorie', '') ~ '^(bg_module_[a-z0-9_]{2,60}|bg2_[a-z0-9_]{2,60})$'
                      then p_entry ->> 'categorie' else null end,
    'annulable', coalesce(p_entry ->> 'annulable', 'false') = 'true'
  );

  perform saas_business.bg_module_validate('bg_module_agent_journal', v_entry);

  insert into saas_business.module_records (user_id, workspace_id, category, data, dedupe_key)
  values (p_user_id, p_workspace_id, 'bg_module_agent_journal', v_entry, null)
  returning id into v_record_id;

  return v_record_id;
end $function$;

-- 3) Contrainte de table : même motif élargi (découverte du 28/12/2026,
--    voir l'en-tête). Une seule instruction DROP+ADD.
alter table saas_business.module_records
  drop constraint module_records_category_check,
  add constraint module_records_category_check
  check (category ~ '^(bg_module_[a-z0-9_]{2,60}|bg2_[a-z0-9_]{2,60})$');
