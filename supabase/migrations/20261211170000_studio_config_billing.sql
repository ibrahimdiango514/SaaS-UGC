-- -----------------------------------------------------------------------------
-- SORAHNEX Studio — colonne `billing` sur la configuration runtime
--
-- Constat réel : les fonctions de devis et de démarrage lisent `c.billing`,
-- mais la colonne n'existait pas en production. Tout devis échouait à
-- l'exécution avec « record c has no field billing ».
--
-- Cette migration ajoute la colonne avec la valeur par défaut `metered`.
-- Aucun prix, aucun crédit, aucune activation n'est modifié.
-- -----------------------------------------------------------------------------

begin;

alter table saas_ugc.studio_runtime_configs
  add column if not exists billing text not null default 'metered';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'studio_runtime_configs_billing_check') then
    alter table saas_ugc.studio_runtime_configs
      add constraint studio_runtime_configs_billing_check check (billing in ('free','metered'));
  end if;
end $$;

comment on column saas_ugc.studio_runtime_configs.billing is
  'metered = coût fournisseur mesuré ; free = modèle réellement gratuit déclaré à 0 USD.';

notify pgrst, 'reload schema';

commit;
