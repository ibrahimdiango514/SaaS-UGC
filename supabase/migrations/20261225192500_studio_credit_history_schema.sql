-- SORAHNEX Studio — correctif : l'historique des crédits lisait des colonnes
-- inexistantes (`delta`, `reason`, `reference`) dans `saas_ugc.ugc_credit_ledger`.
-- Il renvoie désormais les colonnes réelles, avec les alias attendus par l'écran.
-- Fonction en lecture seule, limitée au compte authentifié. Additif et rejouable.

begin;

create or replace function public.studio_credit_history(p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
begin
  if v_user is null then raise exception 'not_authenticated'; end if;
  return jsonb_build_object(
    'purchases', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.created_at desc)
        from (select id, pack_key, label, price_xof, credits_granted,
                     price_per_credit_xof, created_at
                from saas_ugc.ugc_credit_purchases
               where user_id = v_user
               order by created_at desc
               limit v_limit) p
    ), '[]'::jsonb),
    'ledger', coalesce((
      select jsonb_agg(to_jsonb(l) order by l.created_at desc)
        from (select id,
                     available_delta as delta,
                     coalesce(description, operation_type) as reason,
                     idempotency_key as reference,
                     created_at
                from saas_ugc.ugc_credit_ledger
               where user_id = v_user
               order by created_at desc
               limit v_limit) l
    ), '[]'::jsonb)
  );
end $$;

revoke all on function public.studio_credit_history(integer) from public, anon;
grant execute on function public.studio_credit_history(integer) to authenticated, service_role;

commit;
