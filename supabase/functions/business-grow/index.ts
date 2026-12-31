import postgres from 'npm:postgres@3.4.5';
import {
  createBusinessGrowHandler,
  type BusinessGrowStore,
} from './handler.ts';
import type { AgentMemoryItem, WorkspaceCompanyContext } from './intelligence.ts';
import type { BusinessSnapshot } from './diagnostics.ts';

type Json = Record<string, unknown>;

function env(name: string): string {
  return Deno.env.get(name) ?? '';
}

const supabaseUrl = env('SUPABASE_URL');
const anonKey = env('SUPABASE_ANON_KEY') || env('SUPABASE_PUBLISHABLE_KEY');
const databaseUrl = env('BUSINESS_GROW_DATABASE_URL') || env('SUPABASE_DB_URL');

const sql = databaseUrl
  ? postgres(databaseUrl, {
      max: 1,
      idle_timeout: 20,
      connect_timeout: 10,
      ssl: 'require',
      prepare: false,
      connection: { application_name: 'reelora-business-grow-edge' },
    })
  : null;

function requiredSql() {
  if (!sql) throw new Error('Grow database connection is not configured.');
  return sql;
}

async function authUserId(authorization: string): Promise<string | null> {
  if (!supabaseUrl || !anonKey) return null;
  const result = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: authorization },
    signal: AbortSignal.timeout(10_000),
  });
  if (result.status === 401 || result.status === 403) return null;
  if (!result.ok) throw new Error('Supabase Auth request failed.');
  const user = await result.json() as Json;
  return typeof user.id === 'string' ? user.id : null;
}

/**
 * Aides de typage uniquement (aucun effet à l'exécution) :
 * `postgres` renvoie une RowList itérable là où le store expose des tableaux,
 * et `json()` attend un JSONValue plus strict que nos `Record<string, unknown>`.
 */
const asRows = (rows: unknown): unknown[] => rows as unknown[];
const asJsonValue = (value: unknown): never => value as never;

