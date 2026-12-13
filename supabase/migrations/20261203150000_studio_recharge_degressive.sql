-- -----------------------------------------------------------------------------
-- Studio SORAHNEX — recharge libre à remise dégressive par tranches.
--
-- Périmètre STRICT : `saas_ugc.*` uniquement. Aucune table de `saas_business.*`
-- (SORAHNEX Grow) n'est lue ni modifiée. Aucune migration existante n'est
-- réécrite : ce fichier est additif et rejouable.
--
-- Ce que fait cette migration :
--   1. publie le barème du levier dans `ugc_app_settings` (clé dédiée, donc un
--      enregistrement de la grille des packs ne peut pas l'effacer) ;
--   2. ajoute le calcul PAR TRANCHE côté base (prix et crédits), source unique ;
--   3. expose un devis lisible par le client connecté (`studio_recharge_quote`) ;
--   4. branche la recharge libre du parcours SaaSPay sur ce barème.
--
-- Rien n'est encaissé, aucun crédit n'est accordé ici : le paiement reste
-- confirmé par le webhook SORAHNEX, qui crédite une seule fois.
-- -----------------------------------------------------------------------------

-- 1. Barème du levier ---------------------------------------------------------
do $$
declare
  v_ladder jsonb := jsonb_build_object(
    'min_xof', 5000,
    'max_xof', 1000000,
    'step_xof', 1000,
    -- Arrondi du prix total au multiple de 100 FCFA le plus proche.
    'rounding_xof', 100,
    'tiers', jsonb_build_array(
      jsonb_build_object('min_credits', 1, 'max_credits', 499, 'xof_per_credit', 100),
      jsonb_build_object('min_credits', 500, 'max_credits', 4999, 'xof_per_credit', 95),
      jsonb_build_object('min_credits', 5000, 'max_credits', null, 'xof_per_credit', 90)
    )
  );
  v_old jsonb;
begin
  select setting_value into v_old
    from saas_ugc.ugc_app_settings
   where setting_key = 'studio_recharge_ladder'
   for update;

  if v_old is not distinct from v_ladder then return; end if;

  insert into saas_ugc.ugc_app_settings(setting_key, setting_value, description)
  values ('studio_recharge_ladder', v_ladder,
          'Levier de recharge Studio : remise dégressive par tranche (FCFA)')
  on conflict (setting_key) do update
    set setting_value = excluded.setting_value, updated_at = now();
end $$;

-- 2. Lecture du barème --------------------------------------------------------
create or replace function ugc_private.studio_recharge_ladder()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select s.setting_value
    from saas_ugc.ugc_app_settings s
   where s.setting_key = 'studio_recharge_ladder';
$$;

revoke all on function ugc_private.studio_recharge_ladder() from public, anon, authenticated;

-- 3. Prix total d'un nombre de crédits, calculé PAR TRANCHE -------------------
--    Exemple : 5 000 crédits = 499 × 100 + 4 500 × 95 + 1 × 90 = 477 490,
--    arrondi à 477 500 FCFA. Aucun palier ne s'applique au total entier.
create or replace function ugc_private.studio_recharge_price(p_credits bigint, p_ladder jsonb)
returns bigint
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_tier jsonb;
  v_remaining bigint := p_credits;
  v_total bigint := 0;
  v_capacity bigint;
  v_used bigint;
  v_rounding bigint;
begin
  if p_credits is null or p_credits < 1 then
    raise exception 'credits_out_of_range';
  end if;
  if p_ladder is null or jsonb_typeof(p_ladder->'tiers') <> 'array'
     or jsonb_array_length(p_ladder->'tiers') = 0 then
    raise exception 'recharge_ladder_not_configured';
  end if;
  v_rounding := greatest(coalesce((p_ladder->>'rounding_xof')::bigint, 1), 1);

  for v_tier in select value from jsonb_array_elements(p_ladder->'tiers') loop
    exit when v_remaining <= 0;
    if (v_tier->>'max_credits') is null then
      v_capacity := v_remaining;
    else
      v_capacity := (v_tier->>'max_credits')::bigint - (v_tier->>'min_credits')::bigint + 1;
    end if;
    if v_capacity <= 0 then
      raise exception 'recharge_ladder_not_configured';
    end if;
    v_used := least(v_remaining, v_capacity);
    v_total := v_total + v_used * (v_tier->>'xof_per_credit')::bigint;
    v_remaining := v_remaining - v_used;
  end loop;

  if v_remaining > 0 then raise exception 'credits_out_of_range'; end if;
  return (round(v_total::numeric / v_rounding) * v_rounding)::bigint;
end $$;

revoke all on function ugc_private.studio_recharge_price(bigint, jsonb) from public, anon, authenticated;

-- 4. Crédits d'un montant : plus grand nombre de crédits couvert par le montant -
create or replace function ugc_private.studio_recharge_credits(p_amount bigint, p_ladder jsonb)
returns bigint
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_low bigint := 1;
  v_high bigint;
  v_middle bigint;
begin
  if p_amount is null or p_amount < 1 then
    raise exception 'amount_out_of_range';
  end if;
  v_high := p_amount;
  while v_low < v_high loop
    v_middle := (v_low + v_high + 1) / 2;
    if ugc_private.studio_recharge_price(v_middle, p_ladder) <= p_amount then
      v_low := v_middle;
    else
      v_high := v_middle - 1;
    end if;
  end loop;
  return v_low;
end $$;

revoke all on function ugc_private.studio_recharge_credits(bigint, jsonb) from public, anon, authenticated;

-- 5. Devis du levier, pour l'écran -------------------------------------------------
--    Le navigateur n'envoie qu'un montant ; les crédits et le prix viennent d'ici.
create or replace function public.studio_recharge_quote(p_amount_xof bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ladder jsonb := ugc_private.studio_recharge_ladder();
  v_min bigint;
  v_max bigint;
  v_step bigint;
  v_credits bigint;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if v_ladder is null then raise exception 'recharge_ladder_not_configured'; end if;

  v_min := (v_ladder->>'min_xof')::bigint;
  v_max := (v_ladder->>'max_xof')::bigint;
  v_step := greatest((v_ladder->>'step_xof')::bigint, 1);
  if v_min is null or v_max is null or v_min <= 0 or v_max <= v_min then
    raise exception 'recharge_ladder_not_configured';
  end if;
  if p_amount_xof is null or p_amount_xof < v_min or p_amount_xof > v_max
     or p_amount_xof % v_step <> 0 then
    raise exception 'custom_amount_out_of_bounds';
  end if;

  v_credits := ugc_private.studio_recharge_credits(p_amount_xof, v_ladder);
  if v_credits is null or v_credits < 1 then
    raise exception 'custom_amount_out_of_bounds';
  end if;

  return jsonb_build_object(
    'amount_xof', p_amount_xof,
    'credits', v_credits,
    'price_xof', ugc_private.studio_recharge_price(v_credits, v_ladder),
    'currency', 'XOF',
    'min_xof', v_min,
    'max_xof', v_max,
    'step_xof', v_step,
    'tiers', v_ladder->'tiers'
  );
end $$;

revoke all on function public.studio_recharge_quote(bigint) from public, anon;
grant execute on function public.studio_recharge_quote(bigint) to authenticated, service_role;

-- 6. La grille publique expose le barème (bornes et tranches, pas de marge) ----
create or replace function public.studio_credit_grid()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg jsonb;
begin
  select s.setting_value into v_cfg
    from saas_ugc.ugc_app_settings s
   where s.setting_key = 'studio_pricing_config';
  if v_cfg is null then
    raise exception 'studio_pricing_not_configured';
  end if;

  return jsonb_build_object(
    'credit_value_xof', (v_cfg->>'credit_value_xof')::numeric,
    'packs', coalesce(v_cfg->'packs', '[]'::jsonb),
    'custom_recharge', v_cfg->'custom_recharge',
    'degressive_recharge', ugc_private.studio_recharge_ladder(),
    'examples', coalesce(v_cfg->'examples', '[]'::jsonb),
    'target_margin_percent', (v_cfg->>'target_margin_percent')::numeric,
    'updated_at', (select s.updated_at from saas_ugc.ugc_app_settings s
                    where s.setting_key = 'studio_pricing_config')
  );
end $$;

revoke all on function public.studio_credit_grid() from public, anon;
grant execute on function public.studio_credit_grid() to authenticated, service_role;

-- 7. Recharge libre du parcours SaaSPay : crédits calculés par le barème --------
--    Même fonction que la migration des paiements, seul le calcul des crédits
--    de la recharge libre change : bornes et tranches viennent du barème.
create or replace function ugc_private.vyora_studio_price(p_kind text, p_pack_key text, p_amount_xof bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cfg jsonb;
  v_cfg_at timestamptz;
  v_ladder jsonb;
  v_pack jsonb;
  v_price bigint;
  v_credits bigint;
  v_label text;
  v_key text;
  v_step bigint;
begin
  select s.setting_value, s.updated_at into v_cfg, v_cfg_at
    from saas_ugc.ugc_app_settings s where s.setting_key = 'studio_pricing_config';
  if v_cfg is null then raise exception 'studio_pricing_not_configured'; end if;

  if p_kind = 'pack' then
    select p.value into v_pack
      from jsonb_array_elements(coalesce(v_cfg->'packs', '[]'::jsonb)) p
     where p.value->>'pack_key' = p_pack_key
     limit 1;
    if v_pack is null then raise exception 'unknown_pack'; end if;
    v_price := (v_pack->>'price_xof')::bigint;
    v_credits := (v_pack->>'credits')::bigint;
    v_label := 'Pack ' || coalesce(v_pack->>'label', p_pack_key);
    v_key := v_pack->>'pack_key';
  elsif p_kind = 'custom' then
    v_ladder := ugc_private.studio_recharge_ladder();
    if v_ladder is null then raise exception 'recharge_ladder_not_configured'; end if;
    v_step := greatest((v_ladder->>'step_xof')::bigint, 1);
    if p_amount_xof is null
       or p_amount_xof < (v_ladder->>'min_xof')::bigint
       or p_amount_xof > (v_ladder->>'max_xof')::bigint
       or p_amount_xof % v_step <> 0 then
      raise exception 'custom_amount_out_of_bounds';
    end if;
    v_credits := ugc_private.studio_recharge_credits(p_amount_xof, v_ladder);
    v_price := p_amount_xof;
    v_label := 'Recharge personnalisée';
    v_key := null;
    -- Pack de référence le plus proche, à titre indicatif dans l'instantané.
    select p.value into v_pack
      from jsonb_array_elements(coalesce(v_cfg->'packs', '[]'::jsonb)) p
     where (p.value->>'price_xof')::bigint <= p_amount_xof
       and (p.value->>'price_xof')::bigint > 0
       and (p.value->>'credits')::bigint > 0
     order by (p.value->>'price_xof')::bigint desc
     limit 1;
  else
    raise exception 'invalid_order_kind';
  end if;

  if v_price is null or v_price <= 0 or v_credits is null or v_credits <= 0 then
    raise exception 'invalid_pack_values';
  end if;

  return jsonb_build_object(
    'kind', p_kind, 'pack_key', v_key, 'label', v_label,
    'price_xof', v_price, 'credits', v_credits, 'currency', 'XOF',
    'tier_pack_key', v_pack->>'pack_key', 'config_updated_at', v_cfg_at
  );
end $$;

revoke all on function ugc_private.vyora_studio_price(text, text, bigint) from public, anon, authenticated;
