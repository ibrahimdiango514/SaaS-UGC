-- Administration des packs de crédits Studio --------------------------------
-- Met à jour uniquement le tableau `packs` de la configuration tarifaire
-- (`studio_pricing_config`), sans toucher aux autres champs (marge, taux,
-- valeur du crédit) gérés par l'écran Tarification & marges.
-- Les crédits de chaque pack sont recalculés serveur : price_xof doit être
-- un multiple exact de credit_value_xof (politique « aucun rabais » :
-- crédits = prix / valeur du crédit). La clé d'un pack existant est
-- immuable (les achats en cours la référencent) ; l'écran peut seulement
-- changer libellé, prix et recommandation, ou ajouter de nouveaux packs.

create or replace function public.reelora_admin_set_credit_packs(p_packs jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg jsonb;
  v_credit_value numeric;
  v_old_packs jsonb;
  v_pack jsonb;
  v_new_packs jsonb := '[]'::jsonb;
  v_recommended_count integer := 0;
begin
  perform ugc_private.reelora_assert_admin();
  select setting_value into v_cfg
    from saas_ugc.ugc_app_settings
   where setting_key = 'studio_pricing_config';
  if v_cfg is null then
    raise exception 'studio_pricing_not_configured';
  end if;
  if p_packs is null or jsonb_typeof(p_packs) <> 'array'
     or jsonb_array_length(p_packs) not between 1 and 8 then
    raise exception 'invalid_packs';
  end if;
  v_credit_value := coalesce((v_cfg ->> 'credit_value_xof')::numeric, 100);
  if v_credit_value <= 0 then
    raise exception 'invalid_credit_value';
  end if;
  v_old_packs := coalesce(v_cfg -> 'packs', '[]'::jsonb);

  for v_pack in select value from jsonb_array_elements(p_packs) loop
    if jsonb_typeof(v_pack) <> 'object' then
      raise exception 'invalid_pack';
    end if;
    if coalesce(v_pack ->> 'pack_key', '') !~ '^[a-z][a-z0-9_]{1,39}$' then
      raise exception 'invalid_pack_key';
    end if;
    if char_length(btrim(coalesce(v_pack ->> 'label', ''))) not between 1 and 40 then
      raise exception 'invalid_pack_label';
    end if;
    if (v_pack ->> 'price_xof') is null
       or (v_pack ->> 'price_xof') !~ '^-?[0-9]+(\.[0-9]+)?$'
       or (v_pack ->> 'price_xof')::numeric not between 1 and 10000000
       or (v_pack ->> 'price_xof')::numeric <> floor((v_pack ->> 'price_xof')::numeric) then
      raise exception 'invalid_pack_price';
    end if;
    if ((v_pack ->> 'price_xof')::numeric % v_credit_value) <> 0 then
      raise exception 'pack_price_not_multiple_of_credit_value';
    end if;
    if coalesce((v_pack ->> 'recommended')::boolean, false) then
      v_recommended_count := v_recommended_count + 1;
    end if;
    v_new_packs := v_new_packs || jsonb_build_array(jsonb_build_object(
      'pack_key', v_pack ->> 'pack_key',
      'label', btrim(v_pack ->> 'label'),
      'price_xof', (v_pack ->> 'price_xof')::integer,
      'credits', ((v_pack ->> 'price_xof')::numeric / v_credit_value)::integer,
      'recommended', coalesce((v_pack ->> 'recommended')::boolean, false)
    ));
  end loop;

  if v_recommended_count > 1 then
    raise exception 'multiple_recommended_packs';
  end if;
  if (select count(distinct p ->> 'pack_key') from jsonb_array_elements(v_new_packs) p)
     <> jsonb_array_length(v_new_packs) then
    raise exception 'duplicate_pack_key';
  end if;
  -- Clés existantes immuables : un pack déjà configuré doit rester présent
  -- avec la même clé (les achats et l'historique la référencent).
  if exists (
    select 1 from jsonb_array_elements(v_old_packs) old_pack
    where not exists (
      select 1 from jsonb_array_elements(v_new_packs) new_pack
      where new_pack ->> 'pack_key' = old_pack ->> 'pack_key'
    )
  ) then
    raise exception 'existing_pack_removal_forbidden';
  end if;

  v_cfg := jsonb_set(v_cfg, '{packs}', v_new_packs);
  update saas_ugc.ugc_app_settings
     set setting_value = v_cfg, updated_at = now()
   where setting_key = 'studio_pricing_config';

  insert into saas_ugc.ugc_audit_logs (actor_user_id, action, target_type, target_id, details)
  values ((select auth.uid()), 'set_credit_packs', 'studio_pricing_config', 'packs',
          jsonb_build_object('before', v_old_packs, 'after', v_new_packs));
  return true;
end;
$$;

revoke all on function public.reelora_admin_set_credit_packs(jsonb) from public;
grant execute on function public.reelora_admin_set_credit_packs(jsonb) to authenticated;
