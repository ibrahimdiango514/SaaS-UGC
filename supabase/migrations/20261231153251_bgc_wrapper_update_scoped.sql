-- =====================================================================
-- 31/12/2026 — Wrapper public.bg_update_scoped_module_record
-- (correctif phase 7 : miroir module des publications périmé)
--
-- Contexte : l'Edge sorahnex-connect crée les miroirs de publications
-- via saas_business.bg_create_scoped_module_record (workspace_id non
-- nul), mais les mettait à jour via bg_update_module_record, qui ne
-- retrouve que les enregistrements SANS workspace
-- (workspace_id IS NULL) : retour false systématique, miroir jamais
-- actualisé après la première écriture (statuts périmés dans les
-- vues module_records ; la table bgc_social_posts, elle, est juste).
--
-- Correctif : wrapper public.bg_update_scoped_module_record aux
-- mêmes arguments que la fonction saas_business (dont la garde
-- d'appartenance workspace interne bg_lock_workspace_access),
-- SECURITY DEFINER, EXECUTE au seul service_role. L'Edge bascule
-- son appel de mise à jour sur ce wrapper (même PR).
-- =====================================================================

create or replace function public.bg_update_scoped_module_record(
  p_user_id uuid, p_workspace_id uuid, p_record_id uuid,
  p_category text, p_data jsonb)
returns boolean
language plpgsql security definer
set search_path to 'pg_catalog', 'saas_business'
as $fn$
begin
  return saas_business.bg_update_scoped_module_record(
    p_user_id, p_workspace_id, p_record_id, p_category, p_data);
end
$fn$;

revoke all on function public.bg_update_scoped_module_record(uuid, uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.bg_update_scoped_module_record(uuid, uuid, uuid, text, jsonb) to service_role;

notify pgrst, 'reload schema';
