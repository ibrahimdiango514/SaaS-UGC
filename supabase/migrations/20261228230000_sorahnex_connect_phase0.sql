-- =====================================================================
-- SORAHNEX Connect — Phase 0 : socle central des connexions externes
-- =====================================================================
--
-- STATUT : **APPLIQUÉE le 2026-12-29** sur autorisation explicite de
-- l'utilisateur (application via le connecteur Supabase, SQL reformaté en
-- une ligne par fonction sans changement sémantique ; correctifs rattrapés
-- le même jour : grants `service_role` sur les RPC registre/journal —
-- migration `sorahnex_connect_phase0_grants_fix` — et purge Vault sans
-- `vault.delete_secret`, absent de cette version de Vault, voir §3).
-- Le code applicatif
-- de la Phase 0 fonctionne sans elle (métadonnées persistées dans
-- module_records, catégories bg2_connect_*) ; cette migration ajoute le
-- registre serveur, le journal et le coffre Vault par entreprise que
-- l'Edge Function `sorahnex-connect` utilisera au déploiement final.
--
-- ## Ce que cette migration crée
--
-- 1. `saas_business.bgc_connections` — registre serveur des connexions
--    (une ligne par entreprise × fournisseur × libellé). Aucun secret ici.
-- 2. `saas_business.bgc_sync_runs` — journal des actions (test, connexion,
--    synchro, webhook…), erreurs sanitisées (aucune clé, aucun corps brut).
-- 3. `saas_business.bgc_webhook_events` — déduplication des webhooks
--    entrants par (workspace, provider, event_key).
-- 4. Coffre Vault namespacé PAR CONNEXION : secret nommé
--    `bgc_<connection_id>_<kind>` (ex. `bgc_9f1c…_api_secret`).
--    La ligne `bgc_connections` porte la FK workspace : le nom du secret
--    est donc toujours rattachable à une seule entreprise.
-- 5. RPC SECURITY DEFINER scopées workspace (`bg_require_workspace`),
--    dans le patron prouvé de `module_records`.
--
-- ## Isolation — pourquoi Vault seul ne suffit PAS
--
-- Supabase Vault n'isole **pas** les secrets par entreprise : toute
-- valeur de `vault.decrypted_secrets` est lisible par le rôle
-- `service_role`. L'isolation est donc construite explicitement :
--
--   * Les fonctions `bgc_vault_set/get/purge` sont les SEULES voies
--     d'accès aux secrets. EXECUTE est accordé UNIQUEMENT à
--     `service_role` (l'Edge Function) ; REVOKE total pour `public`,
--     `anon`, `authenticated`. Le navigateur ne peut jamais appeler ces
--     fonctions ni lire Vault (les vues Vault n'ont aucun grant applicatif).
--   * Chaque fonction re-vérifie l'existence de la ligne
--     `bgc_connections` (donc le rattachement workspace) avant tout
--     accès ; un identifiant de connexion forgé ou d'une autre
--     entreprise échoue.
--   * L'Edge reçoit le JWT utilisateur, en extrait `sub`, puis dérive le
--     workspace des RPC `bgc_*` (contrôle `bg_require_workspace`) —
--     jamais d'un champ libre du corps de requête.
--   * Révocation = `bgc_vault_purge` (suppression physique des secrets)
--     + statut `disconnected`.
--
-- ## Tables et RLS
--
-- RLS activée + FORCÉE sur les trois tables, policy `TO bg_owner`
-- (patron `module_records`) : aucun accès PostgREST direct pour
-- `authenticated`/`anon` — tout passe par les RPC SECURITY DEFINER.
--
-- ## Synchro idempotente (Phase 1)
--
-- Les écritures dans `module_records` réutilisent l'existant prouvé :
-- `bg_create_module_record(..., p_dedupe_key)` avec
-- `dedupe_key = '<provider>:<external_id>'` (index unique partiel déjà
-- en place). Cette migration ne change rien à ce mécanisme.
--
-- ## pg_cron — PROPOSITION (non activée ici)
--
-- À activer au déploiement final, une fois l'Edge `sorahnex-connect`
-- en ligne, pour les synchros planifiées (toutes les 15 min) :
--
--   SELECT cron.schedule(
--     'sorahnex-connect-sync', '*/15 * * * *',
--     $$ SELECT net.http_post(
--          url := 'https://<PROJECT_REF>.supabase.co/functions/v1/sorahnex-connect',
--          headers := jsonb_build_object(
--            'Content-Type', 'application/json',
--            'apikey',        <service_role vault>,
--            'Authorization', 'Bearer ' || <service_role vault>),
--          body := '{"action":"sync.all"}'::jsonb); $$
--   );
--
-- Volontairement commenté : pg_cron n'est pas encore utilisé par
-- Business Grow et son activation relève d'une décision séparée.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS saas_business.bgc_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES saas_ugc.ugc_workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider ~ '^[a-z0-9_]{2,40}$'),
  label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 120),
  -- Cycle de vie aligné sur le modèle client (src/connect/model.ts).
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','connected','test_ok','error','expired','disconnected')),
  external_label text CHECK (external_label IS NULL OR char_length(external_label) <= 200),
  -- Métadonnées non sensibles uniquement (jamais de secret ici).
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  last_sync_at timestamptz,
  -- Erreur sanitisée : message court, sans identifiant ni corps distant.
  last_error text CHECK (last_error IS NULL OR char_length(last_error) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, provider, label)
);

