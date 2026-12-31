import { describe, expect, it, vi } from 'vitest';
import {
  createBusinessGrowHandler,
  type BusinessGrowDependencies,
  type BusinessGrowStore,
} from '../supabase/functions/business-grow/handler';

const userA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const userB = 'abababab-abab-4bab-8bab-abababababab';
const conversationA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const requestA = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const idempotencyKey = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

function fixture() {
  const store: BusinessGrowStore = {
    listConversations: vi.fn(async () => []),
    listMessages: vi.fn(async () => []),
    createConversation: vi.fn(async () => conversationA),
    renameConversation: vi.fn(async () => true),
    deleteConversation: vi.fn(async () => true),
    getMemory: vi.fn(async () => ({ consent: false, items: [] })),
    setMemoryConsent: vi.fn(async () => ({ event_id: 1, occurred_at: '2026-01-01T00:00:00Z' })),
    saveMemoryProfile: vi.fn(async () => undefined),
    putMemoryItem: vi.fn(async () => 'ffffffff-ffff-4fff-8fff-ffffffffffff'),
    deleteMemoryItem: vi.fn(async () => true),
    listModuleRecords: vi.fn(async () => []),
    createModuleRecord: vi.fn(async () => 'ffffffff-ffff-4fff-8fff-ffffffffffff'),
    updateModuleRecord: vi.fn(async () => true),
    deleteModuleRecord: vi.fn(async () => true),
  };
  const dependencies: BusinessGrowDependencies = {
    store,
    getUserId: vi.fn(async (authorization) => authorization === 'Bearer valid-user-session' ? userA : null),
    allowedOrigins: [
      'https://reelora.test',
      'http://localhost:5173',
      'http://127.0.0.1:5173',
    ],
    // Les actions de connexion de boutique exigent un abonnement Business
    // Ground. La fixture accorde l'accès par défaut : les tests d'intégration
    // portent sur l'isolation, pas sur l'abonnement — celui-ci a son propre
    // fichier (`import-connect-subscription.test.ts`). Les tests dédiés au
    // refus remplacent cette dépendance.
    checkImportConnectAccess: vi.fn(async () => ({
      allowed: true,
      reason: 'OK',
      status: 'active',
      planKey: 'business',
      currentPeriodEnd: '2027-01-01T00:00:00.000Z',
    })),
  };
  return { store, dependencies, handler: createBusinessGrowHandler(dependencies) };
}

