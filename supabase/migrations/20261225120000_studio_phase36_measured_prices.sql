-- SORAHNEX Studio — Phase 3.6 : alignement des prix mesurés (devis 2026-12-07)
-- et prix « Dès » du catalogue commercial sur le coût minimum mesuré.
--
-- Sources exclusivement locales (aucun prix inventé) :
--   * preuves/devis-complets-863-modeles.csv (lignes 16-18, 337-340, 1221, 1298)
--   * preuves/muapi-modeles-prix-usd.csv et preuves/grille-credits-modeles-marge50.csv
--   * livrables/pilote-3.5/lot-pilote.json (devis attendus)
--
-- Les cinq divergences de la Phase 3.5 viennent de l'écart entre le prix public
-- du 2026-12-03 (base) et le devis mesuré du 2026-12-07. Les plafonds couvrent
-- le coût maximal mesuré de chaque configuration ; les crédits indicatifs
-- restent calculés par la formule serveur (marge 50 %, 620 FCFA/USD,
-- 100 FCFA/crédit, frais fixes 0).
--
-- Ce fichier ne modifie ni `verified_at`, ni `verified_hash`, ni `enabled` :
-- aucun modèle ne devient opérationnel ou publiable sans validation payante
-- réelle. Migration additive, idempotente et non appliquée automatiquement.

begin;

-- 1. Coûts mesurés des cinq modèles à divergence ------------------------------
update saas_ugc.studio_runtime_configs c
set max_cost_usd = v.max_cost_usd,
    credits = ceil(v.min_cost_usd * 620 / 0.5 / 100)::integer,
    credit_pricing = jsonb_build_object(
      'min_cost_usd', v.min_cost_usd,
      'max_cost_usd', v.max_cost_usd,
      'measured_at', now(),
      'source', 'devis_complets_2026-12-07'
    )
from (values
  -- 360p/5s = 0,30 ; 1080p/10s = 1,32
  ('pixverse-v5.5-i2v', 0.30, 1.32),
  -- 480p = 0,098 ; 1080p = 0,195
  ('ltx-2-19b-lipsync', 0.098, 0.195),
  -- devis unique 0,90
  ('runway-aleph-v2v', 0.90, 0.90),
  -- 5s/720p = 1,25 ; 5s/1080p = 8,40
  ('flux-3-video-extend', 1.25, 8.40),
  -- forfait mesuré 2,50
  ('flux-1-dev-style-lora-trainer', 2.50, 2.50)
) as v(provider_model_id, min_cost_usd, max_cost_usd)
join saas_ugc.studio_ai_models m on m.provider_model_id = v.provider_model_id
where c.model_id = m.id;

-- 2. Catalogue commercial : « Dès » = coût MINIMUM mesuré, pas le plafond ------
-- Avant cette correction, un Extend à 1,25–8,40 USD affichait le prix calculé
-- sur 8,40 USD (« Dès 105 crédits ») au lieu de 16 crédits. Le devis serveur
-- reste l'autorité pour le montant exact.
create or replace function public.studio_shop_models(
  p_category text default '', p_tier text default '', p_query text default '',
  p_limit integer default 24, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_credit_value numeric := 100;
begin
  if auth.role() is distinct from 'service_role' and auth.uid() is null then raise exception 'forbidden'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 60 or p_offset is null or p_offset < 0 or p_offset > 5000 then raise exception 'invalid_pagination'; end if;
  if p_tier is null or p_tier not in ('', 'economy', 'standard', 'premium') then raise exception 'invalid_tier'; end if;
  if p_query is null or length(p_query) > 200 then raise exception 'invalid_query'; end if;
  select credit_value_xof into v_credit_value from saas_ugc.studio_pricing_settings where id;
  return jsonb_build_object(
    'total', (select count(*) from saas_ugc.studio_commercial_catalog_v v
      where v.visibility in ('listed', 'published')
        and (p_category = '' or v.category_key = p_category)
        and (p_tier = '' or v.tier = p_tier)
        and (p_query = '' or strpos(lower(v.display_name || ' ' || v.provider_model_id), lower(p_query)) > 0)),
    'items', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.ready desc, x.sort_order, x.display_name) from (
        select v.provider_model_id, v.display_name, v.category_key, v.tier,
          coalesce(v.description, v.provider_description) as description,
          v.provider_category, v.output_kind, v.billing,
          v.operational as ready,
          case when v.visibility = 'published' and v.operational then 'operational'
               when v.visibility = 'published' then 'configuration_pending'
               else 'soon' end as availability,
          (v.billing = 'free') as free,
          v.availability_state,
          (case when v.billing = 'free' then 0
                when v.priced then ugc_private.studio_credits_for_margin(
                  case
                    when (c.credit_pricing->>'min_cost_usd') ~ '^[0-9]+(\.[0-9]+)?$'
                         and (c.credit_pricing->>'min_cost_usd')::numeric > 0
                    then (c.credit_pricing->>'min_cost_usd')::numeric
                    else c.max_cost_usd
                  end
                ) else null end) as credits_from,
          (case when v.billing = 'free' then 0
                when v.priced then ugc_private.studio_credits_for_margin(
                  case
                    when (c.credit_pricing->>'min_cost_usd') ~ '^[0-9]+(\.[0-9]+)?$'
                         and (c.credit_pricing->>'min_cost_usd')::numeric > 0
                    then (c.credit_pricing->>'min_cost_usd')::numeric
                    else c.max_cost_usd
                  end
                ) * v_credit_value else null end) as price_from_xof,
          ugc_private.studio_schema_capabilities(m.input_schema) as capabilities,
          exists (select 1 from saas_ugc.studio_extension_capabilities ec
                  join saas_ugc.studio_runtime_configs rc on rc.model_id = ec.model_id
                  where ec.model_id = v.id and coalesce(rc.enabled, false)) as extendable,
          v.sort_order
        from saas_ugc.studio_commercial_catalog_v v
        join saas_ugc.studio_ai_models m on m.id = v.id
        join saas_ugc.studio_runtime_configs c on c.model_id = v.id
        where v.visibility in ('listed', 'published')
          and (p_category = '' or v.category_key = p_category)
          and (p_tier = '' or v.tier = p_tier)
          and (p_query = '' or strpos(lower(v.display_name || ' ' || v.provider_model_id), lower(p_query)) > 0)
        order by v.operational desc, v.sort_order, v.display_name
        limit p_limit offset p_offset
      ) x
    ), '[]'::jsonb)
  );
end $$;
revoke all on function public.studio_shop_models(text, text, text, integer, integer) from public, anon;
grant execute on function public.studio_shop_models(text, text, text, integer, integer) to authenticated, service_role;

commit;
