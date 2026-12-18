import { describe, expect, it, vi } from 'vitest';
import { createHandler } from '../supabase/functions/studio-runtime/handler';

const MODEL = 'flux-3-video-extend';
const MODEL_ID = '11111111-1111-4111-8111-111111111111';
const inputSchema = {
  schemas: { input_data: {
    type: 'object', endpoint_url: MODEL,
    properties: {
      prompt: { type: 'string' }, video_url: { type: 'string', format: 'uri' },
      duration: { type: 'number' },
    },
    required: ['prompt', 'video_url'],
  } },
};
const outputSchema = { schemas: { properties: { output: { type: 'array', items: { type: 'string', format: 'uri' } } } } };
const detail = {
  name: MODEL, input_schema: inputSchema, output_schema: outputSchema,
  endpoint: `/api/v1/${MODEL}`, endpoint_url: MODEL,
  cost: 0.25, cost_currency: 'USD', cost_strategy: 'flux_3_video_extend',
  dynamic_pricing: true, estimate_endpoint: `/api/v1/models/${MODEL}/estimate-cost`,
};
const openapi = {
  paths: {
    [`/api/v1/${MODEL}`]: { post: { operationId: 'extend_video', tags: ['Video: Edit & Effects'] } },
    '/api/v1/predictions/{id}/result': { get: { operationId: 'prediction_result' } },
  },
};
const runtimeModel = {
  id: MODEL_ID, provider_model_id: MODEL, category: 'Video to Video', spec_hash: 'fresh-hash',
  input_schema: inputSchema, output_schema: outputSchema,
  endpoint_evidence: { endpoint: `/api/v1/${MODEL}`, endpoint_url: MODEL },
  provider_enabled: true, coming_soon: false, public_catalog_present: true, account_access: 'available',
  metadata: { family: 'flux-3', group_of: 'video' },
};

const request = () => new Request('https://local', {
  method: 'POST', headers: { 'x-reelora-worker-token': 'worker-token' },
  body: JSON.stringify({ action: 'worker', task: 'details', limit: 5 }),
});
const env = (key: string) => key === 'SUPABASE_URL' ? 'https://project.supabase.co'
  : key === 'MUAPI_API_KEY' ? ''
  : 'configured';

describe('worker details — synchronisation sans état partiel', () => {
  it('n’enregistre aucune fiche et ne prépare rien si OpenAPI est indisponible', async () => {
    const calls: string[] = [];
    const fetcher = vi.fn(async (url: any) => {
      const value = String(url);
      calls.push(value);
      if (value === 'https://api.muapi.ai/openapi.json') throw new Error('openapi timeout');
      if (value.includes('/rest/v1/rpc/reelora_worker_token')) return Response.json('worker-token');
      if (value.includes('/rest/v1/rpc/studio_muapi_detail_candidates')) return Response.json([{ provider_model_id: MODEL }]);
      if (value === `https://api.muapi.ai/api/v1/models/${MODEL}`) return Response.json(detail);
      throw new Error('Unexpected request: ' + value);
    });
    const handler = createHandler({ env, fetcher, download: vi.fn() });
    const response = await handler(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      attempted: 1, saved: 0, failed: 0, deferred: 1, recalibrated: 0,
      error: 'openapi_unavailable', runtime: {},
    });
    expect(calls.some(u => u.includes('studio_save_muapi_detail'))).toBe(false);
    expect(calls.some(u => u.includes('studio_save_integration'))).toBe(false);
    expect(calls.some(u => u.includes('studio_prepare_runtime_batch'))).toBe(false);
  });

  it('enchaîne fiche, recalcul et préparation sur plusieurs passages, sans appel payant', async () => {
    const calls: string[] = [];
    const fetcher = vi.fn(async (url: any, init?: RequestInit) => {
      const value = String(url);
      const method = init?.method ?? 'GET';
      calls.push(`${method} ${value}`);
      if (value === 'https://api.muapi.ai/openapi.json') return Response.json(openapi);
      if (value === `https://api.muapi.ai/api/v1/models/${MODEL}`) {
        expect(method).toBe('GET');
        return Response.json(detail);
      }
      if (value.includes('/rest/v1/rpc/reelora_worker_token')) return Response.json('worker-token');
      if (value.includes('/rest/v1/rpc/studio_muapi_detail_candidates')) return Response.json([{ provider_model_id: MODEL }]);
      if (value.includes('/rest/v1/rpc/studio_save_muapi_detail')) return Response.json(true);
      if (value.includes('/rest/v1/rpc/studio_runtime_model')) return Response.json(runtimeModel);
      if (value.includes('/rest/v1/rpc/studio_save_integration')) return Response.json(true);
      if (value.includes('/rest/v1/rpc/studio_prepare_runtime_batch')) return Response.json({ scanned: 2, enabled: 2 });
      throw new Error('Unexpected request: ' + method + ' ' + value);
    });
    const handler = createHandler({ env, fetcher, download: vi.fn() });
    for (let pass = 0; pass < 3; pass++) {
      calls.length = 0;
      const response = await handler(request());
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        attempted: 1, saved: 1, failed: 0, recalibrated: 1, not_recalibrated: 0,
        runtime: { scanned: 2, enabled: 2 },
      });
      const order = ['studio_save_muapi_detail', 'studio_runtime_model', 'studio_save_integration', 'studio_prepare_runtime_batch']
        .map(name => calls.findIndex(call => call.includes(name)));
      expect(order.every(index => index >= 0)).toBe(true);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
      expect(calls.some(call => /studio_runtime_start|studio_extension_start|issue_quote|wallet|predictions\/[^/]+\/result/.test(call))).toBe(false);
    }
  });
});
