-- SORAHNEX Studio — instantané des paramètres de tarification pour l'Edge.
--
-- Constat de la Phase 3.4 : `studio-runtime` lisait `public.studio_pricing_snapshot()`
-- pour calculer l'affichage de la marge (`pricingFor`), mais cette RPC n'existait
-- dans aucune migration. L'appel échouait et l'Edge retombait silencieusement sur
-- `DEFAULT_SETTINGS` : si l'administration changeait la marge, le taux de change
-- ou la valeur du crédit, l'affichage de l'Edge aurait divergé de la base.
--
-- Cette migration :
--   * LIT uniquement `saas_ugc.studio_pricing_settings` (aucune écriture) ;
--   * expose les mêmes clés que `PricingSettings` côté Edge ;
--   * n'est appelable que par `service_role` (jamais un client `anon`/authenticated),
--     car elle porte la marge et les frais internes ;
--   * est additive et rejouable (`create or replace`, `grant`, `revoke`).
--
-- Aucune donnée commerciale n'est modifiée. Aucune migration n'est appliquée par
-- ce dépôt : ce fichier doit être revu puis appliqué explicitement.

begin;

create or replace function public.studio_pricing_snapshot()
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  select coalesce(
    (
      select jsonb_build_object(
        'margin_target', s.margin_target,
        'usd_to_xof', s.usd_to_xof,
        'credit_value_xof', s.credit_value_xof,
        'processing_cost_usd', s.processing_cost_usd
      )
      from saas_ugc.studio_pricing_settings s
      where s.id
    ),
    '{}'::jsonb
  )
$$;

revoke all on function public.studio_pricing_snapshot() from public, anon, authenticated;
grant execute on function public.studio_pricing_snapshot() to service_role;

notify pgrst, 'reload schema';

commit;