const store: BusinessGrowStore = {
  async listRecentRequests(userId, limit = 25) {
    return asRows(await requiredSql()`select * from saas_business.bg_list_recent_requests(${userId}::uuid, ${limit})`);
  },
  async listScopedRecentRequests(userId, workspaceId, limit = 25) {
    return asRows(await requiredSql()`select * from saas_business.bg_list_scoped_recent_requests(${userId}::uuid, ${workspaceId}::uuid, ${limit})`);
  },
  async getWorkspaceContext(userId, workspaceId) {
    if (!workspaceId) return null;
    const [row] = await requiredSql()`
      select saas_business.bg_get_workspace_context(${userId}::uuid, ${workspaceId}::uuid) as ctx
    `;
    return (row?.ctx as WorkspaceCompanyContext | null) ?? null;
  },
  async createToolExecution(userId, conversationId, requestId, proposal) {
    const db = requiredSql();
    const [row] = await db`
      select saas_business.bg_create_tool_execution(
        ${userId}::uuid,
        ${conversationId}::uuid,
        ${requestId}::uuid,
        ${proposal.toolName},
        ${proposal.riskLevel},
        ${db.json({ summary: proposal.summary, ...proposal.arguments })}
      ) as id
    `;
    return row.id as string;
  },
  async listToolExecutions(userId, conversationId = null) {
    return asRows(await requiredSql()`
      select * from saas_business.bg_list_tool_executions(${userId}::uuid, ${conversationId}::uuid, 30)
    `);
  },
  async resolveToolExecution(userId, executionId, decision, outputResult = {}) {
    const db = requiredSql();
    const [row] = await db`
      select saas_business.bg_resolve_tool_execution(
        ${userId}::uuid,
        ${executionId}::uuid,
        ${decision},
        ${db.json(asJsonValue(outputResult))}
      ) as resolved
    `;
    return row.resolved as {
      id: string;
      tool_name: string;
      status: string;
      input_args?: Record<string, unknown>;
      output_result?: Record<string, unknown>;
    };
  },
  /**
   * Droits Import & Connect : lus en base, jamais déduits d'un en-tête ou d'un
   * champ de la requête. Une erreur SQL remonte (⇒ 503 côté handler), on ne
   * renvoie donc jamais un « autorisé » par défaut.
   */
  async checkImportConnectAccess(userId: string) {
    // `bg_import_access` renvoie UN SEUL `jsonb` : `select *` exposerait une
    // colonne unique (la fonction elle-même), et `row.allowed` serait toujours
    // indéfini — c'est-à-dire un refus pour tout le monde, abonnés compris.
    // Le correctif est la colonne nommée, exactement comme `store-import`.
    const [row] = await requiredSql()`
      select saas_business.bg_import_access(${userId}::uuid, now()) as droits
    `;
    const droits = (row?.droits ?? {}) as Record<string, unknown>;
    if (!row) return { allowed: false, reason: 'UNKNOWN' };
    return {
      allowed: droits.allowed === true,
      reason: (droits.reason as string | undefined) ?? 'UNKNOWN',
      // La fonction renvoie `status`, pas `subscription_status` : lire la
      // mauvaise clé faisait afficher un motif vide au client.
      status: (droits.status as string | null | undefined) ?? null,
      planKey: (droits.plan_key as string | null | undefined) ?? null,
      currentPeriodEnd: (droits.current_period_end as string | null | undefined) ?? null,
    };
  },
  async listIntegrationConnections(userId) {
    return asRows(await requiredSql()`select * from saas_business.bg_list_integration_connections(${userId}::uuid)`);
  },
  async requestIntegrationConnection(userId, connectorKey, workspaceId) {
    const [row] = await requiredSql()`
      select saas_business.bg_request_integration_connection(
        ${userId}::uuid, ${connectorKey}, ${workspaceId}::uuid
      ) as status
    `;
    return row.status as string;
  },
  async cancelIntegrationRequest(userId, connectorKey) {
    const [row] = await requiredSql()`
      select saas_business.bg_cancel_integration_request(${userId}::uuid, ${connectorKey}) as cancelled
    `;
    return row.cancelled as boolean;
  },
  async disconnectIntegrationConnection(userId, connectorKey) {
    const [row] = await requiredSql()`
      select saas_business.bg_disconnect_integration_connection(${userId}::uuid, ${connectorKey}) as disconnected
    `;
    return row.disconnected as boolean;
  },
  async getWorkspaceProtocol(userId, workspaceId) {
    const [row] = await requiredSql()`select saas_business.bg_workspace_protocol(${userId}::uuid, ${workspaceId}::uuid) as protocol`;
    return row.protocol as string;
  },
  async resolveScopedAgentTool(userId, workspaceId, executionId, decision) {
    const [row] = await requiredSql()`select saas_business.bg_agent_resolve_scoped_tool(${userId}::uuid, ${workspaceId}::uuid, ${executionId}::uuid, ${decision}) as resolved`;
    return row.resolved;
  },
  async listScopedIntegrationConnections(userId, workspaceId) {
    return asRows(await requiredSql()`select * from saas_business.bg_list_scoped_integration_connections(${userId}::uuid, ${workspaceId}::uuid)`);
  },
  async requestScopedIntegrationConnection(userId, workspaceId, connectorKey) {
    const [row] = await requiredSql()`select saas_business.bg_request_scoped_integration_connection(${userId}::uuid, ${workspaceId}::uuid, ${connectorKey}) as status`;
    return row.status as string;
  },
  async cancelScopedIntegrationRequest(userId, workspaceId, connectorKey) {
    const [row] = await requiredSql()`select saas_business.bg_cancel_scoped_integration_request(${userId}::uuid, ${workspaceId}::uuid, ${connectorKey}) as cancelled`;
    return row.cancelled as boolean;
  },
  async disconnectScopedIntegrationConnection(userId, workspaceId, connectorKey) {
    const [row] = await requiredSql()`select saas_business.bg_disconnect_scoped_integration_connection(${userId}::uuid, ${workspaceId}::uuid, ${connectorKey}) as disconnected`;
    return row.disconnected as boolean;
  },
  async getConversationScope(userId, conversationId) {
    const [row] = await requiredSql()`select saas_business.bg_conversation_scope(${userId}::uuid, ${conversationId}::uuid) as scope`;
    return row.scope as { workspaceId: string | null } | null;
  },
  async listScopedConversations(userId, workspaceId) {
    return asRows(await requiredSql()`select * from saas_business.bg_list_scoped_conversations(${userId}::uuid, ${workspaceId}::uuid, 50)`);
  },
  async getScopedMemory(userId, workspaceId) {
    const [row] = await requiredSql()`select saas_business.bg_get_scoped_memory(${userId}::uuid, ${workspaceId}::uuid) as memory`;
    return row.memory;
  },
  async setScopedMemoryConsent(userId, workspaceId, enabled, policy) {
    const [row] = await requiredSql()`select * from saas_business.bg_set_scoped_memory_consent(${userId}::uuid, ${workspaceId}::uuid, ${enabled}, ${policy})`;
    return row;
  },
  async saveScopedMemoryProfile(userId, workspaceId, profile) {
    const db = requiredSql();
    await db`select saas_business.bg_upsert_scoped_memory_profile(${userId}::uuid, ${workspaceId}::uuid, ${db.json(asJsonValue(profile))})`;
  },
  async putScopedMemoryItem(userId, workspaceId, itemId, category, content) {
    const db = requiredSql();
    const [row] = await db`select saas_business.bg_put_scoped_memory_item(${userId}::uuid, ${workspaceId}::uuid, ${itemId}::uuid, ${category}, ${db.json(asJsonValue(content))}, 'manual', null) as id`;
    return row.id as string;
  },
  async deleteScopedMemoryItem(userId, workspaceId, itemId) {
    const [row] = await requiredSql()`select saas_business.bg_delete_scoped_memory_item(${userId}::uuid, ${workspaceId}::uuid, ${itemId}::uuid) as deleted`;
    return row.deleted as boolean;
  },
  async importLegacyMemory(userId, workspaceId) {
    const [row] = await requiredSql()`select saas_business.bg_import_legacy_memory(${userId}::uuid, ${workspaceId}::uuid) as result`;
    return row.result;
  },
  async listScopedModuleRecords(userId, workspaceId, category) {
    return asRows(await requiredSql()`select * from saas_business.bg_list_scoped_module_records(${userId}::uuid, ${workspaceId}::uuid, ${category})`);
  },
  async createScopedModuleRecord(userId, workspaceId, category, data, dedupeKey) {
    const db = requiredSql();
    const [row] = await db`select saas_business.bg_create_scoped_module_record(${userId}::uuid, ${workspaceId}::uuid, ${category}, ${db.json(asJsonValue(data))}, ${dedupeKey}) as id`;
    return row.id as string;
  },
  async updateScopedModuleRecord(userId, workspaceId, category, recordId, data) {
    const db = requiredSql();
    const [row] = await db`select saas_business.bg_update_scoped_module_record(${userId}::uuid, ${workspaceId}::uuid, ${recordId}::uuid, ${category}, ${db.json(asJsonValue(data))}) as updated`;
    return row.updated as boolean;
  },
  async deleteScopedModuleRecord(userId, workspaceId, category, recordId) {
    const [row] = await requiredSql()`select saas_business.bg_delete_scoped_module_record(${userId}::uuid, ${workspaceId}::uuid, ${recordId}::uuid, ${category}) as deleted`;
    return row.deleted as boolean;
  },
  async confirmAutomationTask(userId, workspaceId, playbookId, sourceCategory, sourceId, previewDay, expectedPlaybook, expectedSource, task) {
    const db = requiredSql();
    const [row] = await db`select saas_business.bg_confirm_automation_task(
      ${userId}::uuid, ${workspaceId}::uuid, ${playbookId}::uuid, ${sourceCategory}, ${sourceId}::uuid,
      ${previewDay}::date, ${db.json(asJsonValue(expectedPlaybook))}, ${db.json(asJsonValue(expectedSource))}, ${db.json(asJsonValue(task))}
    ) as result`;
    return row.result as { taskId: string; created: boolean };
  },
  async getBusinessSnapshot(userId, workspaceId) {
    const [row] = await requiredSql()`select saas_business.bg_business_snapshot(${userId}::uuid, ${workspaceId}::uuid) as snapshot`;
    return row.snapshot as BusinessSnapshot;
  },
  async saveAgentReport(userId, workspaceId, type, from, to, idempotencyKey, report) {
    const db = requiredSql();
    const [row] = await db`select saas_business.bg_save_agent_report(${userId}::uuid, ${workspaceId}::uuid, ${type}, ${from}::date, ${to}::date, ${idempotencyKey}::uuid, ${db.json(asJsonValue(report))}) as result`;
    return row.result;
  },
  async listAgentReports(userId, workspaceId) {
    return asRows(await requiredSql()`select * from saas_business.bg_list_agent_reports(${userId}::uuid, ${workspaceId}::uuid)`);
  },
  async deleteAgentReport(userId, workspaceId, reportId) {
    const [row] = await requiredSql()`select saas_business.bg_delete_agent_report(${userId}::uuid, ${workspaceId}::uuid, ${reportId}::uuid) as deleted`;
    return row.deleted as boolean;
  },
  async appendAgentJournal(userId, workspaceId, entry) {
    const db = requiredSql();
    const [row] = await db`select saas_business.bg_journal_append(${userId}::uuid, ${workspaceId}::uuid, ${db.json(asJsonValue(entry))}) as id`;
    return row.id as string;
  },
  async setAgentJournalStatus(userId, workspaceId, entryId, status, result) {
    const [row] = await requiredSql()`select saas_business.bg_journal_set_status(${userId}::uuid, ${workspaceId}::uuid, ${entryId}::uuid, ${status}, ${result}) as updated`;
    return row.updated as boolean;
  },
  async listAgentJournal(userId, workspaceId, limit, before) {
    return asRows(await requiredSql()`select * from saas_business.bg_journal_list(${userId}::uuid, ${workspaceId}::uuid, ${limit}::integer, ${before}::timestamptz)`);
  },
  async getAgentAutonomy(userId, workspaceId) {
    return asRows(await requiredSql()`select * from saas_business.bg_get_agent_autonomy(${userId}::uuid, ${workspaceId}::uuid)`);
  },
  async setAgentAutonomy(userId, workspaceId, toolName, level, ruleId) {
    // `ruleId` vide devient NULL en SQL : l'absence de règle doit être
    // explicite, jamais une chaîne vide qui passerait pour une règle nommée.
    //
    // La fonction renvoie un BOOLÉEN : l'appeler en `FROM` échouerait avec
    // « column ... does not exist » (détecté par le test de contrat SQL). On
    // l'appelle donc en `SELECT` scalaire, puis on relit la préférence.
    const db = requiredSql();
    await db`select saas_business.bg_set_agent_autonomy(${userId}::uuid, ${workspaceId}::uuid, ${toolName}, ${level}, ${ruleId}) as saved`;
    const [preference] = await db`select * from saas_business.bg_get_agent_autonomy(${userId}::uuid, ${workspaceId}::uuid) where tool_name = ${toolName}`;
    return preference ?? { tool_name: toolName, level, rule_id: ruleId };
  },
  async proposeAgentTask(userId, workspaceId, conversationId, category, sourceId, idempotencyKey) {
    const [row] = await requiredSql()`select saas_business.bg_agent_propose_task(${userId}::uuid, ${workspaceId}::uuid, ${conversationId}::uuid, ${category}, ${sourceId}::uuid, ${idempotencyKey}::uuid) as result`;
    return row.result;
  },
  async resolveAgentTool(userId, executionId, decision) {
    const [row] = await requiredSql()`select saas_business.bg_agent_resolve_tool(${userId}::uuid, ${executionId}::uuid, ${decision}) as result`;
    return row.result;
  },
  async listModuleRecords(userId, category) {
    return asRows(await requiredSql()`
      select * from saas_business.bg_list_module_records(${userId}::uuid, ${category})
    `);
  },
  async createModuleRecord(userId, category, data, dedupeKey = null) {
    const db = requiredSql();
    const [row] = await db`
      select saas_business.bg_create_module_record(
        ${userId}::uuid,
        ${category},
        ${db.json(asJsonValue(data))},
        ${dedupeKey}
      ) as id
    `;
    return row.id as string;
  },
  async updateModuleRecord(userId, recordId, data) {
    const db = requiredSql();
    const [row] = await db`
      select saas_business.bg_update_module_record(
        ${userId}::uuid, ${recordId}::uuid, ${db.json(asJsonValue(data))}
      ) as updated
    `;
    return row.updated as boolean;
  },
  async deleteModuleRecord(userId, recordId) {
    const [row] = await requiredSql()`
      select saas_business.bg_delete_module_record(${userId}::uuid, ${recordId}::uuid) as deleted
    `;
    return row.deleted as boolean;
  },
  async listConversations(userId) {
    return asRows(await requiredSql()`select * from saas_business.bg_list_conversations(${userId}::uuid, 50)`);
  },
  async listMessages(userId, conversationId) {
    return asRows(await requiredSql()`select * from saas_business.bg_list_messages(${userId}::uuid, ${conversationId}::uuid, 200)`);
  },
  async createConversation(userId, title, workspaceId) {
    const [row] = await requiredSql()`
      select saas_business.bg_create_conversation(
        ${userId}::uuid, ${title}, ${workspaceId}::uuid
      ) as id
    `;
    return row.id as string;
  },
  async renameConversation(userId, conversationId, title) {
    const [row] = await requiredSql()`
      select saas_business.bg_rename_conversation(
        ${userId}::uuid, ${conversationId}::uuid, ${title}
      ) as renamed
    `;
    return row.renamed as boolean;
  },
  async deleteConversation(userId, conversationId) {
    const [row] = await requiredSql()`
      select saas_business.bg_delete_conversation(
        ${userId}::uuid, ${conversationId}::uuid
      ) as deleted
    `;
    return row.deleted as boolean;
  },
  async getMemory(userId) {
    const [row] = await requiredSql()`
      select saas_business.bg_get_memory(${userId}::uuid) as memory
    `;
    return row.memory;
  },
  async setMemoryConsent(userId, enabled, policyVersion) {
    const [row] = await requiredSql()`
      select * from saas_business.bg_set_memory_consent(
        ${userId}::uuid, ${enabled}, ${policyVersion}
      )
    `;
    return row;
  },
  async saveMemoryProfile(userId, profile) {
    await requiredSql()`
      select saas_business.bg_upsert_memory_profile(
        ${userId}::uuid, ${requiredSql().json(asJsonValue(profile))}
      )
    `;
  },
  async putMemoryItem(userId, itemId, category, content) {
    const [row] = await requiredSql()`
      select saas_business.bg_put_memory_item(
        ${userId}::uuid,
        ${itemId}::uuid,
        ${category},
        ${requiredSql().json(asJsonValue(content))},
        'manual',
        null
      ) as id
    `;
    return row.id as string;
  },
  async deleteMemoryItem(userId, itemId) {
    const [row] = await requiredSql()`
      select saas_business.bg_delete_memory_item(
        ${userId}::uuid, ${itemId}::uuid
      ) as deleted
    `;
    return row.deleted as boolean;
  },
  // --- Mémoire persistante de l'agent (SORAHNEX AI CORE) ------------------------
  // Chaque fonction est SECURITY DEFINER et contrôle l'appartenance
  // utilisateur/workspace (bg_assert_workspace_access) : l'Edge ne fait que
  // transmettre l'identifiant authentifié, jamais un périmètre arbitraire.
  async searchAgentMemory(userId, workspaceId, query, limit = 5) {
    const rows = await requiredSql()`
      select id::text as id, category, title, content, confidence
      from saas_business.ai_memory_search(
        ${userId}::uuid, ${workspaceId}::uuid, ${query}, null, ${limit}, null
      )
      order by score desc
    `;
    return asRows(rows) as AgentMemoryItem[];
  },
  async saveAgentMemory(userId, workspaceId, category, title, content, confidence, source, supersedes = null) {
    const [row] = await requiredSql()`
      select saas_business.ai_memory_save(
        ${userId}::uuid,
        ${workspaceId}::uuid,
        ${category},
        ${title},
        ${content},
        ${confidence},
        ${source},
        ${supersedes}::uuid
      ) as id
    `;
    return row.id as string;
  },
  async listAgentMemories(userId, workspaceId, category = null, limit = 20) {
    const rows = await requiredSql()`
      select id::text as id, category, title, content, confidence
      from saas_business.ai_memory_list(
        ${userId}::uuid, ${workspaceId}::uuid, ${category}, ${limit}
      )
      order by created_at desc
    `;
    return asRows(rows) as AgentMemoryItem[];
  },
  async forgetAgentMemory(userId, memoryId) {
    const [row] = await requiredSql()`
      select saas_business.ai_memory_forget(
        ${userId}::uuid, ${memoryId}::uuid
      ) as forgotten
    `;
    return row.forgotten as boolean;
  },
};

