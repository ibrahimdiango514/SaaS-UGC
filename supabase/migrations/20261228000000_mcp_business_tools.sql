-- Outils MCP métier (Business Grow) : contacts, tâches, relances, commandes boutique.
--
-- Même patron que les RPC mcp_* existantes (mcp_products_list…) :
--   * `p_user_id` vient TOUJOURS du jeton (jamais du client) ;
--   * chaque ligne est filtrée par saas_business.bg_can_workspace ;
--   * un `p_workspace_id` explicite hors périmètre est REFUSÉ (42501),
--     jamais silencieusement élargi ;
--   * EXECUTE réservé à service_role (le serveur MCP appelle via REST
--     en service_role, comme les RPC mcp_* existantes).
--
-- Les données métier vivent dans saas_business.module_records
-- (category = 'bg_module_<module>', data jsonb), comme l'API interne
-- `modules.records` de la fonction business-grow.

-- ---------- Contacts (bg_module_crm_contacts) --------------------------------

CREATE OR REPLACE FUNCTION public.mcp_contacts_list(
  p_user_id uuid, p_workspace_id uuid DEFAULT NULL, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, saas_business, saas_ugc AS $$
DECLARE
  v_limit integer := greatest(1, least(coalesce(p_limit, 20), 100));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_items jsonb;
  v_total bigint;
BEGIN
  IF p_user_id IS NULL THEN RAISE EXCEPTION 'user_required'; END IF;
  IF p_workspace_id IS NOT NULL
     AND NOT saas_business.bg_can_workspace(p_user_id, p_workspace_id, false) THEN
    RAISE EXCEPTION 'workspace access denied' USING ERRCODE = '42501';
  END IF;

  SELECT count(*) INTO v_total
    FROM saas_business.module_records r
   WHERE r.category = 'bg_module_crm_contacts'
     AND saas_business.bg_can_workspace(p_user_id, r.workspace_id, false)
     AND (p_workspace_id IS NULL OR r.workspace_id = p_workspace_id);

  SELECT coalesce(jsonb_agg(row_to_json(x)::jsonb ORDER BY x.updated_at DESC), '[]'::jsonb) INTO v_items
    FROM (
      SELECT r.id, r.workspace_id, r.data, r.created_at, r.updated_at
        FROM saas_business.module_records r
       WHERE r.category = 'bg_module_crm_contacts'
         AND saas_business.bg_can_workspace(p_user_id, r.workspace_id, false)
         AND (p_workspace_id IS NULL OR r.workspace_id = p_workspace_id)
       ORDER BY r.updated_at DESC
       LIMIT v_limit OFFSET v_offset
    ) x;

  RETURN jsonb_build_object('total', v_total, 'limit', v_limit, 'offset', v_offset, 'items', v_items);
END $$;

-- ---------- Tâches (bg_module_crm_tasks) --------------------------------------

CREATE OR REPLACE FUNCTION public.mcp_tasks_list(
  p_user_id uuid, p_workspace_id uuid DEFAULT NULL, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, saas_business, saas_ugc AS $$
DECLARE
  v_limit integer := greatest(1, least(coalesce(p_limit, 20), 100));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_items jsonb;
  v_total bigint;
BEGIN
  IF p_user_id IS NULL THEN RAISE EXCEPTION 'user_required'; END IF;
  IF p_workspace_id IS NOT NULL
     AND NOT saas_business.bg_can_workspace(p_user_id, p_workspace_id, false) THEN
    RAISE EXCEPTION 'workspace access denied' USING ERRCODE = '42501';
  END IF;

  SELECT count(*) INTO v_total
    FROM saas_business.module_records r
   WHERE r.category = 'bg_module_crm_tasks'
     AND saas_business.bg_can_workspace(p_user_id, r.workspace_id, false)
     AND (p_workspace_id IS NULL OR r.workspace_id = p_workspace_id);

  SELECT coalesce(jsonb_agg(row_to_json(x)::jsonb ORDER BY x.updated_at DESC), '[]'::jsonb) INTO v_items
    FROM (
      SELECT r.id, r.workspace_id, r.data, r.created_at, r.updated_at
        FROM saas_business.module_records r
       WHERE r.category = 'bg_module_crm_tasks'
         AND saas_business.bg_can_workspace(p_user_id, r.workspace_id, false)
         AND (p_workspace_id IS NULL OR r.workspace_id = p_workspace_id)
       ORDER BY r.updated_at DESC
       LIMIT v_limit OFFSET v_offset
    ) x;

  RETURN jsonb_build_object('total', v_total, 'limit', v_limit, 'offset', v_offset, 'items', v_items);
END $$;

-- ---------- Relances (bg_module_receivable_reminders) --------------------------

CREATE OR REPLACE FUNCTION public.mcp_relances_list(
  p_user_id uuid, p_workspace_id uuid DEFAULT NULL, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, saas_business, saas_ugc AS $$
DECLARE
  v_limit integer := greatest(1, least(coalesce(p_limit, 20), 100));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_items jsonb;
  v_total bigint;
BEGIN
  IF p_user_id IS NULL THEN RAISE EXCEPTION 'user_required'; END IF;
  IF p_workspace_id IS NOT NULL
     AND NOT saas_business.bg_can_workspace(p_user_id, p_workspace_id, false) THEN
    RAISE EXCEPTION 'workspace access denied' USING ERRCODE = '42501';
  END IF;

  SELECT count(*) INTO v_total
    FROM saas_business.module_records r
   WHERE r.category = 'bg_module_receivable_reminders'
     AND saas_business.bg_can_workspace(p_user_id, r.workspace_id, false)
     AND (p_workspace_id IS NULL OR r.workspace_id = p_workspace_id);

  SELECT coalesce(jsonb_agg(row_to_json(x)::jsonb ORDER BY x.updated_at DESC), '[]'::jsonb) INTO v_items
    FROM (
      SELECT r.id, r.workspace_id, r.data, r.created_at, r.updated_at
        FROM saas_business.module_records r
       WHERE r.category = 'bg_module_receivable_reminders'
         AND saas_business.bg_can_workspace(p_user_id, r.workspace_id, false)
         AND (p_workspace_id IS NULL OR r.workspace_id = p_workspace_id)
       ORDER BY r.updated_at DESC
       LIMIT v_limit OFFSET v_offset
    ) x;

  RETURN jsonb_build_object('total', v_total, 'limit', v_limit, 'offset', v_offset, 'items', v_items);
END $$;

-- ---------- Commandes boutique (storefront_orders) -----------------------------

CREATE OR REPLACE FUNCTION public.mcp_storefront_orders_list(
  p_user_id uuid, p_workspace_id uuid DEFAULT NULL, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, saas_business, saas_ugc AS $$
DECLARE
  v_limit integer := greatest(1, least(coalesce(p_limit, 20), 100));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_items jsonb;
  v_total bigint;
BEGIN
  IF p_user_id IS NULL THEN RAISE EXCEPTION 'user_required'; END IF;
  IF p_workspace_id IS NOT NULL
     AND NOT saas_business.bg_can_workspace(p_user_id, p_workspace_id, false) THEN
    RAISE EXCEPTION 'workspace access denied' USING ERRCODE = '42501';
  END IF;

  SELECT count(*) INTO v_total
    FROM saas_business.storefront_orders o
   WHERE saas_business.bg_can_workspace(p_user_id, o.workspace_id, false)
     AND (p_workspace_id IS NULL OR o.workspace_id = p_workspace_id);

  SELECT coalesce(jsonb_agg(row_to_json(x)::jsonb ORDER BY x.created_at DESC), '[]'::jsonb) INTO v_items
    FROM (
      SELECT o.id, o.workspace_id, o.number, o.status, o.customer_name,
             o.total_xof AS total, o.currency, jsonb_array_length(o.items) AS line_count,
             o.created_at
        FROM saas_business.storefront_orders o
       WHERE saas_business.bg_can_workspace(p_user_id, o.workspace_id, false)
         AND (p_workspace_id IS NULL OR o.workspace_id = p_workspace_id)
       ORDER BY o.created_at DESC
       LIMIT v_limit OFFSET v_offset
    ) x;

  RETURN jsonb_build_object('total', v_total, 'limit', v_limit, 'offset', v_offset, 'items', v_items);
END $$;

-- ---------- Création de tâche (écriture, triple verrou côté serveur MCP) -------

CREATE OR REPLACE FUNCTION public.mcp_task_create(
  p_user_id uuid, p_title text, p_workspace_id uuid DEFAULT NULL,
  p_due_at timestamptz DEFAULT NULL,
  p_notes text DEFAULT NULL, p_contact_ref text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, saas_business, saas_ugc AS $$
DECLARE
  v_ws uuid := p_workspace_id;
  v_title text := btrim(coalesce(p_title, ''));
  v_id uuid;
BEGIN
  IF p_user_id IS NULL THEN RAISE EXCEPTION 'user_required'; END IF;
  IF length(v_title) < 1 OR length(v_title) > 200 THEN
    RAISE EXCEPTION 'INVALID_TITLE' USING ERRCODE = '22023';
  END IF;
  IF length(coalesce(p_notes, '')) > 2000 OR length(coalesce(p_contact_ref, '')) > 200 THEN
    RAISE EXCEPTION 'INVALID_TASK' USING ERRCODE = '22023';
  END IF;

  -- Espace omis : l'espace principal de l'utilisateur (le plus ancien dont
  -- il est propriétaire). Jamais un espace choisi par le client au-delà de
  -- ses droits : le contrôle d'édition ci-dessous tranche dans tous les cas.
  IF v_ws IS NULL THEN
    SELECT w.id INTO v_ws
      FROM saas_ugc.ugc_workspaces w
     WHERE w.owner_user_id = p_user_id
     ORDER BY w.created_at ASC
     LIMIT 1;
  END IF;
  IF v_ws IS NULL THEN RAISE EXCEPTION 'workspace_required'; END IF;
  IF NOT saas_business.bg_can_workspace(p_user_id, v_ws, true) THEN
    RAISE EXCEPTION 'workspace access denied' USING ERRCODE = '42501';
  END IF;

  INSERT INTO saas_business.module_records (user_id, workspace_id, category, data)
  VALUES (
    p_user_id, v_ws, 'bg_module_crm_tasks',
    jsonb_build_object(
      'title', v_title,
      'status', 'todo',
      'due_at', p_due_at,
      'notes', nullif(btrim(coalesce(p_notes, '')), ''),
      'contact_ref', nullif(btrim(coalesce(p_contact_ref, '')), ''),
      'source', 'mcp'
    )
  )
  RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'id', v_id, 'workspace_id', v_ws, 'category', 'bg_module_crm_tasks', 'title', v_title
  );
END $$;

-- ---------- Grants : EXECUTE au seul rôle bg_edge ------------------------------

REVOKE ALL ON FUNCTION public.mcp_contacts_list(uuid, uuid, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mcp_tasks_list(uuid, uuid, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mcp_relances_list(uuid, uuid, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mcp_storefront_orders_list(uuid, uuid, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mcp_task_create(uuid, text, uuid, timestamptz, text, text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.mcp_contacts_list(uuid, uuid, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.mcp_tasks_list(uuid, uuid, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.mcp_relances_list(uuid, uuid, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.mcp_storefront_orders_list(uuid, uuid, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.mcp_task_create(uuid, text, uuid, timestamptz, text, text) TO service_role;