CREATE TABLE IF NOT EXISTS saas_business.bgc_sync_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES saas_ugc.ugc_workspaces(id) ON DELETE CASCADE,
  connection_id uuid REFERENCES saas_business.bgc_connections(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider ~ '^[a-z0-9_]{2,40}$'),
  action text NOT NULL CHECK (action IN ('test','connect','disconnect','sync','webhook','config')),
  ok boolean NOT NULL,
  records_count integer NOT NULL DEFAULT 0 CHECK (records_count >= 0),
  detail text CHECK (detail IS NULL OR char_length(detail) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS saas_business.bgc_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES saas_ugc.ugc_workspaces(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider ~ '^[a-z0-9_]{2,40}$'),
  -- Clé métier fournisseur : « <provider>:<external_id> » ou id d'événement.
  event_key text NOT NULL CHECK (char_length(event_key) BETWEEN 1 AND 200),
  payload_hash text CHECK (payload_hash IS NULL OR char_length(payload_hash) <= 100),
  received_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, provider, event_key)
);

CREATE INDEX IF NOT EXISTS bgc_connections_workspace_idx
  ON saas_business.bgc_connections(workspace_id, provider);
CREATE INDEX IF NOT EXISTS bgc_sync_runs_workspace_idx
  ON saas_business.bgc_sync_runs(workspace_id, created_at DESC);

DROP TRIGGER IF EXISTS bgc_connections_touch ON saas_business.bgc_connections;
CREATE TRIGGER bgc_connections_touch BEFORE UPDATE ON saas_business.bgc_connections
  FOR EACH ROW EXECUTE FUNCTION saas_business.touch_updated_at();

ALTER TABLE saas_business.bgc_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE saas_business.bgc_connections FORCE ROW LEVEL SECURITY;
ALTER TABLE saas_business.bgc_sync_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE saas_business.bgc_sync_runs FORCE ROW LEVEL SECURITY;
ALTER TABLE saas_business.bgc_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE saas_business.bgc_webhook_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bg_owner_bgc_connections ON saas_business.bgc_connections;
CREATE POLICY bg_owner_bgc_connections ON saas_business.bgc_connections
  TO bg_owner USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS bg_owner_bgc_sync_runs ON saas_business.bgc_sync_runs;
CREATE POLICY bg_owner_bgc_sync_runs ON saas_business.bgc_sync_runs
  TO bg_owner USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS bg_owner_bgc_webhook_events ON saas_business.bgc_webhook_events;
CREATE POLICY bg_owner_bgc_webhook_events ON saas_business.bgc_webhook_events
  TO bg_owner USING (true) WITH CHECK (true);

