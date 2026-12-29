-- =====================================================================
-- SORAHNEX Connect — Phase 2 : Zernio (réseaux sociaux par entreprise)
-- =====================================================================
--
-- STATUT : **PRÉPARÉE, NON APPLIQUÉE.** Même règle que la Phase 0 :
-- application uniquement après autorisation explicite de l'utilisateur,
-- dans le déploiement final groupé. Le code applicatif fonctionne sans
-- elle en mode « non configuré » honnête (l'Edge répond
-- `zernio_not_configured` tant que le secret plateforme n'existe pas).
--
-- ## Modèle Zernio (vérifié sur la documentation officielle v2)
--
-- - Une seule clé API PLATEFORME (`ZERNIO_API_KEY`, secret Edge serveur)
--   pour tout SORAHNEX. Aucune clé par marchand, aucune clé côté client.
-- - Un profil Zernio par workspace : `externalId = workspace_id`
--   (unique côté Zernio → création idempotente, jamais de doublon).
-- - Comptes sociaux connectés en OAuth officiel via Zernio
--   (`POST /v2/connections`, écrans de sélection hébergés pour les Pages
--   Facebook / organisations LinkedIn…).
-- - Publications : `POST /v2/posts` + `Idempotency-Key` ; notre
--   `external_id` local est cette clé d'idempotence (UUID par publication).
-- - Webhooks v2 signés (Standard Webhooks) : dédupliqués sur l'id
--   d'événement dans `bgc_webhook_events` (Phase 0), routés par
--   `data.profile.externalId` (= workspace_id).
--
-- ## Tables
--
-- - `bgc_social_accounts` : miroir serveur des comptes connectés d'une
--   entreprise (plateforme, @handle, statut Zernio). Aucun token ici :
--   les jetons sociaux vivent chez Zernio.
-- - `bgc_social_posts` : miroir serveur des publications (créées depuis
--   Connect, Studio ou un brouillon Agent IA confirmé par l'utilisateur).
--   `payload` conserve le corps envoyé à Zernio pour permettre la
--   relance après échec. Le miroir `module_records` `bg2_social_posts`
--   (dedupe `zernio:<postId>`) est écrit par l'Edge pour Business Grow.
--
-- RLS activée + FORCÉE, patron `module_records` : aucun accès PostgREST
-- direct pour `authenticated`/`anon` — tout passe par les RPC
-- SECURITY DEFINER scopés workspace ou par l'Edge (service_role).
-- =====================================================================

CREATE TABLE IF NOT EXISTS saas_business.bgc_social_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES saas_ugc.ugc_workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  connection_id uuid REFERENCES saas_business.bgc_connections(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform ~ '^[a-z0-9_]{2,30}$'),
  -- Identifiant du compte CHEZ Zernio (accountId), jamais un jeton social.
  zernio_account_id text NOT NULL CHECK (char_length(zernio_account_id) BETWEEN 1 AND 120),
  profile_id text CHECK (profile_id IS NULL OR char_length(profile_id) <= 120),
  username text CHECK (username IS NULL OR char_length(username) <= 120),
  display_name text CHECK (display_name IS NULL OR char_length(display_name) <= 200),
  avatar_url text CHECK (avatar_url IS NULL OR char_length(avatar_url) <= 500),
  status text NOT NULL DEFAULT 'connected'
    CHECK (status IN ('connected','disconnected','parked','needs_reconnect')),
  needs_reconnect boolean NOT NULL DEFAULT false,
  last_synced_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, zernio_account_id)
);

CREATE TABLE IF NOT EXISTS saas_business.bgc_social_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES saas_ugc.ugc_workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  connection_id uuid REFERENCES saas_business.bgc_connections(id) ON DELETE SET NULL,
  -- Notre clé d'idempotence Zernio (UUID par publication logique).
  external_id text NOT NULL CHECK (char_length(external_id) BETWEEN 1 AND 255),
  zernio_post_id text CHECK (zernio_post_id IS NULL OR char_length(zernio_post_id) <= 120),
  source text NOT NULL DEFAULT 'connect' CHECK (source IN ('connect','studio','agent')),
  content text NOT NULL DEFAULT '' CHECK (char_length(content) <= 10000),
  media jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(media) = 'array'),
  destinations jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(destinations) = 'array'),
  scheduled_for text CHECK (scheduled_for IS NULL OR char_length(scheduled_for) <= 60),
  status text NOT NULL DEFAULT 'publishing'
    CHECK (status IN ('draft','scheduled','publishing','published','partial','failed','pending_approval','cancelled')),
  error text CHECK (error IS NULL OR char_length(error) <= 1000),
  published_urls jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(published_urls) = 'array'),
  -- Corps exact envoyé à Zernio, pour relance après échec (aucun secret).
  payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
  -- Ligne miroir bg2_social_posts dans module_records (Business Grow).
  module_record_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, external_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS bgc_social_posts_zernio_idx
  ON saas_business.bgc_social_posts(zernio_post_id)
  WHERE zernio_post_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS bgc_social_accounts_workspace_idx
  ON saas_business.bgc_social_accounts(workspace_id, platform);
