// SORAHNEX AI CORE — mémoire persistante de l'agent (SORAHNEX Grow).
//
// Verrouille : (1) l'extraction heuristique des DÉCLARATIONS explicites
// (jamais la conversation entière), (2) l'injection de la mémoire dans le
// prompt système (seulement avec consentement), (3) les actions de contrôle
// utilisateur (recherche/listing/effacement) et (4) le versionnement
// (une déclaration répétée remplace l'ancienne, pas de duplication).
import { describe, expect, it, vi } from 'vitest';
import {
  createBusinessGrowHandler,
  type BusinessGrowDependencies,
  type BusinessGrowStore,
} from '../supabase/functions/business-grow/handler';
import type { AgentMemoryItem } from '../supabase/functions/business-grow/intelligence';

const userA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const convA = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const wsA = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

function fixture(overrides: {
  consent?: boolean;
  memories?: AgentMemoryItem[];
} = {}) {
  const searchAgentMemory = vi.fn(async () => (overrides.memories ?? []));
  const saveAgentMemory = vi.fn(async (_u: string, _w: string | null, _c: string, _t: string, _content: string, _conf: string, _src: string, _sup?: string | null) => 'mem-new-id');
  const listAgentMemories = vi.fn(async () => (overrides.memories ?? []));
  const forgetAgentMemory = vi.fn(async () => true);
  const store: BusinessGrowStore = {
    listConversations: vi.fn(async () => []),
    listMessages: vi.fn(async () => []),
    createConversation: vi.fn(async () => convA),
    renameConversation: vi.fn(async () => true),
    deleteConversation: vi.fn(async () => true),
    getMemory: vi.fn(async () => ({ consent: overrides.consent ?? false, items: [] })),
    setMemoryConsent: vi.fn(async () => ({})),
    saveMemoryProfile: vi.fn(async () => undefined),
    putMemoryItem: vi.fn(async () => 'ffffffff-ffff-4fff-8fff-ffffffffffff'),
    deleteMemoryItem: vi.fn(async () => true),
    searchAgentMemory,
    saveAgentMemory,
    listAgentMemories,
    forgetAgentMemory,
  };
  const dependencies: BusinessGrowDependencies = {
    store,
    getUserId: vi.fn(async (authorization) => authorization === 'Bearer valid-user-session' ? userA : null),
    allowedOrigins: ['https://reelora.test'],
  };
  return { store, searchAgentMemory, saveAgentMemory, listAgentMemories, forgetAgentMemory, handler: createBusinessGrowHandler(dependencies) };
}

function request(body: unknown) {
  return new Request('https://edge.test/business-grow', {
    method: 'POST',
    headers: { Authorization: 'Bearer valid-user-session', Origin: 'https://reelora.test', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('actions agentMemory (contrôle utilisateur)', () => {
  it('recherche dans la mémoire agent (périmètre utilisateur)', async () => {
    const { handler, searchAgentMemory } = fixture({ memories: [{ id: 'm1', category: 'company', title: 't', content: 'c', confidence: 'fact' }] });
    const res = await handler(request({ action: 'agentMemory.search', query: 'budget', workspaceId: wsA }));
    expect(res.status).toBe(200);
    expect(searchAgentMemory).toHaveBeenCalledWith(userA, wsA, 'budget', 8);
    const body = await res.json();
    expect(body.data.memories).toHaveLength(1);
  });

  it('liste les mémoires (catégorie optionnelle)', async () => {
    const { handler, listAgentMemories } = fixture();
    const res = await handler(request({ action: 'agentMemory.list', category: 'decision' }));
    expect(res.status).toBe(200);
    expect(listAgentMemories).toHaveBeenCalledWith(userA, null, 'decision', 20);
  });

  it('efface une mémoire (correction + effacement)', async () => {
    const memoryId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const { handler, forgetAgentMemory } = fixture();
    const res = await handler(request({ action: 'agentMemory.forget', memoryId }));
    expect(res.status).toBe(200);
    expect(forgetAgentMemory).toHaveBeenCalledWith(userA, memoryId);
    const body = await res.json();
    expect(body.data.forgotten).toBe(true);
  });

  it('valide les identifiants (uuid requis)', async () => {
    const { handler, forgetAgentMemory } = fixture();
    const res = await handler(request({ action: 'agentMemory.forget', memoryId: 'pas-un-uuid' }));
    expect(res.status).toBe(400);
    expect(forgetAgentMemory).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Flux messages.send : lecture (consentement) + mémorisation versionnée
// ---------------------------------------------------------------------------