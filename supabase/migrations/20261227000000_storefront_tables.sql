-- =============================================================================
-- Boutique persistante (SORAHNEX Grow) — socle de tables et de fonctions.
--
-- Ajoute une boutique en ligne PERSISTANTE et PUBLIQUE par entreprise,
-- rattachée au même socle saas_business que le reste du Growth OS. Les mêmes
-- règles de cloisonnement s'appliquent :
--   * lectures owner via fonctions SECURITY DEFINER + bg_assert_workspace_access ;
--   * lectures/créations publiques UNIQUEMENT via les fonctions publiques
--     (slug résolu côté serveur, contrôle de publication + validation stricte) ;
--   * aucune table n'est accessible directement par le rôle Edge (bg_edge) :
--     il n'a EXECUTE que sur les fonctions listées ci-dessous ;
--   * aucune policy de lecture publique n'est créée (les données publiques ne
--     passent que par les fonctions publiques, jamais par une policy anonyme).
--
-- Le lien fragment `/boutique/<slug>#<charge>` reste en place temporairement.
-- Cette migration en est le remplacement propre : slug stable, persistance,
-- dépublication = révocation réelle, isolation stricte par entreprise.
-- =============================================================================

-- ---------- 1) Tables --------------------------------------------------------

CREATE TABLE IF NOT EXISTS saas_business.storefronts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL UNIQUE REFERENCES saas_ugc.ugc_workspaces(id) ON DELETE CASCADE,
  slug text NOT NULL UNIQUE CHECK (slug = lower(slug) AND slug ~ '^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$'),
  name text NOT NULL DEFAULT '' CHECK (length(btrim(name)) BETWEEN 2 AND 160),
  headline text NOT NULL DEFAULT '' CHECK (length(headline) <= 160),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
  logo_path text CHECK (logo_path IS NULL OR length(logo_path) <= 500),
  banner_path text CHECK (banner_path IS NULL OR length(banner_path) <= 500),
  contact_email text NOT NULL DEFAULT '' CHECK (length(contact_email) <= 200),
  contact_phone text NOT NULL DEFAULT '' CHECK (length(contact_phone) <= 60),
  colors jsonb NOT NULL DEFAULT '{"primary":"#8b2bff","accent":"#ffffff"}'::jsonb
    CHECK (jsonb_typeof(colors) = 'object'),
  presentation jsonb NOT NULL DEFAULT '{"currency":"XOF"}'::jsonb
    CHECK (jsonb_typeof(presentation) = 'object'),
  published boolean NOT NULL DEFAULT false,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS saas_business.storefront_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  storefront_id uuid NOT NULL REFERENCES saas_business.storefronts(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 200),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
  price_xof numeric(14,2) CHECK (price_xof IS NULL OR (price_xof >= 0 AND price_xof <= 1000000000000)),
  category text NOT NULL DEFAULT '' CHECK (length(category) <= 100),
  image_paths text[] NOT NULL DEFAULT '{}' CHECK (cardinality(image_paths) <= 10),
  status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden')),
  availability text NOT NULL DEFAULT 'available' CHECK (availability IN ('available', 'unavailable')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS storefront_products_storefront_status_idx
  ON saas_business.storefront_products(storefront_id, status);

CREATE TABLE IF NOT EXISTS saas_business.storefront_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES saas_ugc.ugc_workspaces(id) ON DELETE CASCADE,
  storefront_id uuid NOT NULL REFERENCES saas_business.storefronts(id) ON DELETE CASCADE,
  number text NOT NULL UNIQUE CHECK (number ~ '^CMD-[0-9]{4}-[0-9]{6}$'),
  status text NOT NULL DEFAULT 'nouvelle'
    CHECK (status IN ('nouvelle','confirmee','en_preparation','expediee','livree','annulee')),
  customer_name text NOT NULL CHECK (length(btrim(customer_name)) BETWEEN 2 AND 200),
  customer_email text NOT NULL DEFAULT '' CHECK (length(customer_email) <= 200),
  customer_phone text NOT NULL DEFAULT '' CHECK (length(customer_phone) <= 60),
  customer_address text NOT NULL DEFAULT '' CHECK (length(customer_address) <= 500),
  customer_note text NOT NULL DEFAULT '' CHECK (length(customer_note) <= 2000),
  items jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(items) = 'array'),
  total_xof numeric(14,2) CHECK (total_xof IS NULL OR (total_xof >= 0 AND total_xof <= 1000000000000)),
  currency text NOT NULL DEFAULT 'XOF'
    CHECK (currency IN ('XOF','EUR','USD','GNF','KES','CDF','MAD','ZAR')),
  created_via text NOT NULL DEFAULT 'public_checkout'
    CHECK (created_via IN ('public_checkout','owner_manual')),
  idempotency_key text CHECK (idempotency_key IS NULL OR length(idempotency_key) BETWEEN 8 AND 64),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS storefront_orders_storefront_idx
  ON saas_business.storefront_orders(storefront_id, created_at DESC);
CREATE INDEX IF NOT EXISTS storefront_orders_workspace_idx
  ON saas_business.storefront_orders(workspace_id, created_at DESC);