CREATE INDEX IF NOT EXISTS bgc_social_posts_workspace_idx
  ON saas_business.bgc_social_posts(workspace_id, created_at DESC);

DROP TRIGGER IF EXISTS bgc_social_accounts_touch ON saas_business.bgc_social_accounts;
CREATE TRIGGER bgc_social_accounts_touch BEFORE UPDATE ON saas_business.bgc_social_accounts
  FOR EACH ROW EXECUTE FUNCTION saas_business.touch_updated_at();
DROP TRIGGER IF EXISTS bgc_social_posts_touch ON saas_business.bgc_social_posts;
CREATE TRIGGER bgc_social_posts_touch BEFORE UPDATE ON saas_business.bgc_social_posts
  FOR EACH ROW EXECUTE FUNCTION saas_business.touch_updated_at();

ALTER TABLE saas_business.bgc_social_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE saas_business.bgc_social_accounts FORCE ROW LEVEL SECURITY;
ALTER TABLE saas_business.bgc_social_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE saas_business.bgc_social_posts FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bg_owner_bgc_social_accounts ON saas_business.bgc_social_accounts;
CREATE POLICY bg_owner_bgc_social_accounts ON saas_business.bgc_social_accounts
  TO bg_owner USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS bg_owner_bgc_social_posts ON saas_business.bgc_social_posts;
CREATE POLICY bg_owner_bgc_social_posts ON saas_business.bgc_social_posts
  TO bg_owner USING (true) WITH CHECK (true);

