-- Après le worker d'intégrations (chaque heure à :31), les configurations dont
-- le rapport a changé sont désactivées par sécurité. Ce passage réactive les
-- modèles publiés prêts, sans génération payante, pour ne pas laisser le
-- catalogue publié indisponible jusqu'à une action manuelle.
select cron.schedule(
  'studio-universal-prepare-runtime',
  '35 * * * *',
  $cron$
  select net.http_post(
    url := 'https://xbuuhfwobrafcbgtdgjx.supabase.co/functions/v1/studio-runtime',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-reelora-worker-token', (select decrypted_secret from vault.decrypted_secrets where name = 'reelora_worker_token' limit 1)
    ),
    body := '{"action":"worker","task":"prepare_runtime","limit":5000}'::jsonb,
    timeout_milliseconds := 120000
  );
  $cron$
);