-- Déduplication des commandes publiques : une clé d'idempotence donnée
-- (générée par le client pour un panier donné) ne produit qu'une commande.
-- Unique partiel : les lignes sans clé (owner_manual) restent multiples.
CREATE UNIQUE INDEX IF NOT EXISTS storefront_orders_idempotency_uidx
  ON saas_business.storefront_orders(storefront_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS saas_business.storefront_order_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES saas_business.storefront_orders(id) ON DELETE CASCADE,
  status text NOT NULL
    CHECK (status IN ('nouvelle','confirmee','en_preparation','expediee','livree','annulee')),
  note text CHECK (note IS NULL OR length(note) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS storefront_order_status_history_order_idx
  ON saas_business.storefront_order_status_history(order_id, created_at);

-- updated_at
CREATE TRIGGER storefronts_touch BEFORE UPDATE ON saas_business.storefronts
  FOR EACH ROW EXECUTE FUNCTION saas_business.touch_updated_at();
CREATE TRIGGER storefront_products_touch BEFORE UPDATE ON saas_business.storefront_products
  FOR EACH ROW EXECUTE FUNCTION saas_business.touch_updated_at();
CREATE TRIGGER storefront_orders_touch BEFORE UPDATE ON saas_business.storefront_orders
  FOR EACH ROW EXECUTE FUNCTION saas_business.touch_updated_at();

-- ---------- 2) Sécurité / RLS -------------------------------------------------

ALTER TABLE saas_business.storefronts ENABLE ROW LEVEL SECURITY;
ALTER TABLE saas_business.storefronts FORCE ROW LEVEL SECURITY;
ALTER TABLE saas_business.storefront_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE saas_business.storefront_products FORCE ROW LEVEL SECURITY;
ALTER TABLE saas_business.storefront_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE saas_business.storefront_orders FORCE ROW LEVEL SECURITY;
ALTER TABLE saas_business.storefront_order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE saas_business.storefront_order_status_history FORCE ROW LEVEL SECURITY;

-- L'accès passe par les fonctions SECURITY DEFINER ci-dessous (qui contrôlent
-- bg_assert_workspace_access) : mêmes règles que module_records.
CREATE POLICY storefronts_owner ON saas_business.storefronts
  TO bg_owner USING (true) WITH CHECK (true);
CREATE POLICY storefront_products_owner ON saas_business.storefront_products
  TO bg_owner USING (true) WITH CHECK (true);
CREATE POLICY storefront_orders_owner ON saas_business.storefront_orders
  TO bg_owner USING (true) WITH CHECK (true);
CREATE POLICY storefront_order_history_owner ON saas_business.storefront_order_status_history
  TO bg_owner USING (true) WITH CHECK (true);

REVOKE ALL ON saas_business.storefronts FROM PUBLIC, anon, authenticated, service_role, bg_edge, bg_billing_worker, bg_erasure;
REVOKE ALL ON saas_business.storefront_products FROM PUBLIC, anon, authenticated, service_role, bg_edge, bg_billing_worker, bg_erasure;
REVOKE ALL ON saas_business.storefront_orders FROM PUBLIC, anon, authenticated, service_role, bg_edge, bg_billing_worker, bg_erasure;
REVOKE ALL ON saas_business.storefront_order_status_history FROM PUBLIC, anon, authenticated, service_role, bg_edge, bg_billing_worker, bg_erasure;

-- ---------- 3) Fonctions publiques ---------------------------------------------
-- Aucun paramètre de périmètre ne vient du client : seul le slug est résolu,
-- côté serveur, et seules les données PUBLIQUES (produits visibles) sont
-- renvoyées. La décision « publiée/dépubliée » est vérifiée ICI, pas côté
-- client.