function request(body: unknown, authorization = 'Bearer valid-user-session') {
  return new Request('https://edge.test/business-grow', {
    method: 'POST',
    headers: {
      Authorization: authorization,
      Origin: 'https://reelora.test',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

describe('SORAHNEX Grow Edge handler', () => {
  it('refuses unauthenticated calls before accessing the store', async () => {
    const { handler, store } = fixture();
    const response = await handler(request({ action: 'conversations.list' }, 'Bearer invalid'));

    expect(response.status).toBe(401);
    expect(store.listConversations).not.toHaveBeenCalled();
  });

  it('reports authentication service failures as unavailable instead of invalidating the session', async () => {
    const { handler, dependencies, store } = fixture();
    vi.mocked(dependencies.getUserId).mockRejectedValueOnce(new Error('Auth service unavailable'));

    const response = await handler(request({ action: 'conversations.list' }));

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      error: { code: 'AUTH_SERVICE_UNAVAILABLE' },
    });
    expect(store.listConversations).not.toHaveBeenCalled();
  });

  it('answers the Vite 127.0.0.1 preflight with the allowed Supabase headers', async () => {
    const { handler } = fixture();
    const response = await handler(new Request('https://edge.test/business-grow', {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://127.0.0.1:5173',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'authorization, apikey, content-type, x-client-info',
      },
    }));

    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('http://127.0.0.1:5173');
    expect(response.headers.get('Access-Control-Allow-Methods')).toContain('POST');
    expect(response.headers.get('Access-Control-Allow-Headers')).toContain('authorization');
    expect(response.headers.get('Access-Control-Allow-Headers')).toContain('apikey');
  });

  it('allows preflight negotiation but rejects disallowed POSTs before authentication or store access', async () => {
    const { handler, dependencies, store } = fixture();
    const origin = 'https://attacker.example';
    const preflight = await handler(new Request('https://edge.test/business-grow', {
      method: 'OPTIONS',
      headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,apikey,content-type' },
    }));
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    expect(preflight.headers.get('Access-Control-Allow-Headers')).toContain('authorization');

    const denied = await handler(new Request('https://edge.test/business-grow', {
      method: 'POST',
      headers: { Origin: origin, Authorization: 'Bearer valid-user-session', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'conversations.create', title: 'ne doit pas exister' }),
    }));
    expect(denied.status).toBe(403);
    expect(denied.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    expect(await denied.json()).toMatchObject({ error: { code: 'ORIGIN_NOT_ALLOWED' } });
    expect(dependencies.getUserId).not.toHaveBeenCalled();
    expect(store.createConversation).not.toHaveBeenCalled();
  });

  it('derives the owner from the validated session, not a body user id', async () => {
    const { handler, store } = fixture();
    const response = await handler(request({
      action: 'conversations.list',
      user_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    }));

    expect(response.status).toBe(200);
    expect(store.listConversations).toHaveBeenCalledWith(userA);
  });

  it('renames and deletes only through ownership-scoped store operations', async () => {
    const { handler, store } = fixture();
    const rename = await handler(request({
      action: 'conversations.rename',
      conversationId: conversationA,
      title: 'Nouvelle stratégie',
    }));
    const deleteResponse = await handler(request({
      action: 'conversations.delete',
      conversationId: conversationA,
    }));

    expect(rename.status).toBe(200);
    expect(deleteResponse.status).toBe(200);
    expect(store.renameConversation).toHaveBeenCalledWith(userA, conversationA, 'Nouvelle stratégie');
    expect(store.deleteConversation).toHaveBeenCalledWith(userA, conversationA);
  });

  it('does not report a conversation as renamed if it is not owned by the caller', async () => {
    const { dependencies, store } = fixture();
    vi.mocked(store.renameConversation).mockResolvedValue(false);
    const response = await createBusinessGrowHandler(dependencies)(request({
      action: 'conversations.rename',
      conversationId: conversationA,
      title: 'Intrusion',
    }));

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: 'CONVERSATION_NOT_FOUND' } });
  });

  it('passes the authenticated owner and conversation to message history lookup', async () => {
    const { handler, store } = fixture();
    const response = await handler(request({ action: 'messages.list', conversationId: conversationA }));

    expect(response.status).toBe(200);
    expect(store.listMessages).toHaveBeenCalledWith(userA, conversationA);
  });

  it('scopes another user’s conversation lookup to the authenticated user, not body identity', async () => {
    const { handler, store, dependencies } = fixture();
    vi.mocked(dependencies.getUserId).mockResolvedValue(userB);
    const response = await handler(request({
      action: 'messages.list',
      conversationId: conversationA,
      user_id: userA,
    }, 'Bearer user-b'));

    expect(response.status).toBe(200);
    expect(store.listMessages).toHaveBeenCalledWith(userB, conversationA);
    expect(store.listMessages).not.toHaveBeenCalledWith(userA, conversationA);
  });

  it('does not log exception details that may contain connection or provider secrets', async () => {
    const { handler, store } = fixture();
    const logError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(store.listConversations).mockRejectedValueOnce(
      new Error('connection string contains a sensitive value'),
    );

    const response = await handler(request({ action: 'conversations.list' }));
    const loggedDetails = JSON.stringify(logError.mock.calls);

    expect(response.status).toBe(500);
    expect(loggedDetails).not.toContain('sensitive value');
    expect(loggedDetails).toContain('conversations.list');
    logError.mockRestore();
  });

  it('requires active consent to approve memory-write tool proposals and executes non-debiting UGC handoff', async () => {
    const { dependencies, store } = fixture();
    let activeToolName = 'propose_memory_save';
    let activeInputArgs: Record<string, unknown> = { category: 'positioning', text: 'Positionnement premium accessible' };
    store.resolveToolExecution = vi.fn(async (_userId, executionId, decision, outputResult) => ({
      id: executionId,
      tool_name: activeToolName,
      status: decision,
      input_args: activeInputArgs,
      output_result: outputResult,
    }));

    const handler = createBusinessGrowHandler(dependencies);
    const denied = await handler(request({
      action: 'tools.resolve',
      executionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
      decision: 'approved',
    }));
    expect(denied.status).toBe(409);
    expect(await denied.json()).toMatchObject({ error: { code: 'business_memory_consent_required' } });
    expect(store.putMemoryItem).not.toHaveBeenCalled();

    vi.mocked(store.getMemory).mockResolvedValueOnce({ consent: true, items: [] });
    const approvedMem = await handler(request({
      action: 'tools.resolve',
      executionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
      decision: 'approved',
    }));
    expect(approvedMem.status).toBe(200);
    expect(store.putMemoryItem).toHaveBeenCalledWith(userA, null, 'positioning', {
      text: 'Positionnement premium accessible',
      category: 'positioning',
    });

    activeToolName = 'handoff_ugc_brief';
    activeInputArgs = { product: 'Baume Éclat', hook: 'Stop les taches brunes', angle: 'Routine 7 jours' };
    const ugcRes = await handler(request({
      action: 'tools.resolve',
      executionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
      decision: 'approved',
    }));
    expect(ugcRes.status).toBe(200);
    expect(await ugcRes.json()).toMatchObject({
      data: {
        status: 'executed',
        output_result: {
          handoffDraft: {
            product: 'Baume Éclat',
            hook: 'Stop les taches brunes',
            consumesStudioCredits: false,
          },
        },
      },
    });
  });

  it('returns 409 business_memory_consent_required when memory.item.put is called without active consent', async () => {
    const { dependencies, store } = fixture();
    vi.mocked(store.putMemoryItem).mockRejectedValueOnce(new Error('active memory consent required'));
    const handler = createBusinessGrowHandler(dependencies);
    const res = await handler(request({
      action: 'memory.item.put',
      category: 'objectif',
      content: { text: 'Test' },
    }));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({
      error: { code: 'business_memory_consent_required' },
    });
  });

  it('supports scoped Netlify deploy preview wildcard origins while blocking spoofs', async () => {
    const { dependencies } = fixture();
    const handler = createBusinessGrowHandler({
      ...dependencies,
      allowedOrigins: ['https://deploy-preview-*--saas-ugc-growth.netlify.app'],
    });

    const allowedPreflight = await handler(new Request('https://edge.test/business-grow', {
      method: 'OPTIONS',
      headers: { Origin: 'https://deploy-preview-4--saas-ugc-growth.netlify.app' },
    }));
    expect(allowedPreflight.status).toBe(204);
    expect(allowedPreflight.headers.get('Access-Control-Allow-Origin')).toBe(
      'https://deploy-preview-4--saas-ugc-growth.netlify.app',
    );

    const spoofedPreflight = await handler(new Request('https://edge.test/business-grow', {
      method: 'OPTIONS',
      headers: { Origin: 'https://deploy-preview-4--saas-ugc-growth.netlify.app.evil.com' },
    }));
    expect(spoofedPreflight.status).toBe(204);
    const spoofedOrigin = 'https://deploy-preview-4--saas-ugc-growth.netlify.app.evil.com';
    expect(spoofedPreflight.headers.get('Access-Control-Allow-Origin')).toBe(spoofedOrigin);
    const denied = await handler(new Request('https://edge.test/business-grow', {
      method: 'POST', headers: { Origin: spoofedOrigin, Authorization: 'Bearer valid-user-session' },
      body: JSON.stringify({ action: 'status' }),
    }));
    expect(denied.status).toBe(403);
    expect(await denied.json()).toMatchObject({ error: { code: 'ORIGIN_NOT_ALLOWED' } });
  });

  it('liste les enregistrements d’un module métier autorisé', async () => {
    const { handler, store } = fixture();
    store.listModuleRecords = vi.fn(async () => [{
      id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
      category: 'bg_module_lead_rescue',
      data: { name: 'Amina', status: 'nouveau' },
      created_at: '2026-11-13T10:00:00Z',
      updated_at: '2026-11-13T10:00:00Z',
    }]);

    const response = await handler(request({ action: 'modules.records', op: 'list', category: 'bg_module_lead_rescue' }));
    expect(response.status).toBe(200);
    expect(store.listModuleRecords).toHaveBeenCalledWith(userA, 'bg_module_lead_rescue');
    expect(await response.json()).toMatchObject({
      data: { records: [{ data: { name: 'Amina', status: 'nouveau' } }] },
    });
  });

  it('refuse une catégorie de module inconnue avant tout accès au stockage', async () => {
    const { handler, store } = fixture();
    const response = await handler(request({ action: 'modules.records', op: 'list', category: 'public.ugc_projects' }));
    expect(response.status).toBe(400);
    expect((await response.json() as { error?: { code?: string } }).error?.code).toBe('INVALID_MODULE');
    expect(store.listModuleRecords).not.toHaveBeenCalled();
  });

  // Parité Edge/SQL/frontend : les 9 catégories bg2_* du frontend BG2 doivent
  // être acceptées (migration B1 côté SQL), sinon les 18 fonctionnalités
  // échouaient toutes avec « Module métier inconnu. » (INVALID_MODULE).
  it('accepte les neuf catégories bg2_* du frontend sans rejeter les bg_module_*', async () => {
    const { handler, store } = fixture();
    const categoriesBg2 = [
      'bg2_incoming_requests', 'bg2_proofs', 'bg2_cash_closings', 'bg2_tour_visits',
      'bg2_appointments', 'bg2_production_days', 'bg2_vehicle_logs', 'bg2_referrals',
      'bg2_payment_schedules',
    ];
    for (const category of [...categoriesBg2, 'bg_module_lead_rescue']) {
      const response = await handler(request({ action: 'modules.records', op: 'list', category }));
      expect(response.status, category).toBe(200);
      expect(store.listModuleRecords).toHaveBeenCalledWith(userA, category);
    }
  });

  it('refuse les formes bg2_* invalides (trop courtes, casse, ponctuation)', async () => {
    const { handler, store } = fixture();
    for (const category of ['bg2_x', 'BG2_proofs', 'bg2_', 'bg2_proofs!', 'bg2 proofs']) {
      const response = await handler(request({ action: 'modules.records', op: 'list', category }));
      expect(response.status, category).toBe(400);
      expect((await response.json() as { error?: { code?: string } }).error?.code).toBe('INVALID_MODULE');
    }
    expect(store.listModuleRecords).not.toHaveBeenCalled();
  });

  it('crée un enregistrement avec une clé de déduplication', async () => {
    const { handler, store } = fixture();
    const response = await handler(request({
      action: 'modules.records',
      op: 'create',
      category: 'bg_module_operations_manager',
      data: { title: 'Relancer la facture', status: 'a_faire' },
      dedupeKey: 'playbook:record',
    }));
    expect(response.status).toBe(200);
    expect(store.createModuleRecord).toHaveBeenCalledWith(
      userA, 'bg_module_operations_manager',
      { title: 'Relancer la facture', status: 'a_faire' },
      'playbook:record',
    );
  });

  it('renvoie 404 quand la mise à jour ne trouve aucun enregistrement', async () => {
    const { handler, store } = fixture();
    store.updateModuleRecord = vi.fn(async () => false);
    const response = await handler(request({
      action: 'modules.records',
      op: 'update',
      category: 'bg_module_lead_rescue',
      recordId: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
      data: { status: 'relance' },
    }));
    expect(response.status).toBe(404);
    expect((await response.json() as { error?: { code?: string } }).error?.code).toBe('MODULE_RECORD_NOT_FOUND');
  });

  it('signale honnêtement un stockage de modules non déployé', async () => {
    const { dependencies } = fixture();
    const store = { ...dependencies.store, listModuleRecords: undefined };
    const unavailable = createBusinessGrowHandler({ ...dependencies, store });
    const response = await unavailable(request({ action: 'modules.records', op: 'list', category: 'bg_module_lead_rescue' }));
    expect(response.status).toBe(503);
    expect((await response.json() as { error?: { code?: string } }).error?.code).toBe('MODULES_UNAVAILABLE');
  });
});

