import { describe, expect, it, vi } from 'vitest';
import { createOpenAiCompatibleAdapter } from '../supabase/functions/_shared/ai-core/adapters';
import { callProvider } from '../supabase/functions/business-grow/providers';
import type { AiToolDefinition } from '../supabase/functions/_shared/ai-core/types';

const OUTIL: AiToolDefinition = {
  name: 'lire_enregistrements',
  description: 'Lit les enregistrements réels d’une catégorie.',
  parameters: {
    type: 'object',
    properties: { categorie: { type: 'string' } },
    required: ['categorie'],
  },
};

describe('Adaptateur OpenAI — outils natifs', () => {
  const adapter = createOpenAiCompatibleAdapter('test', 'https://api.test/v1/chat/completions');

  it('déclare les outils en function calling dans le corps de requête', () => {
    const requete = adapter.buildRequest({
      credentials: { apiKey: 'secret-test' },
      model: 'modele-test',
      messages: [{ role: 'user', content: 'Cherche mon client.' }],
      options: { tools: [OUTIL] },
    });
    const body = requete.body as { tools?: unknown; tool_choice?: string };
    expect(body.tool_choice).toBe('auto');
    expect(body.tools).toEqual([
      {
        type: 'function',
        function: { name: 'lire_enregistrements', description: OUTIL.description, parameters: OUTIL.parameters },
      },
    ]);
  });

  it('sans outils déclarés, le corps reste inchangé (compatibilité historique)', () => {
    const requete = adapter.buildRequest({
      credentials: { apiKey: 'secret-test' },
      model: 'modele-test',
      messages: [{ role: 'user', content: 'Bonjour.' }],
    });
    const body = requete.body as { tools?: unknown };
    expect(body.tools).toBeUndefined();
  });

  it('émet les messages tool et les tool_calls assistant dans la boucle', () => {
    const requete = adapter.buildRequest({
      credentials: { apiKey: 'secret-test' },
      model: 'modele-test',
      messages: [
        { role: 'user', content: 'Cherche.' },
        { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'lire_enregistrements', arguments: { categorie: 'bg_module_crm_contacts' } }] },
        { role: 'tool', toolCallId: 'c1', content: '{"nombre":1}' },
      ],
      options: { tools: [OUTIL] },
    });
    const body = requete.body as { messages: Record<string, unknown>[] };
    const assistant = body.messages[1];
    expect(assistant.tool_calls).toEqual([
      { id: 'c1', type: 'function', function: { name: 'lire_enregistrements', arguments: '{"categorie":"bg_module_crm_contacts"}' } },
    ]);
    expect(body.messages[2]).toEqual({ role: 'tool', tool_call_id: 'c1', content: '{"nombre":1}' });
  });

  it('parse les tool_calls d’une réponse, même à contenu vide', () => {
    const parsed = adapter.parse({
      choices: [{
        message: {
          content: null,
          tool_calls: [{
            id: 'call-9', type: 'function',
            function: { name: 'rechercher_contact', arguments: '{"requete":"Aïcha"}' },
          }],
        },
      }],
      usage: { prompt_tokens: 12, completion_tokens: 4 },
    });
    expect(parsed.content).toBe('');
    expect(parsed.toolCalls).toEqual([
      { id: 'call-9', name: 'rechercher_contact', arguments: { requete: 'Aïcha' } },
    ]);
    expect(parsed.inputTokens).toBe(12);
  });

  it('une réponse vide sans appels reste une erreur explicite', () => {
    expect(() => adapter.parse({ choices: [{ message: { content: '   ' } }] })).toThrowError(/AI_EMPTY_RESPONSE/);
  });

  it('des arguments JSON invalides deviennent un objet vide, jamais une exception', () => {
    const parsed = adapter.parse({
      choices: [{ message: { content: 'ok', tool_calls: [{ id: 'c', function: { name: 'x', arguments: '{pas json' } }] } }],
    });
    expect(parsed.toolCalls).toEqual([{ id: 'c', name: 'x', arguments: {} }]);
  });
});

describe('callProvider (Grow) — remonte les appels d’outils', () => {
  it('parse les tool_calls via le fetcher injecté et les déclare dans la requête', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      choices: [{
        message: {
          content: '',
          tool_calls: [{
            id: 'call-1', type: 'function',
            function: { name: 'lire_enregistrements', arguments: '{"categorie":"bg_module_sales_invoices"}' },
          }],
        },
      }],
      usage: { prompt_tokens: 9, completion_tokens: 3 },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));

    const result = await callProvider(
      'groq',
      { apiKey: 'secret-test', model: 'modele-test', baseUrl: 'https://api.test/v1' },
      [{ role: 'user', content: 'Liste mes factures.' }],
      fetcher as unknown as typeof fetch,
      { tools: [OUTIL] },
    );

    expect(result.toolCalls).toEqual([
      { id: 'call-1', name: 'lire_enregistrements', arguments: { categorie: 'bg_module_sales_invoices' } },
    ]);
    const init = (fetcher.mock.calls[0] as unknown[])[1] as RequestInit;
    const body = JSON.parse(String(init.body)) as { tools?: unknown[] };
    expect(body.tools).toHaveLength(1);
  });
});