CREATE OR REPLACE FUNCTION saas_business.storefront_public_get(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, saas_business AS $$
DECLARE
  v_slug text := lower(btrim(p_slug));
  v_store record;
  v_products jsonb;
  v_categories jsonb;
  v_published_at timestamptz;
BEGIN
  IF v_slug IS NULL OR v_slug !~ '^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$' THEN
    RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = '22023';
  END IF;
  SELECT s.id, s.slug, s.name, s.headline, s.description, s.logo_path, s.banner_path,
         s.contact_email, s.contact_phone, s.colors, s.presentation, s.published, s.published_at
    INTO v_store
    FROM saas_business.storefronts s
    WHERE s.slug = v_slug
    LIMIT 1;
  IF v_store.id IS NULL OR v_store.published IS NOT TRUE THEN
    -- Même réponse, même message : pas de fuite d'existence.
    RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = '22023';
  END IF;

  SELECT jsonb_agg(item) INTO v_products FROM (
    SELECT jsonb_build_object(
      'id', p.id::text,
      'name', p.name,
      'description', p.description,
      'price', p.price_xof,
      'category', p.category,
      'images', p.image_paths,
      'availability', p.availability
    ) AS item
    FROM (
      SELECT * FROM saas_business.storefront_products
      WHERE storefront_id = v_store.id AND status = 'visible'
      ORDER BY created_at ASC
      LIMIT 100
    ) p
  ) t;
  SELECT jsonb_agg(DISTINCT p.category) INTO v_categories
  FROM saas_business.storefront_products p
  WHERE p.storefront_id = v_store.id AND p.status = 'visible' AND p.category <> '';

  RETURN jsonb_build_object(
    'store', jsonb_build_object(
      'name', v_store.name,
      'headline', v_store.headline,
      'description', v_store.description,
      'logoPath', v_store.logo_path,
      'bannerPath', v_store.banner_path,
      'contactEmail', v_store.contact_email,
      'contactPhone', v_store.contact_phone,
      'colors', v_store.colors,
      'presentation', v_store.presentation,
      'publishedAt', v_store.published_at,
      'categories', COALESCE(v_categories, '[]'::jsonb),
      'productCount', (SELECT count(*) FROM saas_business.storefront_products
                       WHERE storefront_id = v_store.id AND status = 'visible')
    ),
    'products', COALESCE(v_products, '[]'::jsonb)
  );
END $$;

-- Création d'une commande publique. La validation est TOUTE côté serveur :
-- slug résolu, état de publication vérifié, quantités bornées, produits
-- résolus et prix recalculés depuis la base — zéro valeur client n'est faite
-- confiance (ni prix, ni total, ni numéro).
-- Ancienne signature à 3 paramètres (avant l'ajout de la clé d'idempotence) :
-- on la supprime explicitement pour éviter deux versions ambiguës.
DROP FUNCTION IF EXISTS saas_business.storefront_public_create_order(text, jsonb, jsonb);

CREATE OR REPLACE FUNCTION saas_business.storefront_public_create_order(p_slug text, p_customer jsonb, p_lines jsonb, p_idempotency_key text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, saas_business AS $$
DECLARE
  v_slug text := lower(btrim(p_slug));
  v_store record;
  v_customer jsonb;
  v_customer_name text;
  v_customer_email text;
  v_customer_phone text;
  v_customer_address text;
  v_customer_note text;
  v_lines jsonb;
  v_line jsonb;
  v_product record;
  v_order_id uuid;
  v_number text;
  v_total numeric(14,2) := 0;
  v_items jsonb := '[]'::jsonb;
  v_line_count integer;
  v_count bigint;
  v_seen_products text[] := '{}';
  v_existing record;
  v_key text := NULLIF(btrim(COALESCE(p_idempotency_key, '')), '');
BEGIN
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_LINES' USING ERRCODE = '22023';
  END IF;
  v_line_count := jsonb_array_length(p_lines);
  IF v_line_count < 1 OR v_line_count > 20 THEN
    RAISE EXCEPTION 'INVALID_LINES' USING ERRCODE = '22023';
  END IF;

  -- Clé d'idempotence : format strict, optionnelle mais BORNÉE.
  IF v_key IS NOT NULL AND v_key !~ '^[A-Za-z0-9-]{8,64}$' THEN
    RAISE EXCEPTION 'INVALID_IDEMPOTENCY_KEY' USING ERRCODE = '22023';
  END IF;

  -- Doublon de lignes : un même produit ne peut pas apparaître deux fois
  -- dans une commande (la consolidation est un oubli de client, pas une
  -- feature). On refuse pour que le client corrige sa requête.
  SELECT COALESCE(array_agg(lower((l ->> 'productId'))), '{}'::text[]) INTO v_seen_products
  FROM jsonb_array_elements(p_lines) AS l;
  IF (SELECT count(*) FROM unnest(v_seen_products) AS p GROUP BY p HAVING count(*) > 1) > 0 THEN
    RAISE EXCEPTION 'INVALID_LINES' USING ERRCODE = '22023';
  END IF;

  IF p_customer IS NULL OR jsonb_typeof(p_customer) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_CUSTOMER' USING ERRCODE = '22023';
  END IF;
  v_customer := p_customer;
  v_customer_name := btrim(COALESCE(v_customer ->> 'name', ''));
  v_customer_email := btrim(COALESCE(v_customer ->> 'email', ''));
  v_customer_phone := btrim(COALESCE(v_customer ->> 'phone', ''));
  v_customer_address := btrim(COALESCE(v_customer ->> 'address', ''));
  v_customer_note := btrim(COALESCE(v_customer ->> 'note', ''));
  IF length(v_customer_name) < 2 OR length(v_customer_name) > 200 THEN
    RAISE EXCEPTION 'INVALID_CUSTOMER_NAME' USING ERRCODE = '22023';
  END IF;
  IF length(v_customer_email) > 200 OR (v_customer_email <> '' AND v_customer_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') THEN
    RAISE EXCEPTION 'INVALID_CUSTOMER_EMAIL' USING ERRCODE = '22023';
  END IF;
  IF length(v_customer_phone) > 60 OR length(v_customer_address) > 500 OR length(v_customer_note) > 2000 THEN
    RAISE EXCEPTION 'INVALID_CUSTOMER' USING ERRCODE = '22023';
  END IF;

  IF v_slug IS NULL OR v_slug !~ '^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$' THEN
    RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = '22023';
  END IF;
  SELECT s.* INTO v_store
  FROM saas_business.storefronts s
  WHERE s.slug = v_slug
  LIMIT 1;
  IF v_store.id IS NULL OR v_store.published IS NOT TRUE THEN
    RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = '22023';
  END IF;

  -- Déduplication par clé : une clé d'idempotence revient à la commande
  -- déjà créée (même boutique, même panier). On renvoie la commande existante
  -- honnêtement, sans réimporter la commande.
  IF v_key IS NOT NULL THEN
    SELECT o.id, o.number, o.total_xof, o.currency, o.status, o.created_at
      INTO v_existing
    FROM saas_business.storefront_orders o
    WHERE o.storefront_id = v_store.id AND o.idempotency_key = v_key
    LIMIT 1;
    IF v_existing.id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'number', v_existing.number,
        'total', v_existing.total_xof,
        'currency', v_existing.currency,
        'status', v_existing.status,
        'createdAt', v_existing.created_at,
        'idempotent', true
      );
    END IF;
  END IF;

  -- Résolution des produits + recalcul serveur.
  FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines)
  LOOP
    IF (v_line ->> 'productId') IS NULL OR (v_line ->> 'quantity') IS NULL
       OR (v_line ->> 'productId') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       OR (v_line ->> 'quantity') !~ '^[0-9]{1,3}$' THEN
      RAISE EXCEPTION 'INVALID_LINES' USING ERRCODE = '22023';
    END IF;
    v_product := NULL;
    SELECT p.* INTO v_product
    FROM saas_business.storefront_products p
    WHERE p.id = (v_line ->> 'productId')::uuid
      AND p.storefront_id = v_store.id
      AND p.status = 'visible';
    IF v_product.id IS NULL THEN
      RAISE EXCEPTION 'PRODUCT_NOT_AVAILABLE' USING ERRCODE = '22023';
    END IF;
    IF v_product.availability <> 'available' THEN
      RAISE EXCEPTION 'PRODUCT_UNAVAILABLE' USING ERRCODE = '22023';
    END IF;
    IF v_product.price_xof IS NULL THEN
      RAISE EXCEPTION 'PRODUCT_NOT_ORDERABLE' USING ERRCODE = '22023';
    END IF;
    DECLARE
      v_qty integer := (v_line ->> 'quantity')::integer;
      v_unit numeric(14,2) := v_product.price_xof;
    BEGIN
      IF v_qty IS NULL OR v_qty < 1 OR v_qty > 99 THEN
        RAISE EXCEPTION 'INVALID_QUANTITY' USING ERRCODE = '22023';
      END IF;
      v_total := v_total + v_unit * v_qty;
      v_items := v_items || jsonb_build_object(
        'productId', v_product.id::text,
        'name', v_product.name,
        'quantity', v_qty,
        'unitPrice', v_unit,
        'subtotal', v_unit * v_qty
      );
    END;
  END LOOP;

  -- Numéro stable : séquentiel par boutique, sous verrou transactionnel.
  PERFORM pg_advisory_xact_lock(hashtextextended('storefront:order:' || v_store.id::text, 0));
  SELECT count(*) + 1 INTO v_count FROM saas_business.storefront_orders
    WHERE storefront_id = v_store.id;
  v_number := format('CMD-%s-%s', extract(year FROM now())::integer, lpad(v_count::text, 6, '0'));
  -- Backstop : si le numéro existe déjà (deux premières créations concurrentes
  -- invisibles au verrou) : incrément de sécurité.
  WHILE EXISTS (SELECT 1 FROM saas_business.storefront_orders WHERE number = v_number) LOOP
    v_count := v_count + 1;
    v_number := format('CMD-%s-%s', extract(year FROM now())::integer, lpad(v_count::text, 6, '0'));
  END LOOP;

  BEGIN
    INSERT INTO saas_business.storefront_orders (
      workspace_id, storefront_id, number, status,
      customer_name, customer_email, customer_phone, customer_address, customer_note,
      items, total_xof, currency, created_via, idempotency_key
    )
    VALUES (
      v_store.workspace_id, v_store.id, v_number, 'nouvelle',
      v_customer_name, v_customer_email, v_customer_phone, v_customer_address, v_customer_note,
      v_items, v_total, COALESCE(NULLIF(v_store.presentation ->> 'currency', ''), 'XOF'), 'public_checkout',
      v_key
    )
    RETURNING id INTO v_order_id;
  EXCEPTION
    WHEN unique_violation THEN
      -- Concurrence de la clé d'idempotence : la commande existe déjà.
      -- On la retrouve et on la renvoie telle quelle.
      SELECT o.id, o.number, o.total_xof, o.currency, o.status, o.created_at
        INTO v_existing
      FROM saas_business.storefront_orders o
      WHERE o.storefront_id = v_store.id AND o.idempotency_key = v_key
      LIMIT 1;
      IF v_existing.id IS NULL THEN
        RAISE; -- violation d'unicité étrangère : on échoue honnêtement.
      END IF;
      RETURN jsonb_build_object(
        'number', v_existing.number,
        'total', v_existing.total_xof,
        'currency', v_existing.currency,
        'status', v_existing.status,
        'createdAt', v_existing.created_at,
        'idempotent', true
      );
  END;

  INSERT INTO saas_business.storefront_order_status_history (order_id, status, note)
  VALUES (v_order_id, 'nouvelle', NULL);

  RETURN jsonb_build_object(
    'number', v_number,
    'total', v_total,
    'currency', COALESCE(NULLIF(v_store.presentation ->> 'currency', ''), 'XOF'),
    'status', 'nouvelle',
    'createdAt', now()
  );
END $$;

-- ---------- 4) Fonctions owner ------------------------------------------------