const defaultAllowedOrigins = [
  'http://localhost:5173',
  'http://localhost:4173',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:4173',
  // Site de production actuel (netlify.site.conf — 21/12/2026) et ses aperçus.
  'https://saas-ugc-sorahnex.netlify.app',
  'https://deploy-preview-*--saas-ugc-sorahnex.netlify.app',
  // Domaine historique (conservé pour compatibilité des anciens liens).
  'https://vyora-ugc.netlify.app',
  'https://saas-ugc-growth.netlify.app',
  'https://deploy-preview-*--saas-ugc-growth.netlify.app',
  // Aperçus de la branche de travail actuelle : leur nom porte le slug du
  // site Netlify (`vyora`), absent des motifs ci-dessus.
  'https://deploy-preview-*--vyora.netlify.app',
  'https://sbc-ai-agency-dashbord.netlify.app',
  'https://reelora.netlify.app',
  // Un aperçu de travail tourne sur un hôte `{port}-{sandbox}.e2b.app` dont
  // l'identifiant de sandbox change à chaque session : lister des identifiants
  // figés produisait un 403 ORIGIN_NOT_ALLOWED (« backend absent ou
  // injoignable ») dès qu'un nouvel aperçu était ouvert. CORS n'est pas une
  // frontière d'authentification ici : chaque requête exige un JWT SORAHNEX.
  'https://*.e2b.app',
].join(',');

