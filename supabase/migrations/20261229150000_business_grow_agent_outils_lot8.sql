-- Business Grow — Lot 8 : étendre la liste fermée des outils d'action métier
-- acceptés par bg_create_tool_execution (18 outils au lieu de 16).
-- Ajoute les outils génériques de modules (creer_enregistrement_module,
-- modifier_enregistrement_module) : accès dynamique à tout module
-- inscriptible, liste blanche revérifiée côté Edge et côté client.
--
-- MIGRATION ADDITIVE : la migration d'origine 20261126180000 est appliquée et
-- immuable ; elle valide les outils dans le corps de la fonction. Sans cette
-- republication, la base refuserait les propositions des nouveaux outils
-- (modifier_contact, enregistrer_interaction, planifier_rendez_vous,
-- creer_opportunite, modifier_tache, modifier_devis,
-- enregistrer_mouvement_stock) alors même que le socle et l'Edge les exposent.
--
-- Changement unique : la liste NOT IN ci-dessous. Signature, contrôles et
-- comportement inchangés pour les 16 outils du Lot 7.

CREATE OR REPLACE FUNCTION saas_business.bg_create_tool_execution(
  p_user_id uuid,
  p_conversation_id uuid,
  p_request_id uuid,
  p_tool_name text,
  p_risk_level text,
  p_input_args jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,saas_business AS $$
DECLARE v_id uuid; v_workspace uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('bg_mem:'||p_user_id::text,0));
  SELECT workspace_id INTO v_workspace FROM saas_business.conversations WHERE id=p_conversation_id AND user_id=p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'conversation not found'; END IF;
  PERFORM saas_business.bg_lock_workspace_access(p_user_id,v_workspace,false);

  /*
   * Liste FERMÉE : un nom d'outil inconnu est refusé, pas rangé dans un cas
   * générique. Un fournisseur IA ne doit pas pouvoir inventer un outil.
   */
  IF p_tool_name NOT IN (
      'propose_memory_save','propose_action_plan','propose_campaign_brief',
      'handoff_ugc_brief','request_connector_read','propose_business_action'
  )
    OR p_input_args IS NULL OR jsonb_typeof(p_input_args)<>'object' OR length(p_input_args::text)>12000
  THEN RAISE EXCEPTION 'invalid tool proposal'; END IF;

  /*
   * Contrôles SPÉCIFIQUES à l'action métier, faits ici et pas seulement dans le
   * handler : la fonction SQL est appelable indépendamment de l'Edge.
   */
  IF p_tool_name = 'propose_business_action' THEN
    IF COALESCE(p_input_args->>'outil','') NOT IN (
      'creer_facture','modifier_facture','creer_devis','modifier_devis','planifier_relance',
      'creer_tache','modifier_tache',
      'ajouter_contact','modifier_contact','enregistrer_interaction','planifier_rendez_vous',
      'creer_opportunite','enregistrer_mouvement_stock',
      'ouvrir_litige','enregistrer_paiement','preparer_message',
      'creer_enregistrement_module','modifier_enregistrement_module'
    ) THEN RAISE EXCEPTION 'invalid business action tool'; END IF;
    IF length(btrim(COALESCE(p_input_args->>'resume',''))) = 0 THEN
      RAISE EXCEPTION 'invalid business action summary';
    END IF;
    IF jsonb_typeof(p_input_args->'donnees') <> 'object' THEN
      RAISE EXCEPTION 'invalid business action payload';
    END IF;
    -- Une proposition ne s'exécute pas : le drapeau doit être explicitement faux.
    IF COALESCE(p_input_args->>'execute','false') <> 'false' THEN
      RAISE EXCEPTION 'business action cannot self-execute';
    END IF;
  END IF;

  IF NOT EXISTS(SELECT 1 FROM saas_business.ai_requests WHERE id=p_request_id AND user_id=p_user_id AND conversation_id=p_conversation_id) THEN RAISE EXCEPTION 'request not found'; END IF;
  INSERT INTO saas_business.tool_executions(user_id,conversation_id,request_id,tool_name,risk_level,status,input_args)
  VALUES(p_user_id,p_conversation_id,p_request_id,p_tool_name,COALESCE(NULLIF(p_risk_level,''),'write_requires_approval'),'pending_approval',p_input_args) RETURNING id INTO v_id;
  RETURN v_id;
END $$;

-- Privilèges réaffirmés (une redéfinition peut les réinitialiser).
REVOKE ALL ON FUNCTION saas_business.bg_create_tool_execution(uuid, uuid, uuid, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION saas_business.bg_create_tool_execution(uuid, uuid, uuid, text, text, jsonb) TO bg_edge;
