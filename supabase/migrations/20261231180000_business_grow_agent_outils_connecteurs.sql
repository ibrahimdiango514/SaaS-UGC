-- Business Grow — Outils comptes connectés et génération Studio de l'agent.
--
-- MIGRATION ADDITIVE : republication de bg_create_tool_execution (lot 7,
-- 20261229140000) avec la seule liste fermée des outils étendue de quatre
-- propositions exécutées côté interface après validation humaine :
--   lister_connexions       (lecture seule de l'inventaire réel)
--   synchroniser_connecteur (synchronisation fournisseur réelle)
--   publier_contenu_social  (publication externe confirmée)
--   generer_video_studio    (devis réel puis génération après confirmation)
-- Signature, contrôles spécifiques et comportement inchangés par ailleurs.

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
      'handoff_ugc_brief','request_connector_read','propose_business_action',
      'lister_connexions','synchroniser_connecteur','publier_contenu_social','generer_video_studio'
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
      'ouvrir_litige','enregistrer_paiement','preparer_message'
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
