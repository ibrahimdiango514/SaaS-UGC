-- Automatisations Connect (pg_cron → pg_net → sorahnex-connect) ---------------
-- Deux déclencheurs, authentifiés par le jeton système dédié
-- `sorahnex_connect_system_token` (vault), jamais par une session utilisateur :
--   * sorahnex-connect-sync-all       : toutes les 15 min (décalées :07/:22/
--     :37/:52 pour ne pas culminer avec les autres jobs à :00). Balaye les
--     connexions « connected » (≤50/run) et synchronise commandes/stock.
--   * sorahnex-connect-webhooks-dispatch : toutes les 5 min. Envoie les
--     livraisons dues de bgc_webhook_deliveries (≤20/run, signature HMAC si
--     secret défini, relances à délais croissants côté Edge).
-- cron.schedule par nom : réappliquer ce fichier met à jour les jobs existants.

select cron.schedule(
  'sorahnex-connect-sync-all',
  '7,22,37,52 * * * *',
  $cmd$
    select net.http_post(
      url := 'https://xbuuhfwobrafcbgtdgjx.supabase.co/functions/v1/sorahnex-connect',
      body := '{"action":"sync.all"}'::jsonb,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-sorahnex-system-token',
        coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'sorahnex_connect_system_token'), '')),
      timeout_milliseconds := 240000
    );
  $cmd$
);

select cron.schedule(
  'sorahnex-connect-webhooks-dispatch',
  '*/5 * * * *',
  $cmd$
    select net.http_post(
      url := 'https://xbuuhfwobrafcbgtdgjx.supabase.co/functions/v1/sorahnex-connect',
      body := '{"action":"webhooks.dispatch"}'::jsonb,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-sorahnex-system-token',
        coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'sorahnex_connect_system_token'), '')),
      timeout_milliseconds := 240000
    );
  $cmd$
);