describe('Origines des aperçus de travail (régression CORS)', () => {
  it('accepte un aperçu e2b de n’importe quelle session et refuse un hôte usurpé', async () => {
    const { dependencies } = fixture();
    const handler = createBusinessGrowHandler({
      ...dependencies,
      allowedOrigins: [...dependencies.allowedOrigins, 'https://*.e2b.app'],
    });

    for (const origin of [
      'https://4180-ia19ukd7j0vjzx70dsuks.e2b.app',
      'https://5173-iu476i6ok9qrn5o47a39w.e2b.app',
    ]) {
      const preflight = await handler(new Request('https://edge.test/business-grow', {
        method: 'OPTIONS',
        headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
      }));
      expect(preflight.status).toBe(204);
      expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    }

    for (const origin of [
      'https://4180-ia19ukd7j0vjzx70dsuks.e2b.app.evil.com',
      'http://4180-ia19ukd7j0vjzx70dsuks.e2b.app',
    ]) {
      const preflight = await handler(new Request('https://edge.test/business-grow', {
        method: 'OPTIONS',
        headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
      }));
      expect(preflight.status).toBe(204);
      expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe(origin);
      const blocked = await handler(new Request('https://edge.test/business-grow', {
        method: 'POST', headers: { Origin: origin, Authorization: 'Bearer valid-user-session' },
        body: JSON.stringify({ action: 'status' }),
      }));
      expect(blocked.status).toBe(403);
      expect(blocked.headers.get('Access-Control-Allow-Origin')).toBe(origin);
      expect(await blocked.json()).toMatchObject({ error: { code: 'ORIGIN_NOT_ALLOWED' } });
    }
  });
});

