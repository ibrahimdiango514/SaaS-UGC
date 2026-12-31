-- Lecture publique de la seule clé `brand_identity` -------------------------
-- L'administrateur configure les couleurs principales/secondaires de la
-- marque dans le centre de contrôle (écriture via la RPC admin existante,
-- auditée). La vitrine et les interfaces ont besoin de lire cette
-- configuration pour l'appliquer via les variables CSS du design system.
-- Cette fonction publique ne retourne QUE la clé `brand_identity` :
-- aucun autre paramètre (tarifs, budgets, configurations fournisseurs)
-- n'est exposé. Valeurs par défaut gérées côté client si la clé est absente.
create or replace function public.sorahnex_public_brand_identity()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select setting_value
       from saas_ugc.ugc_app_settings
      where setting_key = 'brand_identity'),
    '{}'::jsonb
  );
$$;

grant execute on function public.sorahnex_public_brand_identity() to anon, authenticated;
