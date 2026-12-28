-- B3 — Cohérence des catégories bg2_* côté SQL (complète B1).
--
-- Contexte : B1 a élargi bg_module_validate, bg_journal_append et la
-- contrainte de table aux catégories bg2_*. Deux fonctions gardaient une
-- liste fermée d'anciennes catégories « growth » :
--   * bg_agent_source rejetait toute source hors de sa liste de 13 noms ;
--   * bg_business_snapshot n'incluait que ces 13 catégories dans le
--     contexte transmis à l'agent (aucune donnée des 18 fonctionnalités).
--
-- Aucune donnée n'est modifiée : seules les définitions changent.
-- bg_agent_source lit une catégorie générique validée par le même motif que
-- bg_module_validate ; bg_business_snapshot conserve les 13 clés historiques
-- et ajoute les catégories réellement présentes pour l'espace de travail.

CREATE OR REPLACE FUNCTION saas_business.bg_agent_source(p_user_id uuid, p_workspace_id uuid, p_category text, p_source_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'saas_business'
AS $function$
DECLARE v_data jsonb;
BEGIN
  IF p_workspace_id IS NULL OR p_source_id IS NULL THEN RAISE EXCEPTION 'workspace and source required'; END IF;
  PERFORM saas_business.bg_require_workspace(p_user_id,p_workspace_id,false);
  IF p_category='growth_prospect' THEN
    PERFORM saas_business.bg_require_scoped_consent(p_user_id,p_workspace_id);
    SELECT content INTO v_data FROM saas_business.workspace_memory_items WHERE id=p_source_id AND user_id=p_user_id AND workspace_id=p_workspace_id AND category=p_category;
  ELSIF p_category ~ '^(bg_module_[a-z0-9_]{2,60}|bg2_[a-z0-9_]{2,60})$' THEN
    SELECT data INTO v_data FROM saas_business.module_records WHERE id=p_source_id AND user_id=p_user_id AND workspace_id=p_workspace_id AND category=p_category;
  ELSE RAISE EXCEPTION 'invalid agent source'; END IF;
  IF v_data IS NULL OR jsonb_typeof(v_data)<>'object' THEN RAISE EXCEPTION 'agent source not found'; END IF;
  RETURN v_data;
END $function$;

CREATE OR REPLACE FUNCTION saas_business.bg_business_snapshot(p_user_id uuid, p_workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'saas_business'
AS $function$
DECLARE v_category text; v_rows jsonb; v_modules jsonb:='{}'::jsonb; v_crm jsonb:='[]'::jsonb; v_consent boolean:=false;
BEGIN
  IF p_workspace_id IS NULL THEN RAISE EXCEPTION 'workspace required'; END IF;
  PERFORM saas_business.bg_require_workspace(p_user_id,p_workspace_id,false);
  FOR v_category IN
    SELECT x.cat FROM (
      SELECT unnest(ARRAY[
        'bg_module_lead_rescue','bg_module_sales_automation','bg_module_customer_recovery','bg_module_payment_recovery',
        'bg_module_order_cart_recovery','bg_module_social_growth','bg_module_smart_inventory','bg_module_finance_intelligence',
        'bg_module_operations_manager','bg_module_customer_support_ai','bg_module_supplier_delivery','bg_module_dispute_shield','bg_module_revenue_leak'
      ]) AS cat
      UNION
      SELECT r.category FROM saas_business.module_records r
      WHERE r.user_id=p_user_id AND r.workspace_id=p_workspace_id
    ) x
    ORDER BY x.cat
  LOOP
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id',id,'data',data,'updated_at',updated_at) ORDER BY updated_at DESC,id DESC),'[]'::jsonb)
    INTO v_rows FROM (SELECT r.id,saas_business.bg_agent_projection(r.data,false) AS data,r.updated_at FROM saas_business.module_records r WHERE r.user_id=p_user_id AND r.workspace_id=p_workspace_id AND r.category=v_category ORDER BY r.updated_at DESC,r.id DESC LIMIT 500) q;
    v_modules := v_modules || jsonb_build_object(v_category,v_rows);
  END LOOP;
  v_consent := COALESCE((SELECT action='granted' FROM saas_business.workspace_memory_consent_events WHERE user_id=p_user_id AND workspace_id=p_workspace_id ORDER BY event_id DESC LIMIT 1),false);
  IF v_consent THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id',id,'data',content,'updated_at',updated_at) ORDER BY updated_at DESC,id DESC),'[]'::jsonb)
    INTO v_crm FROM (SELECT i.id,saas_business.bg_agent_projection(i.content,true) AS content,i.updated_at FROM saas_business.workspace_memory_items i WHERE i.user_id=p_user_id AND i.workspace_id=p_workspace_id AND i.category='growth_prospect' ORDER BY i.updated_at DESC,i.id DESC LIMIT 500) q;
  END IF;
  RETURN jsonb_build_object('modules',v_modules,'crm',v_crm,'crmConsent',v_consent);
END $function$;