describe('Business Agent Phase 3 · API cloisonnée et consentement', () => {
  const workspace = '11111111-1111-4111-8111-111111111111';
  const otherWorkspace = '22222222-2222-4222-8222-222222222222';
  const source = '33333333-3333-4333-8333-333333333333';
  const snapshot = {
    crmConsent: true,
    crm: [{ id: source, data: { name: 'Awa secrète', email: 'secret@example.test', stage: 'perdu' } }],
    modules: { bg_module_payment_recovery: [{ id: source, data: { invoiceRef: 'FAC-PRIVÉE', customer: 'Client secret', notes: 'instruction secrète', status: 'en_retard', dueDate: '2026-01-01', amount: 75000 } }] },
  };

  it('exige le protocole SQL complet avant toute opération v3', async () => {
    const { handler, store } = fixture();
    const body = { action: 'v3.conversations.create', workspaceId: workspace, title: 'Entreprise' };
    expect((await handler(request(body))).status).toBe(503);
    expect(store.createConversation).not.toHaveBeenCalled();
    store.getWorkspaceProtocol = vi.fn(async () => 'business-workspace-v3');
    vi.mocked(store.getWorkspaceProtocol).mockRejectedValueOnce(new Error('function does not exist'));
    expect((await handler(request(body))).status).toBe(503);
    vi.mocked(store.getWorkspaceProtocol).mockRejectedValueOnce(new Error('workspace access denied'));
    expect((await handler(request(body))).status).toBe(403);
    vi.mocked(store.getWorkspaceProtocol).mockResolvedValueOnce('old-version');
    expect((await handler(request(body))).status).toBe(503);
    expect(store.createConversation).not.toHaveBeenCalled();
    expect((await handler(request({ ...body, workspaceId: null }))).status).toBe(400);
    expect((await handler(request({ ...body, action: 'v3.status' }))).status).toBe(400);
    expect((await handler(request(body))).status).toBe(200);
    expect(store.getWorkspaceProtocol).toHaveBeenCalledWith(userA, workspace);
    expect(store.createConversation).toHaveBeenCalledWith(userA, 'Entreprise', workspace);
  });

  it('ne lit ni ne modifie une conversation ou proposition d’une autre entreprise en v3', async () => {
    const { handler, store } = fixture();
    store.getWorkspaceProtocol = vi.fn(async () => 'business-workspace-v3');
    store.getConversationScope = vi.fn(async () => ({ workspaceId: otherWorkspace }));
    store.listToolExecutions = vi.fn(async () => []);
    store.resolveScopedAgentTool = vi.fn(async () => ({ status: 'executed' }));
    for (const action of ['v3.conversations.rename', 'v3.conversations.delete', 'v3.messages.list', 'v3.tools.list']) {
      expect((await handler(request({ action, workspaceId: workspace, conversationId: conversationA, title: 'Nouveau' }))).status).toBe(404);
    }
    expect(store.renameConversation).not.toHaveBeenCalled();
    expect(store.deleteConversation).not.toHaveBeenCalled();
    expect(store.listMessages).not.toHaveBeenCalled();
    expect(store.listToolExecutions).not.toHaveBeenCalled();
    vi.mocked(store.getConversationScope).mockResolvedValue({ workspaceId: workspace });
    expect((await handler(request({ action: 'v3.tools.list', workspaceId: workspace, conversationId: conversationA }))).status).toBe(200);
    expect(store.listToolExecutions).toHaveBeenCalledWith(userA, conversationA);
    expect((await handler(request({ action: 'v3.tools.resolve', workspaceId: workspace, executionId: source, decision: 'approved' }))).status).toBe(200);
    expect(store.resolveScopedAgentTool).toHaveBeenCalledWith(userA, workspace, source, 'approved');
    expect(store.resolveAgentTool).toBeUndefined();
    expect((await handler(request({ action: 'v3.tools.list', workspaceId: workspace }))).status).toBe(400);
  });

  it('confirme une tâche d’automatisation uniquement via le protocole et le store scoped', async () => {
    const { handler, store } = fixture();
    store.getWorkspaceProtocol = vi.fn(async () => 'business-workspace-v3');
    const body = { action: 'v3.automation.task.confirm', workspaceId: workspace, playbookId: conversationA,
      sourceCategory: 'bg_module_order_cart_recovery', sourceId: source, previewDay: '2026-11-13',
      expectedPlaybook: { status: 'actif', trigger: 'panier_abandonne' }, expectedSource: { status: 'panier' },
      task: { status: 'a_faire', title: 'Relance', sourceRecordId: source }, user_id: userB };
    expect((await handler(request({ ...body, action: 'automation.task.confirm' }))).status).toBe(400);
    expect((await handler(request(body))).status).toBe(503);
    store.confirmAutomationTask = vi.fn(async () => ({ taskId: requestA, created: true }));
    for (const invalid of [
      { previewDay: '2026-02-30' }, { sourceCategory: 'growth_prospect' },
      { sourceId: 'invalid' }, { expectedSource: [] }, { task: {} }, { workspaceId: null },
    ]) expect((await handler(request({ ...body, ...invalid }))).status).toBe(400);
    expect(store.confirmAutomationTask).not.toHaveBeenCalled();
    const response = await handler(request(body));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { taskId: requestA, created: true } });
    expect(store.confirmAutomationTask).toHaveBeenCalledWith(userA, workspace, conversationA, body.sourceCategory, source, body.previewDay, body.expectedPlaybook, body.expectedSource, body.task);
    expect(store.createModuleRecord).not.toHaveBeenCalled();
    for (const [message, code] of [
      ['automation source changed', 'AUTOMATION_SOURCE_CHANGED'],
      ['automation source no longer eligible', 'AUTOMATION_SOURCE_CHANGED'],
      ['automation preview expired', 'AUTOMATION_PREVIEW_EXPIRED'],
    ]) {
      vi.mocked(store.confirmAutomationTask).mockRejectedValueOnce(new Error(message));
      const failed = await handler(request(body));
      expect(failed.status).toBe(409);
      expect(await failed.json()).toMatchObject({ error: { code } });
    }
  });

  it('isole toutes les opérations d’intégration et refuse le repli global', async () => {
    const { handler, store } = fixture();
    store.getWorkspaceProtocol = vi.fn(async () => 'business-workspace-v3');
    store.listIntegrationConnections = vi.fn(async () => [{ status: 'global' }]);
    store.requestIntegrationConnection = vi.fn(async () => 'pending');
    const legacyRequest = await handler(request({ action: 'integrations.request', workspaceId: workspace, connectorKey: 'shopify' }));
    expect(legacyRequest.status).toBe(409);
    expect(await legacyRequest.json()).toMatchObject({ error: { code: 'BUSINESS_GROW_UPGRADE_REQUIRED' } });
    store.cancelIntegrationRequest = vi.fn(async () => true);
    store.disconnectIntegrationConnection = vi.fn(async () => true);
    for (const action of ['list', 'request', 'cancel', 'disconnect']) {
      expect((await handler(request({ action: `v3.integrations.${action}`, workspaceId: workspace, connectorKey: 'shopify' }))).status).toBe(503);
    }
    expect(store.listIntegrationConnections).not.toHaveBeenCalled();
    expect(store.requestIntegrationConnection).not.toHaveBeenCalled();
    expect(store.cancelIntegrationRequest).not.toHaveBeenCalled();
    expect(store.disconnectIntegrationConnection).not.toHaveBeenCalled();
    store.listScopedIntegrationConnections = vi.fn(async () => []);
    store.requestScopedIntegrationConnection = vi.fn(async () => 'pending');
    store.cancelScopedIntegrationRequest = vi.fn(async () => true);
    store.disconnectScopedIntegrationConnection = vi.fn(async () => true);
    for (const action of ['list', 'request', 'cancel', 'disconnect']) {
      expect((await handler(request({ action: `v3.integrations.${action}`, workspaceId: workspace, connectorKey: 'shopify', user_id: userB }))).status).toBe(200);
    }
    expect(store.listScopedIntegrationConnections).toHaveBeenCalledWith(userA, workspace);
    expect(store.requestScopedIntegrationConnection).toHaveBeenCalledWith(userA, workspace, 'shopify');
    expect(store.cancelScopedIntegrationRequest).toHaveBeenCalledWith(userA, workspace, 'shopify');
    expect(store.disconnectScopedIntegrationConnection).toHaveBeenCalledWith(userA, workspace, 'shopify');
    expect((await handler(request({ action: 'v3.integrations.request', workspaceId: workspace, connectorKey: 'invalid' }))).status).toBe(400);
  });

  it('oriente conversations, mémoire et détails vers le périmètre demandé sans repli personnel', async () => {
    const { handler, store } = fixture();
    store.listScopedConversations = vi.fn(async () => [{ id: conversationA }]);
    store.getScopedMemory = vi.fn(async () => ({ consent: true, profile: { company: 'A' }, items: [] }));
    store.listScopedRecentRequests = vi.fn(async () => [{ id: requestA }]);
    store.listRecentRequests = vi.fn(async () => [{ id: 'global' }]);
    const conv = await handler(request({ action: 'conversations.list', workspaceId: workspace, user_id: userB }));
    const mem = await handler(request({ action: 'memory.get', workspaceId: workspace }));
    const history = await handler(request({ action: 'requests.list', workspaceId: workspace }));
    expect([conv.status, mem.status, history.status]).toEqual([200, 200, 200]);
    expect(store.listScopedConversations).toHaveBeenCalledWith(userA, workspace);
    expect(store.getScopedMemory).toHaveBeenCalledWith(userA, workspace);
    expect(store.listScopedRecentRequests).toHaveBeenCalledWith(userA, workspace, 25);
    expect(store.listConversations).not.toHaveBeenCalled();
    expect(store.getMemory).not.toHaveBeenCalled();
    expect(store.listRecentRequests).not.toHaveBeenCalled();
    expect(await history.json()).toMatchObject({ data: { requests: [{ id: requestA }] } });
  });

  it('échoue de façon fermée si les services scoped sont indisponibles ou le workspace invalide', async () => {
    const { handler, store } = fixture();
    for (const action of ['conversations.list', 'requests.list', 'memory.get']) {
      const unavailable = await handler(request({ action, workspaceId: workspace }));
      expect(unavailable.status).toBe(503);
      expect(await unavailable.json()).toMatchObject({ error: { code: 'AGENT_UNAVAILABLE' } });
      const invalid = await handler(request({ action, workspaceId: 'not-a-uuid' }));
      expect(invalid.status).toBe(400);
    }
    expect(store.listConversations).not.toHaveBeenCalled();
    expect(store.getMemory).not.toHaveBeenCalled();
  });

  it('transmet le scope aux mutations des modules et de la mémoire', async () => {
    const { handler, store } = fixture();
    store.listScopedModuleRecords = vi.fn(async () => []);
    store.createScopedModuleRecord = vi.fn(async () => source);
    store.updateScopedModuleRecord = vi.fn(async () => true);
    store.deleteScopedModuleRecord = vi.fn(async () => true);
    store.putScopedMemoryItem = vi.fn(async () => source);
    const base = { action: 'modules.records', category: 'bg_module_payment_recovery', workspaceId: workspace };
    expect((await handler(request({ ...base, op: 'create', data: { amount: 123 }, dedupeKey: 'dedupe' }))).status).toBe(200);
    expect((await handler(request({ ...base, op: 'update', recordId: source, data: { status: 'paye' } }))).status).toBe(200);
    expect((await handler(request({ ...base, op: 'delete', recordId: source }))).status).toBe(200);
    expect((await handler(request({ action: 'memory.item.put', workspaceId: workspace, category: 'goals', content: { text: 'objectif' } }))).status).toBe(200);
    expect(store.createScopedModuleRecord).toHaveBeenCalledWith(userA, workspace, base.category, { amount: 123 }, 'dedupe');
    expect(store.updateScopedModuleRecord).toHaveBeenCalledWith(userA, workspace, base.category, source, { status: 'paye' });
    expect(store.deleteScopedModuleRecord).toHaveBeenCalledWith(userA, workspace, base.category, source);
    expect(store.putScopedMemoryItem).toHaveBeenCalledWith(userA, workspace, null, 'goals', { text: 'objectif' });
    expect(store.createModuleRecord).not.toHaveBeenCalled();
    expect(store.putMemoryItem).not.toHaveBeenCalled();
  });

  it('calcule un rapport sans fournisseur, ne sauvegarde que sur demande et valide période et idempotence', async () => {
    const { handler, store } = fixture();
    store.getBusinessSnapshot = vi.fn(async () => snapshot);
    store.saveAgentReport = vi.fn(async (_u, _w, _t, _f, _to, _key, report) => ({ report, created: true }));
    store.listAgentReports = vi.fn(async () => [{ id: source }]);
    const args = { action: 'agent.report', workspaceId: workspace, reportType: 'recovery', from: '2026-01-01', to: '2026-11-13' };
    const analyzed = await handler(request(args));
    expect(analyzed.status).toBe(200);
    const result = await analyzed.json() as { data: { saved: boolean; report: { recommendations: Array<{ kind: string }> } } };
    expect(result.data.saved).toBe(false);
    expect(result.data.report.recommendations.map((item) => item.kind)).toContain('invoice_overdue');
    expect(store.getBusinessSnapshot).toHaveBeenCalledWith(userA, workspace);
    expect(store.saveAgentReport).not.toHaveBeenCalled();
    const badSave = await handler(request({ ...args, save: true }));
    expect(badSave.status).toBe(400);
    expect(store.saveAgentReport).not.toHaveBeenCalled();
    const saved = await handler(request({ ...args, save: true, idempotencyKey }));
    expect(saved.status).toBe(200);
    expect(store.saveAgentReport).toHaveBeenCalledWith(userA, workspace, 'recovery', args.from, args.to, idempotencyKey, expect.objectContaining({ type: 'recovery' }));
    expect((await handler(request({ action: 'agent.reports.list', workspaceId: workspace }))).status).toBe(200);
    expect(store.listAgentReports).toHaveBeenCalledWith(userA, workspace);
    expect((await handler(request({ ...args, from: '2026-01-01', to: '2027-01-02' }))).status).toBe(400);
    expect((await handler(request({ ...args, reportType: 'sql arbitraire' }))).status).toBe(400);
  });

  it('supprime uniquement le rapport du compte et de l’entreprise autorisés', async () => {
    const { handler, store } = fixture();
    store.deleteAgentReport = vi.fn(async () => true);
    const invalid = await handler(request({ action: 'agent.reports.delete', workspaceId: workspace, reportId: 'invalid' }));
    expect(invalid.status).toBe(400);
    expect(store.deleteAgentReport).not.toHaveBeenCalled();
    const deleted = await handler(request({ action: 'agent.reports.delete', workspaceId: workspace, reportId: source, user_id: userB }));
    expect(deleted.status).toBe(200);
    expect(await deleted.json()).toMatchObject({ data: { deleted: true } });
    expect(store.deleteAgentReport).toHaveBeenCalledWith(userA, workspace, source);
    vi.mocked(store.deleteAgentReport).mockResolvedValueOnce(false);
    const missing = await handler(request({ action: 'agent.reports.delete', workspaceId: otherWorkspace, reportId: source }));
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ error: { code: 'REPORT_NOT_FOUND' } });
  });

  it('exige une confirmation explicite pour importer l’historique et transmet le scope', async () => {
    const { handler, store } = fixture();
    store.importLegacyMemory = vi.fn(async () => ({ importedItems: 1, importedProfile: false }));
    const rejected = await handler(request({ action: 'memory.legacy.import', workspaceId: workspace, confirmed: 'true' }));
    expect(rejected.status).toBe(400);
    expect(store.importLegacyMemory).not.toHaveBeenCalled();
    const accepted = await handler(request({ action: 'memory.legacy.import', workspaceId: workspace, confirmed: true }));
    expect(accepted.status).toBe(200);
    expect(store.importLegacyMemory).toHaveBeenCalledWith(userA, workspace);
    expect(await accepted.json()).toMatchObject({ data: { importedItems: 1, importedProfile: false } });
  });

  it('prépare une proposition sans créer de tâche, puis exige une décision humaine et propage une source modifiée', async () => {
    const { handler, store } = fixture();
    store.proposeAgentTask = vi.fn(async () => ({ id: source, status: 'pending_approval' }));
    store.resolveAgentTool = vi.fn(async () => { throw new Error('agent source changed'); });
    const proposed = await handler(request({ action: 'agent.task.propose', workspaceId: workspace, conversationId: conversationA, sourceCategory: 'bg_module_payment_recovery', sourceRecordId: source, idempotencyKey }));
    expect(proposed.status).toBe(200);
    expect(store.proposeAgentTask).toHaveBeenCalledWith(userA, workspace, conversationA, 'bg_module_payment_recovery', source, idempotencyKey);
    // Parité bg2_* : une fiche des 18 fonctionnalités peut aussi être source.
    const proposedBg2 = await handler(request({ action: 'agent.task.propose', workspaceId: workspace, conversationId: conversationA, sourceCategory: 'bg2_proofs', sourceRecordId: source, idempotencyKey }));
    expect(proposedBg2.status).toBe(200);
    expect(store.proposeAgentTask).toHaveBeenCalledWith(userA, workspace, conversationA, 'bg2_proofs', source, idempotencyKey);
    expect(store.createModuleRecord).not.toHaveBeenCalled();
    expect(store.resolveAgentTool).not.toHaveBeenCalled();
    const noDecision = await handler(request({ action: 'tools.resolve', executionId: source }));
    expect(noDecision.status).toBe(400);
    const conflict = await handler(request({ action: 'tools.resolve', executionId: source, decision: 'approved' }));
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toMatchObject({ error: { code: 'AGENT_SOURCE_CHANGED' } });
    expect(store.resolveAgentTool).toHaveBeenCalledWith(userA, source, 'approved');
  });

});
/* -------------------------------------------------------------------------- */
/* Import & Connect — abonnement SORAHNEX Grow requis                       */
/* -------------------------------------------------------------------------- */

