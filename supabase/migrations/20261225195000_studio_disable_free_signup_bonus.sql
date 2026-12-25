-- SORAHNEX Studio — règle commerciale : aucune génération gratuite.
-- Le bonus de crédits offerts à l'inscription était actif (9 crédits).
-- Il est désactivé et remis à zéro. Aucun crédit n'est offert.
-- Additif et rejouable.

begin;

insert into saas_ugc.ugc_app_settings(setting_key, setting_value)
values ('signup_bonus', '{"credits":0,"enabled":false}'::jsonb)
on conflict (setting_key) do update
  set setting_value = '{"credits":0,"enabled":false}'::jsonb;

commit;
