-- SORAHNEX Studio — politique définitive de permanence des crédits.
--
-- Règle : les crédits Studio achetés sont permanents. Aucune expiration,
-- aucun reset mensuel ou périodique, aucune suppression automatique, aucun
-- frais de conservation et aucun abonnement requis pour conserver le solde.
-- Un débit n'a lieu que sur une opération réellement facturable ; un échec
-- donnant droit à remboursement restaure les crédits réservés ; chaque
-- mouvement est inscrit dans le registre `saas_ugc.ugc_credit_ledger`.
--
-- Cette migration n'altère aucun solde. Elle publie la politique par une RPC
-- lisible par les clients authentifiés et par les services internes.

begin;

create or replace function public.studio_credit_policy()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'version', 'studio-credits-perpetual-v1',
    'credits_expire', false,
    'monthly_reset', false,
    'periodic_reset', false,
    'automatic_deletion', false,
    'storage_fee', false,
    'subscription_required', false,
    'debit_on', 'billable_operation_only',
    'refund_on_failure', true,
    'ledger_traceable', true
  );
$$;

revoke all on function public.studio_credit_policy() from public, anon;
grant execute on function public.studio_credit_policy() to authenticated, service_role;

comment on function public.studio_credit_policy() is
  'Politique de permanence des crédits SORAHNEX Studio : aucun expiration, reset, suppression ni frais.';

notify pgrst, 'reload schema';

commit;
