-- SORAHNEX Studio — le protocole de sortie JSON déclaré est un contrat valide.
-- Sans cette autorisation, 62 modèles à résultat structuré (outils de données,
-- recherche, SEO, etc.) échouaient à l'enregistrement de leur intégration.
begin;

alter table saas_ugc.studio_model_integrations
  drop constraint if exists studio_model_integrations_protocol_check;

alter table saas_ugc.studio_model_integrations
  add constraint studio_model_integrations_protocol_check
  check (protocol = any (array[
    'muapi_output_envelope_v1',
    'muapi_output_urls_v1',
    'muapi_output_media_v1',
    'muapi_output_media_list_v1',
    'muapi_output_text_v1',
    'muapi_output_json_v1'
  ]));

commit;