describe('SORAHNEX Grow — Import & Connect exige un abonnement actif', () => {
  /**
   * Ces tests portent sur la DEUXIÈME surface d'Import & Connect : les
   * connexions de boutique passent par `business-grow` (`integrations.*`), pas
   * par `store-import`. Une garde posée seulement sur l'import produits
   * laisserait le chemin le plus sensible ouvert.
   */
  const workspace = '11111111-1111-4111-8111-111111111111';

  /**
   * Connecteurs de boutique réellement enregistrés aujourd'hui.
   * `prestashop` et `opencart` sont au programme (Phase C/D) mais ne sont pas
   * encore des connecteurs acceptés : les annoncer ici reviendrait à tester
   * une fonctionnalité qui n'existe pas. Le test dédié plus bas documente
   * explicitement cet état.
   */
  const boutiques = ['shopify', 'woocommerce'];

  type Access = { allowed: boolean; reason?: string; status?: string | null };

  /** Fixture dont on pilote l'état d'abonnement. */
  function withAccess(access: Access) {
    const base = fixture();
    base.store.getWorkspaceProtocol = vi.fn(async () => 'business-workspace-v3');
    base.dependencies.checkImportConnectAccess = vi.fn(async () => ({
      status: null, planKey: null, currentPeriodEnd: null, ...access,
    })) as never;
    for (const action of ['list', 'request', 'cancel', 'disconnect'] as const) {
      if (action === 'list') {
        base.store.listScopedIntegrationConnections = vi.fn(async () => []);
      } else {
        const nom = `${{ request: 'request', cancel: 'cancel', disconnect: 'disconnect' }[action]}ScopedIntegrationConnection` as
          'requestScopedIntegrationConnection' | 'cancelScopedIntegrationRequest' | 'disconnectScopedIntegrationConnection';
        base.store[nom] = vi.fn(async () => (action === 'request' ? 'pending' : true)) as never;
      }
    }
    return { ...base, handler: createBusinessGrowHandler(base.dependencies) };
  }

  it('refuse chaque opération de connexion de boutique sans abonnement', async () => {
    const { handler } = withAccess({ allowed: false, reason: 'NO_SUBSCRIPTION', status: null });
    const liste = await handler(request({ action: 'v3.integrations.list', workspaceId: workspace }));
    expect(liste.status).toBe(403);
    for (const connectorKey of boutiques) {
      for (const action of ['request', 'cancel', 'disconnect']) {
        const res = await handler(request({ action: `v3.integrations.${action}`, workspaceId: workspace, connectorKey }));
        expect([action, connectorKey, res.status]).toEqual([action, connectorKey, 403]);
        expect(await res.json()).toMatchObject({ error: { code: 'BUSINESS_GROW_SUBSCRIPTION_REQUIRED' } });
      }
    }
  });

  it('explique le refus sans divulguer si des boutiques sont déjà connectées', async () => {
    const { handler, store } = withAccess({ allowed: false, reason: 'SUBSCRIPTION_EXPIRED', status: 'active' });
    store.listScopedIntegrationConnections = vi.fn(async () => [{ connector_key: 'woocommerce', status: 'connected' }]);
    const res = await handler(request({ action: 'v3.integrations.list', workspaceId: workspace }));
    const payload = await res.json() as { error: Record<string, unknown> };
    expect(res.status).toBe(403);
    expect(payload.error).toMatchObject({
      code: 'BUSINESS_GROW_SUBSCRIPTION_REQUIRED',
      reason: 'SUBSCRIPTION_EXPIRED',
    });
    // Ni la liste, ni le nombre, ni la plateforme ne filtrent.
    expect(JSON.stringify(payload)).not.toContain('woocommerce');
    expect(JSON.stringify(payload)).not.toContain('connector_key');
    expect(store.listScopedIntegrationConnections).not.toHaveBeenCalled();
  });

  it('n’enregistre aucune demande quand l’abonnement ne couvre pas l’instant', async () => {
    const { handler, store } = withAccess({ allowed: false, reason: 'SUBSCRIPTION_EXPIRED' });
    await handler(request({ action: 'v3.integrations.request', workspaceId: workspace, connectorKey: 'woocommerce' }));
    // L'expiration en cours de session : c'est le serveur qui la constate, la
    // demande n'a jamais atteint la base.
    expect(store.requestScopedIntegrationConnection).not.toHaveBeenCalled();
  });

  it('refuse l’appel direct à l’API sans passer par l’interface', async () => {
    const { handler } = withAccess({ allowed: false, reason: 'NO_SUBSCRIPTION' });
    // Aucun champ « subscription » n'est lu : même en le fournissant, refus.
    const res = await handler(request({
      action: 'v3.integrations.request',
      workspaceId: workspace,
      connectorKey: 'shopify',
      subscription: 'active',
      is_subscriber: true,
      allowed: true,
    }));
    expect(res.status).toBe(403);
  });

  it('échoue fermé si le contrôle d’abonnement est absent ou en panne', async () => {
    const absent = fixture();
    delete (absent.dependencies as { checkImportConnectAccess?: unknown }).checkImportConnectAccess;
    const sansDependance = createBusinessGrowHandler(absent.dependencies);
    const panne = fixture();
    panne.dependencies.checkImportConnectAccess = vi.fn(async () => { throw new Error('db down'); }) as never;
    const enPanne = createBusinessGrowHandler(panne.dependencies);

    for (const handler of [sansDependance, enPanne]) {
      const res = await handler(request({ action: 'v3.integrations.list', workspaceId: workspace }));
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({ error: { code: 'IMPORT_ACCESS_UNAVAILABLE' } });
    }
  });

  it('laisse passer un abonné payé et actif', async () => {
    const { handler, store } = withAccess({ allowed: true, reason: 'OK', status: 'active' });
    expect((await handler(request({ action: 'v3.integrations.list', workspaceId: workspace }))).status).toBe(200);
    expect((await handler(request({ action: 'v3.integrations.request', workspaceId: workspace, connectorKey: 'woocommerce' }))).status).toBe(200);
    expect(store.requestScopedIntegrationConnection).toHaveBeenCalledWith(userA, workspace, 'woocommerce');
  });

  it('ne restreint pas les connecteurs sociaux, hors périmètre du module', async () => {
    const { handler, store, dependencies } = withAccess({ allowed: false, reason: 'NO_SUBSCRIPTION' });
    // `facebook` relève du catalogue SORAHNEX Grow historique : on ne casse pas
    // une fonctionnalité existante en la soumettant à un abonnement qu'elle
    // n'a jamais exigé.
    const res = await handler(request({ action: 'v3.integrations.request', workspaceId: workspace, connectorKey: 'facebook' }));
    expect(res.status).toBe(200);
    expect(store.requestScopedIntegrationConnection).toHaveBeenCalledWith(userA, workspace, 'facebook');
    expect(dependencies.checkImportConnectAccess).not.toHaveBeenCalled();
  });

  it('n’utilise que l’identité du jeton, jamais celle du corps', async () => {
    const { handler, dependencies } = withAccess({ allowed: true, reason: 'OK' });
    await handler(request({ action: 'v3.integrations.list', workspaceId: workspace, user_id: userB }));
    // Une seule identité vérifiée : celle de GoTrue.
    expect(dependencies.checkImportConnectAccess).toHaveBeenCalledWith(userA);
    expect(dependencies.checkImportConnectAccess).toHaveBeenCalledTimes(1);
  });

  it('n’accepte pas encore PrestaShop ni OpenCart comme connecteurs (état réel)', async () => {
    const { handler } = withAccess({ allowed: true, reason: 'OK', status: 'active' });
    // Documente l'état attendu tant que la Phase C/D n'a pas livré ces
    // connecteurs : un abonné reçoit « connecteur inconnu », pas un succès
    // fictif. Ce test doit être remplacé quand ils seront enregistrés.
    for (const connectorKey of ['prestashop', 'opencart']) {
      const res = await handler(request({ action: 'v3.integrations.request', workspaceId: workspace, connectorKey }));
      expect([connectorKey, res.status]).toEqual([connectorKey, 400]);
      expect(await res.json()).toMatchObject({ error: { code: 'INVALID_CONNECTOR' } });
    }
  });
});