// Le secret `BUSINESS_GROW_ALLOWED_ORIGINS` s'AJOUTE à la liste par défaut au lieu
// de la remplacer : une valeur partielle (ou une rotation de secret) ne pouvait
// jusqu'ici retirer la production de la liste et produisait un 403
// ORIGIN_NOT_ALLOWED — donc « backend absent ou injoignable » côté SaaS alors que
// la fonction répondait. CORS n'est pas la frontière d'authentification : chaque
// requête exige encore un JWT SORAHNEX valide.
const productionOrigins = ['https://saas-ugc-sorahnex.netlify.app', 'https://vyora-ugc.netlify.app', 'https://*.e2b.app'];

const allowedOrigins = [
  ...defaultAllowedOrigins.split(','),
  ...productionOrigins,
  ...(env('BUSINESS_GROW_ALLOWED_ORIGINS') || '').split(','),
]
  .map((origin) => origin.trim())
  .filter(Boolean)
  .filter((origin, index, all) => all.indexOf(origin) === index);

Deno.serve(createBusinessGrowHandler({
  store,
  getUserId: authUserId,
  allowedOrigins,
  // Import & Connect : la même règle que `store-import`, une seule source en
  // base (`saas_business.bg_import_access`). Aucun second système d'abonnement.
  checkImportConnectAccess: (userId: string) => store.checkImportConnectAccess(userId),
}));