-- ---------------------------------------------------------------------
-- RPC comptes (utilisateur authentifié, scopés workspace)
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION saas_business.bgc_social_account_upsert(
  p_user_id uuid, p_workspace_id uuid, p_connection_id uuid,
  p_platform text, p_zernio_account_id text, p_profile_id text DEFAULT NULL,
  p_username text DEFAULT NULL, p_display_name text DEFAULT NULL,
  p_status text DEFAULT 'connected', p_needs_reconnect boolean DEFAULT false,
  p_avatar_url text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, saas_business
AS $$
DECLARE v_id uuid;
BEGIN
  IF p_user_id IS NULL OR p_workspace_id IS NULL THEN RAISE EXCEPTION 'user and workspace required'; END IF;
  PERFORM saas_business.bg_require_workspace(p_user_id, p_workspace_id, true);
  IF p_platform !~ '^[a-z0-9_]{2,30}$' OR char_length(coalesce(p_zernio_account_id,'')) NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'invalid platform or account id' USING ERRCODE = '22023';
  END IF;
  INSERT INTO saas_business.bgc_social_accounts
    (workspace_id, user_id, connection_id, platform, zernio_account_id, profile_id,
     username, display_name, avatar_url, status, needs_reconnect, last_synced_at)
  VALUES
    (p_workspace_id, p_user_id, p_connection_id, p_platform, p_zernio_account_id,
     NULLIF(left(coalesce(p_profile_id,''),120),''),
     NULLIF(left(coalesce(p_username,''),120),''),
     NULLIF(left(coalesce(p_display_name,''),200),''),
     NULLIF(left(coalesce(p_avatar_url,''),500),''),
     CASE WHEN p_status IN ('connected','disconnected','parked','needs_reconnect') THEN p_status ELSE 'connected' END,
     COALESCE(p_needs_reconnect,false), now())
  ON CONFLICT (workspace_id, zernio_account_id) DO UPDATE
    SET platform = EXCLUDED.platform,
        profile_id = EXCLUDED.profile_id,
        username = EXCLUDED.username,
        display_name = EXCLUDED.display_name,
        avatar_url = EXCLUDED.avatar_url,
        status = EXCLUDED.status,
        needs_reconnect = EXCLUDED.needs_reconnect,
        last_synced_at = now(),
        updated_at = now()
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION saas_business.bgc_social_account_set_status(
  p_workspace_id uuid, p_zernio_account_id text, p_status text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, saas_business
AS $$
BEGIN
  IF p_workspace_id IS NULL THEN RAISE EXCEPTION 'workspace required'; END IF;
  UPDATE saas_business.bgc_social_accounts
    SET status = p_status, updated_at = now()
  WHERE workspace_id = p_workspace_id AND zernio_account_id = p_zernio_account_id;
END $$;

-- ---------------------------------------------------------------------
-- RPC publications
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION saas_business.bgc_social_post_upsert(
  p_user_id uuid, p_workspace_id uuid, p_connection_id uuid,
  p_external_id text, p_zernio_post_id text DEFAULT NULL,
  p_source text DEFAULT 'connect', p_content text DEFAULT '',
  p_media jsonb DEFAULT '[]'::jsonb, p_destinations jsonb DEFAULT '[]'::jsonb,
  p_scheduled_for text DEFAULT NULL, p_status text DEFAULT 'publishing',
  p_error text DEFAULT NULL, p_payload jsonb DEFAULT '{}'::jsonb
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, saas_business
AS $$
DECLARE v_id uuid;
BEGIN
  IF p_user_id IS NULL OR p_workspace_id IS NULL THEN RAISE EXCEPTION 'user and workspace required'; END IF;
  PERFORM saas_business.bg_require_workspace(p_user_id, p_workspace_id, true);
  IF char_length(coalesce(p_external_id,'')) NOT BETWEEN 1 AND 255 THEN
    RAISE EXCEPTION 'invalid external id' USING ERRCODE = '22023';
  END IF;
  INSERT INTO saas_business.bgc_social_posts
    (workspace_id, user_id, connection_id, external_id, zernio_post_id, source,
     content, media, destinations, scheduled_for, status, error, payload)
  VALUES
    (p_workspace_id, p_user_id, p_connection_id, p_external_id,
     NULLIF(left(coalesce(p_zernio_post_id,''),120),''),
     CASE WHEN p_source IN ('connect','studio','agent') THEN p_source ELSE 'connect' END,
     left(coalesce(p_content,''),10000),
     CASE WHEN jsonb_typeof(coalesce(p_media,'[]'::jsonb))='array' THEN p_media ELSE '[]'::jsonb END,
     CASE WHEN jsonb_typeof(coalesce(p_destinations,'[]'::jsonb))='array' THEN p_destinations ELSE '[]'::jsonb END,
     NULLIF(left(coalesce(p_scheduled_for,''),60),''),
     CASE WHEN p_status IN ('draft','scheduled','publishing','published','partial','failed','pending_approval','cancelled') THEN p_status ELSE 'publishing' END,
     NULLIF(left(coalesce(p_error,''),1000),''),
     CASE WHEN jsonb_typeof(coalesce(p_payload,'{}'::jsonb))='object' THEN p_payload ELSE '{}'::jsonb END)
  ON CONFLICT (workspace_id, external_id) DO UPDATE
    SET zernio_post_id = COALESCE(EXCLUDED.zernio_post_id, saas_business.bgc_social_posts.zernio_post_id),
        status = EXCLUDED.status,
        error = EXCLUDED.error,
        payload = EXCLUDED.payload,
        updated_at = now()
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION saas_business.bgc_social_post_set_status(
  p_zernio_post_id text, p_status text, p_error text DEFAULT NULL, p_published_urls jsonb DEFAULT '[]'::jsonb
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, saas_business
AS $$
BEGIN
  IF char_length(coalesce(p_zernio_post_id,'')) < 1 THEN RAISE EXCEPTION 'post id required'; END IF;
  UPDATE saas_business.bgc_social_posts
    SET status = CASE WHEN p_status IN ('draft','scheduled','publishing','published','partial','failed','pending_approval','cancelled') THEN p_status ELSE status END,
        error = NULLIF(left(coalesce(p_error,''),1000),''),
        published_urls = CASE WHEN coalesce(jsonb_array_length(coalesce(p_published_urls,'[]'::jsonb)),0) > 0 THEN p_published_urls ELSE published_urls END,
        updated_at = now()
  WHERE zernio_post_id = p_zernio_post_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'post not found' USING ERRCODE = 'P0002'; END IF;
END $$;

CREATE OR REPLACE FUNCTION saas_business.bgc_social_post_set_module_record(
  p_local_id uuid, p_module_record_id uuid
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, saas_business
AS $$
BEGIN
  UPDATE saas_business.bgc_social_posts
    SET module_record_id = p_module_record_id, updated_at = now()
  WHERE id = p_local_id;
END $$;

-- Statuts : les deux fonctions ci-dessous ne sont appelées que par l'Edge
-- (service_role), jamais par le navigateur.
REVOKE ALL ON FUNCTION saas_business.bgc_social_account_set_status(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION saas_business.bgc_social_post_set_status(text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION saas_business.bgc_social_post_set_module_record(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION saas_business.bgc_social_account_set_status(uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION saas_business.bgc_social_post_set_status(text, text, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION saas_business.bgc_social_post_set_module_record(uuid, uuid) TO service_role;

REVOKE ALL ON FUNCTION saas_business.bgc_social_account_upsert(uuid, uuid, uuid, text, text, text, text, text, text, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION saas_business.bgc_social_post_upsert(uuid, uuid, uuid, text, text, text, text, jsonb, jsonb, text, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION saas_business.bgc_social_account_upsert(uuid, uuid, uuid, text, text, text, text, text, text, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION saas_business.bgc_social_post_upsert(uuid, uuid, uuid, text, text, text, text, jsonb, jsonb, text, text, text, jsonb) TO authenticated;