-- Identité complète d'une entreprise. Aucun paramètre de périmètre côté
-- client : p_user_id + p_workspace_id (vérifiés), tout le reste est lu.
CREATE OR REPLACE FUNCTION saas_business.storefront_owner_get(p_user_id uuid, p_workspace_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, saas_business AS $$
DECLARE
  v_store record;
  v_products jsonb;
  v_order_count bigint;
BEGIN
  IF p_user_id IS NULL OR p_workspace_id IS NULL THEN RAISE EXCEPTION 'user id required'; END IF;
  PERFORM saas_business.bg_assert_workspace_access(p_user_id, p_workspace_id);

  SELECT s.* INTO v_store
  FROM saas_business.storefronts s
  WHERE s.workspace_id = p_workspace_id
  LIMIT 1;

  IF v_store.id IS NULL THEN
    RETURN jsonb_build_object('storefront', NULL, 'products', '[]'::jsonb, 'orders', '[]'::jsonb, 'orderCount', 0);
  END IF;

  SELECT COALESCE(jsonb_agg(item ORDER BY created_at ASC), '[]'::jsonb) INTO v_products FROM (
    SELECT jsonb_build_object(
      'id', p.id::text, 'name', p.name, 'description', p.description,
      'price', p.price_xof, 'category', p.category, 'images', p.image_paths,
      'status', p.status, 'availability', p.availability,
      'createdAt', p.created_at, 'updatedAt', p.updated_at
    ) AS item, p.created_at
    FROM saas_business.storefront_products p
    WHERE p.storefront_id = v_store.id
  ) t;

  SELECT count(*) INTO v_order_count FROM saas_business.storefront_orders o
    WHERE o.storefront_id = v_store.id;

  RETURN jsonb_build_object(
    'storefront', jsonb_build_object(
      'id', v_store.id::text,
      'slug', v_store.slug,
      'name', v_store.name,
      'headline', v_store.headline,
      'description', v_store.description,
      'logoPath', v_store.logo_path,
      'bannerPath', v_store.banner_path,
      'contactEmail', v_store.contact_email,
      'contactPhone', v_store.contact_phone,
      'colors', v_store.colors,
      'presentation', v_store.presentation,
      'published', v_store.published,
      'publishedAt', v_store.published_at,
      'createdAt', v_store.created_at,
      'updatedAt', v_store.updated_at
    ),
    'products', v_products,
    'orderCount', v_order_count,
    'newOrders', (SELECT count(*) FROM saas_business.storefront_orders o
                  WHERE o.storefront_id = v_store.id AND o.status = 'nouvelle')
  );
END $$;

-- Création ou mise à jour de l'identité. Le slug est obligatoire et unique :
-- changer le slug change l'URL stable (c'est connu et assumé ici).
-- La publication n'est PAS modifiée ici : seuls les appels explicites
-- publish/unpublish pilotent l'état public.
CREATE OR REPLACE FUNCTION saas_business.storefront_owner_identity_save(
  p_user_id uuid, p_workspace_id uuid, p_data jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, saas_business AS $$
DECLARE
  v_slug text;
  v_name text;
  v_headline text;
  v_description text;
  v_contact_email text;
  v_contact_phone text;
  v_colors jsonb;
  v_presentation jsonb;
  v_logo_path text;
  v_banner_path text;
  v_id uuid;
  v_store record;
BEGIN
  IF p_user_id IS NULL OR p_workspace_id IS NULL THEN RAISE EXCEPTION 'user id required'; END IF;
  PERFORM saas_business.bg_assert_workspace_access(p_user_id, p_workspace_id);
  IF p_data IS NULL OR jsonb_typeof(p_data) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE = '22023';
  END IF;

  v_slug := lower(btrim(COALESCE(p_data ->> 'slug', '')));
  IF v_slug !~ '^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$' THEN
    RAISE EXCEPTION 'INVALID_SLUG' USING ERRCODE = '22023';
  END IF;

  v_name := btrim(COALESCE(p_data ->> 'name', ''));
  IF length(v_name) < 2 OR length(v_name) > 160 THEN
    RAISE EXCEPTION 'INVALID_NAME' USING ERRCODE = '22023';
  END IF;

  v_headline := left(btrim(COALESCE(p_data ->> 'headline', '')), 160);
  v_description := left(btrim(COALESCE(p_data ->> 'description', '')), 2000);
  v_contact_email := lower(left(btrim(COALESCE(p_data ->> 'contactEmail', '')), 200));
  v_contact_phone := left(btrim(COALESCE(p_data ->> 'contactPhone', '')), 60);
  v_logo_path := NULLIF(left(btrim(COALESCE(p_data ->> 'logoPath', '')), 500), '');
  v_banner_path := NULLIF(left(btrim(COALESCE(p_data ->> 'bannerPath', '')), 500), '');

  -- Couleurs : on ne persiste que ce qui passe la forme attendue.
  v_colors := COALESCE(p_data -> 'colors', '{"primary":"#8b2bff","accent":"#ffffff"}'::jsonb);
  IF jsonb_typeof(v_colors) <> 'object'
     OR (v_colors ? 'primary' AND (v_colors ->> 'primary') !~ '^#[0-9a-fA-F]{6}$')
     OR (v_colors ? 'accent' AND (v_colors ->> 'accent') !~ '^#[0-9a-fA-F]{6}$') THEN
    RAISE EXCEPTION 'INVALID_COLORS' USING ERRCODE = '22023';
  END IF;
  -- Présentation : seules les pièces utiles sont acceptées. La devise doit
  -- appartenir à l'énumération des commandes : une devise hors énumération
  -- ferait échouer la création de commande publique (CHECK) avec une erreur
  -- incohérente. On la refuse ICI, avec une erreur claire.
  v_presentation := jsonb_build_object(
    'currency', upper(COALESCE(NULLIF(btrim(COALESCE(p_data -> 'presentation' ->> 'currency', '')), ''), 'XOF'))
  );
  IF COALESCE(v_presentation ->> 'currency', 'XOF') NOT IN ('XOF','EUR','USD','GNF','KES','CDF','MAD','ZAR') THEN
    RAISE EXCEPTION 'INVALID_PRESENTATION' USING ERRCODE = '22023';
  END IF;

  -- Unique global du slug : on renvoie une erreur claire plutôt que 23505.
  IF EXISTS (SELECT 1 FROM saas_business.storefronts s WHERE s.slug = v_slug
             AND s.workspace_id <> p_workspace_id) THEN
    RAISE EXCEPTION 'SLUG_TAKEN' USING ERRCODE = '23505';
  END IF;

  INSERT INTO saas_business.storefronts (
    workspace_id, slug, name, headline, description, logo_path, banner_path,
    contact_email, contact_phone, colors, presentation, published, published_at
  ) VALUES (
    p_workspace_id, v_slug, v_name, v_headline, v_description, v_logo_path, v_banner_path,
    v_contact_email, v_contact_phone, v_colors, v_presentation, false, NULL
  )
  ON CONFLICT (workspace_id) DO UPDATE SET
    slug = EXCLUDED.slug,
    name = EXCLUDED.name,
    headline = EXCLUDED.headline,
    description = EXCLUDED.description,
    logo_path = EXCLUDED.logo_path,
    banner_path = EXCLUDED.banner_path,
    contact_email = EXCLUDED.contact_email,
    contact_phone = EXCLUDED.contact_phone,
    colors = EXCLUDED.colors,
    presentation = EXCLUDED.presentation
  RETURNING id INTO v_id;

  -- Publication : conservée, jamais modifiée ici.
  SELECT s.* INTO v_store FROM saas_business.storefronts s WHERE s.id = v_id;

  RETURN jsonb_build_object(
    'storefront', jsonb_build_object(
      'id', v_store.id::text,
      'slug', v_store.slug,
      'name', v_store.name,
      'headline', v_store.headline,
      'description', v_store.description,
      'logoPath', v_store.logo_path,
      'bannerPath', v_store.banner_path,
      'contactEmail', v_store.contact_email,
      'contactPhone', v_store.contact_phone,
      'colors', v_store.colors,
      'presentation', v_store.presentation,
      'published', v_store.published,
      'publishedAt', v_store.published_at,
      'createdAt', v_store.created_at,
      'updatedAt', v_store.updated_at
    )
  );
END $$;

-- Publication / dépublication : la publication pilote le 404 public.
CREATE OR REPLACE FUNCTION saas_business.storefront_owner_publish(
  p_user_id uuid, p_workspace_id uuid, p_published boolean
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, saas_business AS $$
DECLARE
  v_id uuid;
  v_now timestamptz := now();
  v_stored_at timestamptz;
BEGIN
  IF p_user_id IS NULL OR p_workspace_id IS NULL THEN RAISE EXCEPTION 'user id required'; END IF;
  PERFORM saas_business.bg_assert_workspace_access(p_user_id, p_workspace_id);
  SELECT s.id INTO v_id FROM saas_business.storefronts s WHERE s.workspace_id = p_workspace_id LIMIT 1;
  IF v_id IS NULL THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = '22023'; END IF;

  UPDATE saas_business.storefronts s SET
    published = p_published,
    published_at = CASE WHEN p_published THEN v_now ELSE published_at END,
    updated_at = v_now
  WHERE s.id = v_id;

  -- published_at reste conservé après dépublication : il désigne la date
  -- de la dernière publication, affichée honnêtement côté owner.
  SELECT published_at INTO v_stored_at FROM saas_business.storefronts s WHERE s.id = v_id;
  RETURN jsonb_build_object('published', p_published, 'publishedAt', v_stored_at);
END $$;

-- ---------- 5) Produits -------------------------------------------------------

CREATE OR REPLACE FUNCTION saas_business.storefront_owner_product_save(
  p_user_id uuid, p_workspace_id uuid, p_data jsonb, p_product_id uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, saas_business AS $$
DECLARE
  v_store record;
  v_product_id uuid := p_product_id;
  v_name text;
  v_description text;
  v_price numeric(14,2);
  v_category text;
  v_images text[];
  v_status text;
  v_availability text;
  v_row record;
  v_count integer;
  v_image text;
BEGIN
  IF p_user_id IS NULL OR p_workspace_id IS NULL THEN RAISE EXCEPTION 'user id required'; END IF;
  PERFORM saas_business.bg_assert_workspace_access(p_user_id, p_workspace_id);
  IF p_data IS NULL OR jsonb_typeof(p_data) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE = '22023';
  END IF;

  SELECT s.id, s.workspace_id INTO v_store
  FROM saas_business.storefronts s WHERE s.workspace_id = p_workspace_id LIMIT 1;
  IF v_store.id IS NULL THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = '22023'; END IF;

  v_name := btrim(COALESCE(p_data ->> 'name', ''));
  v_description := btrim(COALESCE(p_data ->> 'description', ''));
  v_category := btrim(COALESCE(p_data ->> 'category', ''));
  v_status := COALESCE(p_data ->> 'status', 'visible');
  v_availability := COALESCE(p_data ->> 'availability', 'available');

  IF length(v_name) < 2 OR length(v_name) > 200 THEN
    RAISE EXCEPTION 'INVALID_PRODUCT_NAME' USING ERRCODE = '22023';
  END IF;
  IF length(v_description) > 2000 OR length(v_category) > 100 THEN
    RAISE EXCEPTION 'INVALID_PRODUCT' USING ERRCODE = '22023';
  END IF;
  IF v_status NOT IN ('visible','hidden') THEN RAISE EXCEPTION 'INVALID_STATUS' USING ERRCODE = '22023'; END IF;
  IF v_availability NOT IN ('available','unavailable') THEN RAISE EXCEPTION 'INVALID_AVAILABILITY' USING ERRCODE = '22023'; END IF;

  IF p_data ? 'price' AND p_data -> 'price' IS NOT NULL THEN
    v_price := (p_data ->> 'price')::numeric(14,2);
    IF v_price IS NULL OR v_price < 0 OR v_price > 1000000000000 THEN
      RAISE EXCEPTION 'INVALID_PRICE' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_price := NULL;
  END IF;

  IF p_data ? 'images' AND jsonb_typeof(p_data -> 'images') = 'array' THEN
    SELECT count(*) INTO v_count FROM jsonb_array_elements_text(p_data -> 'images') AS elem;
    IF v_count > 10 THEN
      RAISE EXCEPTION 'INVALID_IMAGES' USING ERRCODE = '22023';
    END IF;
    SELECT COALESCE(array_agg(elem), '{}'::text[]) INTO v_images
    FROM jsonb_array_elements_text(p_data -> 'images') AS elem;
    FOREACH v_image IN ARRAY COALESCE(v_images, '{}'::text[]) LOOP
      IF length(v_image) > 500 OR v_image !~ '^[A-Za-z0-9._/-]+$' THEN
        RAISE EXCEPTION 'INVALID_IMAGES' USING ERRCODE = '22023';
      END IF;
    END LOOP;
  ELSE
    v_images := '{}'::text[];
  END IF;

  IF v_product_id IS NULL THEN
    INSERT INTO saas_business.storefront_products (
      storefront_id, name, description, price_xof, category, image_paths, status, availability
    ) VALUES (v_store.id, v_name, v_description, v_price, v_category, v_images, v_status, v_availability)
    RETURNING * INTO v_row;
    v_product_id := v_row.id;
  ELSE
    UPDATE saas_business.storefront_products s SET
      name = v_name, description = v_description, price_xof = v_price, category = v_category,
      image_paths = v_images, status = v_status, availability = v_availability
    WHERE s.id = v_product_id AND s.storefront_id = v_store.id
    RETURNING * INTO v_row;
    IF v_row.id IS NULL THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = '22023'; END IF;
  END IF;

  RETURN jsonb_build_object(
    'product', jsonb_build_object(
      'id', v_row.id::text, 'name', v_row.name, 'description', v_row.description,
      'price', v_row.price_xof, 'category', v_row.category, 'images', v_row.image_paths,
      'status', v_row.status, 'availability', v_row.availability,
      'createdAt', v_row.created_at, 'updatedAt', v_row.updated_at
    )
  );
END $$;

CREATE OR REPLACE FUNCTION saas_business.storefront_owner_product_delete(
  p_user_id uuid, p_workspace_id uuid, p_product_id uuid
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, saas_business AS $$
DECLARE
  v_count integer;
BEGIN
  IF p_user_id IS NULL OR p_workspace_id IS NULL THEN RAISE EXCEPTION 'user id required'; END IF;
  PERFORM saas_business.bg_assert_workspace_access(p_user_id, p_workspace_id);
  DELETE FROM saas_business.storefront_products p
  WHERE p.id = p_product_id
    AND p.storefront_id IN (SELECT s.id FROM saas_business.storefronts s WHERE s.workspace_id = p_workspace_id);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count > 0;
END $$;

-- ---------- 6) Commandes (owner) ---------------------------------------------

CREATE OR REPLACE FUNCTION saas_business.storefront_owner_orders_list(
  p_user_id uuid, p_workspace_id uuid, p_limit integer DEFAULT 100
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, saas_business AS $$
DECLARE
  v_limit integer := COALESCE(p_limit, 100);
  v_orders jsonb;
BEGIN
  IF p_user_id IS NULL OR p_workspace_id IS NULL THEN RAISE EXCEPTION 'user id required'; END IF;
  PERFORM saas_business.bg_assert_workspace_access(p_user_id, p_workspace_id);
  IF v_limit < 1 THEN v_limit := 100; END IF;
  IF v_limit > 200 THEN v_limit := 200; END IF;

  SELECT COALESCE(jsonb_agg(item ORDER BY created_at DESC), '[]'::jsonb) INTO v_orders FROM (
    SELECT jsonb_build_object(
      'id', o.id::text,
      'number', o.number,
      'status', o.status,
      'customerName', o.customer_name,
      'customerEmail', o.customer_email,
      'customerPhone', o.customer_phone,
      'customerAddress', o.customer_address,
      'customerNote', o.customer_note,
      'total', o.total_xof,
      'currency', o.currency,
      'lineCount', jsonb_array_length(o.items),
      'createdVia', o.created_via,
      'createdAt', o.created_at,
      'updatedAt', o.updated_at
    ) AS item, o.created_at
    FROM (
      SELECT * FROM saas_business.storefront_orders
      WHERE workspace_id = p_workspace_id
      ORDER BY created_at DESC
      LIMIT v_limit
    ) o
  ) t;
  RETURN jsonb_build_object('orders', v_orders);
END $$;

CREATE OR REPLACE FUNCTION saas_business.storefront_owner_order_get(p_user_id uuid, p_workspace_id uuid, p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, saas_business AS $$
DECLARE
  v_order record;
  v_history jsonb;
BEGIN
  IF p_user_id IS NULL OR p_workspace_id IS NULL THEN RAISE EXCEPTION 'user id required'; END IF;
  PERFORM saas_business.bg_assert_workspace_access(p_user_id, p_workspace_id);

  SELECT o.* INTO v_order FROM saas_business.storefront_orders o
  WHERE o.id = p_order_id AND o.workspace_id = p_workspace_id LIMIT 1;
  IF v_order.id IS NULL THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = '22023'; END IF;

  SELECT COALESCE(jsonb_agg(item ORDER BY created_at ASC), '[]'::jsonb) INTO v_history FROM (
    SELECT jsonb_build_object(
      'id', h.id::text, 'status', h.status, 'note', h.note, 'createdAt', h.created_at
    ) AS item, h.created_at
    FROM saas_business.storefront_order_status_history h
    WHERE h.order_id = v_order.id
  ) t;

  RETURN jsonb_build_object(
    'order', jsonb_build_object(
      'id', v_order.id::text,
      'number', v_order.number,
      'status', v_order.status,
      'customerName', v_order.customer_name,
      'customerEmail', v_order.customer_email,
      'customerPhone', v_order.customer_phone,
      'customerAddress', v_order.customer_address,
      'customerNote', v_order.customer_note,
      'items', v_order.items,
      'total', v_order.total_xof,
      'currency', v_order.currency,
      'lineCount', jsonb_array_length(v_order.items),
      'createdVia', v_order.created_via,
      'createdAt', v_order.created_at,
      'updatedAt', v_order.updated_at
    ),
    'history', v_history
  );
END $$;

-- Changement de statut : règle stricte (aucune régression de terminal, ni de
-- retour en arrière), chaque changement inscrit la ligne d'historique.
CREATE OR REPLACE FUNCTION saas_business.storefront_owner_order_status(
  p_user_id uuid, p_workspace_id uuid, p_order_id uuid, p_status text, p_note text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, saas_business AS $$
DECLARE
  v_order record;
  v_current integer;
  v_next integer;
  v_note text;
BEGIN
  IF p_user_id IS NULL OR p_workspace_id IS NULL THEN RAISE EXCEPTION 'user id required'; END IF;
  PERFORM saas_business.bg_assert_workspace_access(p_user_id, p_workspace_id);
  IF p_status NOT IN ('nouvelle','confirmee','en_preparation','expediee','livree','annulee') THEN
    RAISE EXCEPTION 'INVALID_STATUS' USING ERRCODE = '22023';
  END IF;
  v_note := NULLIF(btrim(COALESCE(p_note, '')), '');
  IF v_note IS NOT NULL AND length(v_note) > 500 THEN
    RAISE EXCEPTION 'INVALID_NOTE' USING ERRCODE = '22023';
  END IF;

  SELECT o.* INTO v_order FROM saas_business.storefront_orders o
  WHERE o.id = p_order_id AND o.workspace_id = p_workspace_id LIMIT 1;
  IF v_order.id IS NULL THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = '22023'; END IF;

  v_current := CASE v_order.status
    WHEN 'nouvelle' THEN 1 WHEN 'confirmee' THEN 2 WHEN 'en_preparation' THEN 3
    WHEN 'expediee' THEN 4 WHEN 'livree' THEN 5 WHEN 'annulee' THEN 6 ELSE 0 END;
  v_next := CASE p_status
    WHEN 'nouvelle' THEN 1 WHEN 'confirmee' THEN 2 WHEN 'en_preparation' THEN 3
    WHEN 'expediee' THEN 4 WHEN 'livree' THEN 5 WHEN 'annulee' THEN 6 ELSE 0 END;

  -- Terminal : livree et annulee ne peuvent pas être franchies.
  IF v_current IN (5, 6) THEN
    RAISE EXCEPTION 'STATUS_FINAL' USING ERRCODE = '22023';
  END IF;
  IF v_next = v_current THEN
    RAISE EXCEPTION 'SAME_STATUS' USING ERRCODE = '22023';
  END IF;
  -- L'annulation est un saut direct (vers le terminal), pas une progression.
  IF v_next = 6 THEN
    NULL;
  ELSIF v_next < v_current THEN
    RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = '22023';
  END IF;

  UPDATE saas_business.storefront_orders o SET status = p_status WHERE o.id = v_order.id;
  INSERT INTO saas_business.storefront_order_status_history (order_id, status, note)
  VALUES (v_order.id, p_status, v_note);

  RETURN jsonb_build_object(
    'order', jsonb_build_object(
      'id', v_order.id::text,
      'number', v_order.number,
      'status', p_status,
      'total', v_order.total_xof,
      'currency', v_order.currency,
      'updatedAt', now()
    )
  );
END $$;

-- ---------- 7) Grants ----------------------------------------------------------

REVOKE ALL ON FUNCTION saas_business.storefront_public_get(text) FROM PUBLIC, anon, authenticated, service_role, bg_edge, bg_billing_worker, bg_erasure;
REVOKE ALL ON FUNCTION saas_business.storefront_public_create_order(text, jsonb, jsonb, text) FROM PUBLIC, anon, authenticated, service_role, bg_edge, bg_billing_worker, bg_erasure;
REVOKE ALL ON FUNCTION saas_business.storefront_owner_get(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role, bg_edge, bg_billing_worker, bg_erasure;
REVOKE ALL ON FUNCTION saas_business.storefront_owner_identity_save(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated, service_role, bg_edge, bg_billing_worker, bg_erasure;
REVOKE ALL ON FUNCTION saas_business.storefront_owner_publish(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated, service_role, bg_edge, bg_billing_worker, bg_erasure;
REVOKE ALL ON FUNCTION saas_business.storefront_owner_product_save(uuid, uuid, jsonb, uuid) FROM PUBLIC, anon, authenticated, service_role, bg_edge, bg_billing_worker, bg_erasure;
REVOKE ALL ON FUNCTION saas_business.storefront_owner_product_delete(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated, service_role, bg_edge, bg_billing_worker, bg_erasure;
REVOKE ALL ON FUNCTION saas_business.storefront_owner_orders_list(uuid, uuid, integer) FROM PUBLIC, anon, authenticated, service_role, bg_edge, bg_billing_worker, bg_erasure;
REVOKE ALL ON FUNCTION saas_business.storefront_owner_order_get(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated, service_role, bg_edge, bg_billing_worker, bg_erasure;
REVOKE ALL ON FUNCTION saas_business.storefront_owner_order_status(uuid, uuid, uuid, text, text) FROM PUBLIC, anon, authenticated, service_role, bg_edge, bg_billing_worker, bg_erasure;

GRANT EXECUTE ON FUNCTION saas_business.storefront_public_get(text) TO bg_edge;
GRANT EXECUTE ON FUNCTION saas_business.storefront_public_create_order(text, jsonb, jsonb, text) TO bg_edge;
GRANT EXECUTE ON FUNCTION saas_business.storefront_owner_get(uuid, uuid) TO bg_edge;
GRANT EXECUTE ON FUNCTION saas_business.storefront_owner_identity_save(uuid, uuid, jsonb) TO bg_edge;
GRANT EXECUTE ON FUNCTION saas_business.storefront_owner_publish(uuid, uuid, boolean) TO bg_edge;
GRANT EXECUTE ON FUNCTION saas_business.storefront_owner_product_save(uuid, uuid, jsonb, uuid) TO bg_edge;
GRANT EXECUTE ON FUNCTION saas_business.storefront_owner_product_delete(uuid, uuid, uuid) TO bg_edge;
GRANT EXECUTE ON FUNCTION saas_business.storefront_owner_orders_list(uuid, uuid, integer) TO bg_edge;
GRANT EXECUTE ON FUNCTION saas_business.storefront_owner_order_get(uuid, uuid, uuid) TO bg_edge;
GRANT EXECUTE ON FUNCTION saas_business.storefront_owner_order_status(uuid, uuid, uuid, text, text) TO bg_edge;

-- ---------- 8) Stockage : bucket public storefront-assets ----------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'storefront-assets',
  'storefront-assets',
  true,
  52428800, -- 50 Mio
  ARRAY['image/jpeg','image/png','image/webp','image/gif','image/avif']
)
ON CONFLICT (id) DO NOTHING;

-- Lecture publique : le bucket est public, donc les URL publiques fonctionnent
-- sans politique (même motif que le bucket public classique).
-- Écriture : membres pouvant modifier l'entreprise (chemin ${workspace_id}/…).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'storefront_assets_insert_editor'
  ) THEN
    CREATE POLICY storefront_assets_insert_editor on storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'storefront-assets'
        AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND ugc_private.can_edit_workspace(((storage.foldername(name))[1])::uuid)
      );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'storefront_assets_update_editor'
  ) THEN
    CREATE POLICY storefront_assets_update_editor on storage.objects
      FOR UPDATE TO authenticated
      USING (
        bucket_id = 'storefront-assets'
        AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND ugc_private.can_edit_workspace(((storage.foldername(name))[1])::uuid)
      )
      WITH CHECK (
        bucket_id = 'storefront-assets'
        AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND ugc_private.can_edit_workspace(((storage.foldername(name))[1])::uuid)
      );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'storefront_assets_delete_editor'
  ) THEN
    CREATE POLICY storefront_assets_delete_editor on storage.objects
      FOR DELETE TO authenticated
      USING (
        bucket_id = 'storefront-assets'
        AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND ugc_private.can_edit_workspace(((storage.foldername(name))[1])::uuid)
      );
  END IF;
END $$;