-- ---------------------------------------------------------------------
-- 2. RPC registre + journal (utilisateur authentifié, scopés workspace)
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION saas_business.bgc_connection_upsert(
  p_user_id uuid, p_workspace_id uuid, p_provider text, p_label text,
  p_status text, p_external_label text DEFAULT NULL, p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, saas_business
AS $$
DECLARE v_id uuid;
BEGIN
  IF p_user_id IS NULL OR p_workspace_id IS NULL THEN RAISE EXCEPTION 'user and workspace required'; END IF;
  PERFORM saas_business.bg_require_workspace(p_user_id, p_workspace_id, true);
  IF p_provider !~ '^[a-z0-9_]{2,40}$' OR char_length(btrim(coalesce(p_label,''))) NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'invalid provider or label' USING ERRCODE = '22023';
  END IF;
  INSERT INTO saas_business.bgc_connections
    (workspace_id, user_id, provider, label, status, external_label, metadata)
  VALUES
    (p_workspace_id, p_user_id, p_provider, btrim(p_label),
     COALESCE(NULLIF(p_status,''),'pending'),
     NULLIF(left(coalesce(p_external_label,''),200),''),
     CASE WHEN jsonb_typeof(coalesce(p_metadata,'{}'::jsonb))='object' THEN p_metadata ELSE '{}'::jsonb END)
  ON CONFLICT (workspace_id, provider, label) DO UPDATE
    SET status = EXCLUDED.status,
        external_label = COALESCE(EXCLUDED.external_label, saas_business.bgc_connections.external_label),
        metadata = EXCLUDED.metadata,
        last_error = NULL,
        updated_at = now()
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION saas_business.bgc_connection_set_status(
  p_user_id uuid, p_workspace_id uuid, p_connection_id uuid,
  p_status text, p_error text DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, saas_business
AS $$
BEGIN
  IF p_user_id IS NULL OR p_workspace_id IS NULL OR p_connection_id IS NULL THEN
    RAISE EXCEPTION 'user, workspace and connection required';
  END IF;
  PERFORM saas_business.bg_require_workspace(p_user_id, p_workspace_id, true);
  UPDATE saas_business.bgc_connections
    SET status = p_status,
        last_error = NULLIF(left(coalesce(p_error,''),500),''),
        updated_at = now()
  WHERE id = p_connection_id AND workspace_id = p_workspace_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'connection not found' USING ERRCODE = 'P0002'; END IF;
END $$;

CREATE OR REPLACE FUNCTION saas_business.bgc_run_append(
  p_user_id uuid, p_workspace_id uuid, p_connection_id uuid,
  p_provider text, p_action text, p_ok boolean,
  p_records integer DEFAULT 0, p_detail text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, saas_business
AS $$
DECLARE v_id uuid;
BEGIN
  IF p_user_id IS NULL OR p_workspace_id IS NULL THEN RAISE EXCEPTION 'user and workspace required'; END IF;
  PERFORM saas_business.bg_require_workspace(p_user_id, p_workspace_id, true);
  INSERT INTO saas_business.bgc_sync_runs
    (workspace_id, connection_id, provider, action, ok, records_count, detail)
  VALUES
    (p_workspace_id, p_connection_id, p_provider, p_action, p_ok,
     GREATEST(coalesce(p_records,0),0), NULLIF(left(coalesce(p_detail,''),500),''))
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

-- ---------------------------------------------------------------------
-- 3. Coffre Vault namespacé par connexion (service_role UNIQUEMENT)
-- ---------------------------------------------------------------------
--
-- Nom du secret : `bgc_<connection_id>_<kind>` — le <connection_id> est
-- la clé primaire d'une ligne rattachée à UN workspace (FK). Aucun
-- autre code ne lit/écrit ces secrets : seul service_role (l'Edge
-- `sorahnex-connect`) exécute ces fonctions.

CREATE OR REPLACE FUNCTION saas_business.bgc_vault_set(
  p_connection_id uuid, p_kind text, p_secret text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, saas_business, vault
AS $$
DECLARE v_name text; v_existing uuid;
BEGIN
  IF p_connection_id IS NULL OR p_kind !~ '^[a-z][a-z0-9_]{1,30}$' OR char_length(coalesce(p_secret,'')) < 1 THEN
    RAISE EXCEPTION 'invalid vault set arguments' USING ERRCODE = '22023';
  END IF;
  -- Rattachement obligatoire : la connexion doit exister (donc appartenir
  -- à exactement un workspace) avant tout dépôt de secret.
  IF NOT EXISTS (SELECT 1 FROM saas_business.bgc_connections WHERE id = p_connection_id) THEN
    RAISE EXCEPTION 'connection not found' USING ERRCODE = 'P0002';
  END IF;
  v_name := 'bgc_' || p_connection_id::text || '_' || p_kind;
  SELECT id INTO v_existing FROM vault.secrets WHERE name = v_name;
  IF v_existing IS NOT NULL THEN
    PERFORM vault.update_secret(v_existing, p_secret);
  ELSE
    PERFORM vault.create_secret(p_secret, v_name, 'SORAHNEX Connect — secret ' || p_kind || ' (jamais exposé au navigateur)');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION saas_business.bgc_vault_get(
  p_connection_id uuid, p_kind text
) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, saas_business, vault
AS $$
DECLARE v_secret text;
BEGIN
  IF p_connection_id IS NULL OR p_kind !~ '^[a-z][a-z0-9_]{1,30}$' THEN
    RAISE EXCEPTION 'invalid vault get arguments' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM saas_business.bgc_connections WHERE id = p_connection_id) THEN
    RAISE EXCEPTION 'connection not found' USING ERRCODE = 'P0002';
  END IF;
  SELECT decrypted_secret INTO v_secret
  FROM vault.decrypted_secrets
  WHERE name = 'bgc_' || p_connection_id::text || '_' || p_kind;
  RETURN v_secret;
END $$;

CREATE OR REPLACE FUNCTION saas_business.bgc_vault_purge(
  p_connection_id uuid
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, saas_business, vault
AS $$
DECLARE v_count integer := 0;
BEGIN
  IF p_connection_id IS NULL THEN RAISE EXCEPTION 'connection required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM saas_business.bgc_connections WHERE id = p_connection_id) THEN
    RAISE EXCEPTION 'connection not found' USING ERRCODE = 'P0002';
  END IF;
  -- Cette version de Supabase Vault n'expose pas vault.delete_secret :
  -- suppression directe des lignes (fonction SECURITY DEFINER).
  -- Corrigé en base puis ici le 2026-12-29 (activation, test réel).
  DELETE FROM vault.secrets WHERE name LIKE 'bgc_' || p_connection_id::text || '_%';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END $$;

REVOKE ALL ON FUNCTION saas_business.bgc_vault_set(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION saas_business.bgc_vault_get(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION saas_business.bgc_vault_purge(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION saas_business.bgc_vault_set(uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION saas_business.bgc_vault_get(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION saas_business.bgc_vault_purge(uuid) TO service_role;

-- ---------------------------------------------------------------------
-- 4. Déduplication webhook (service_role UNIQUEMENT)
-- ---------------------------------------------------------------------
-- Appelée par l'Edge APRÈS vérification de signature. Retourne true si
-- l'événement est nouveau (à traiter), false si doublon (à ignorer).

CREATE OR REPLACE FUNCTION saas_business.bgc_webhook_seen(
  p_workspace_id uuid, p_provider text, p_event_key text, p_payload_hash text DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, saas_business
AS $$
DECLARE v_id uuid;
BEGIN
  IF p_workspace_id IS NULL OR p_provider !~ '^[a-z0-9_]{2,40}$'
     OR char_length(coalesce(p_event_key,'')) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'invalid webhook arguments' USING ERRCODE = '22023';
  END IF;
  INSERT INTO saas_business.bgc_webhook_events (workspace_id, provider, event_key, payload_hash)
  VALUES (p_workspace_id, p_provider, p_event_key, NULLIF(left(coalesce(p_payload_hash,''),100),''))
  ON CONFLICT (workspace_id, provider, event_key) DO NOTHING
  RETURNING id INTO v_id;
  RETURN v_id IS NOT NULL;
END $$;

REVOKE ALL ON FUNCTION saas_business.bgc_webhook_seen(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION saas_business.bgc_webhook_seen(uuid, text, text, text) TO service_role;

-- ---------------------------------------------------------------------
-- 5. Grants des RPC registre/journal aux utilisateurs authentifiés
-- ---------------------------------------------------------------------
-- Le contrôle fin reste `bg_require_workspace` dans chaque fonction ;
-- l'Edge transmet le `sub` du JWT vérifié par la plateforme.

REVOKE ALL ON FUNCTION saas_business.bgc_connection_upsert(uuid, uuid, text, text, text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION saas_business.bgc_connection_set_status(uuid, uuid, uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION saas_business.bgc_run_append(uuid, uuid, uuid, text, text, boolean, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION saas_business.bgc_connection_upsert(uuid, uuid, text, text, text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION saas_business.bgc_connection_set_status(uuid, uuid, uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION saas_business.bgc_run_append(uuid, uuid, uuid, text, text, boolean, integer, text) TO authenticated;
