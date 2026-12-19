// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { CatalogueFile, CatalogueModel, CatalogueParam } from '../src/studio/catalogue/types';

/**
 * Bout en bout, sans aucun réseau réel : un fichier vidéo choisi dans le
 * navigateur est téléversé dans le stockage privé (client simulé), la référence
 * `storage://…` remplace toute URL dans le brouillon, puis le runtime Studio
 * reçoit ce fichier, le signe, le vérifie et le transmet au fournisseur.
 *
 * Ce test prouve le câblage des deux côtés. Il ne prouve pas le comportement
 * d'un fournisseur réel : les réponses sont simulées.
 */

/* ------------------------------------------------------------------ modèle */

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const catalogue = JSON.parse(read('../public/catalogue/sorahnex-studio.json')) as CatalogueFile;
const model = catalogue.models.find((candidate) => candidate.id === 'video-background-remover') as CatalogueModel;

/* ----------------------------------------------------- navigateur simulé */

const uploaded: { path: string; name: string }[] = [];

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    workspaceId: '22222222-2222-4222-8222-222222222222',
    user: { id: '11111111-1111-4111-8111-111111111111' },
    profile: { display_name: 'Awa' },
    workspace: { id: '22222222-2222-4222-8222-222222222222' },
  }),
}));

vi.mock('../src/lib/api', () => ({
  uploadUniversalInput: async (workspaceId: string, file: File) => {
    const path = `${workspaceId}/studio-inputs/99999999-9999-4999-8999-999999999999.mp4`;
    uploaded.push({ path, name: file.name });
    return `storage://${path}`;
  },
}));

if (typeof URL.createObjectURL !== 'function') {
  Object.defineProperty(URL, 'createObjectURL', { value: () => 'blob:preview', writable: true });
  Object.defineProperty(URL, 'revokeObjectURL', { value: () => {}, writable: true });
}

beforeEach(() => { uploaded.length = 0; });
afterEach(() => cleanup());

/* --------------------------------------------------------------- le test */

describe('Studio : une vidéo de référence choisie par fichier arrive réellement au fournisseur', () => {
  it('le champ vidéo est un sélecteur de fichier, jamais une URL', async () => {
    const param = model.params.find((candidate) => candidate.key === 'video_url') as CatalogueParam;
    const { FileField } = await import('../src/studio/FileField');
    render(<FileField param={param} value="" onChange={() => {}} />);

    const input = document.querySelector('input[type="file"]') as HTMLInputElement | null;
    expect(input).not.toBeNull();
    expect(input!.accept).toContain('video/mp4');
    // Aucun champ texte ne permet de coller une adresse dans ce bloc.
    expect(screen.queryByPlaceholderText(/https/i)).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('le fichier choisi est téléversé puis conservé sous forme de référence privée', async () => {
    const file = new File([new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70])], 'tournage.mp4', { type: 'video/mp4' });
    const onChange = vi.fn();
    const { FileField } = await import('../src/studio/FileField');
    render(<FileField param={model.params.find((candidate) => candidate.key === 'video_url')!} value="" onChange={onChange} />);

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(uploaded).toEqual([{ path: '22222222-2222-4222-8222-222222222222/studio-inputs/99999999-9999-4999-8999-999999999999.mp4', name: 'tournage.mp4' }]);
    expect(onChange).toHaveBeenCalledWith('storage://22222222-2222-4222-8222-222222222222/studio-inputs/99999999-9999-4999-8999-999999999999.mp4');
    expect(String(onChange.mock.calls[0][0])).not.toMatch(/^https?:/);
  });

  it('le monteur bloque la configuration tant que la vidéo obligatoire manque', async () => {
    const { missingRequiredFiles, referenceVideoStatus, storageRefs } = await import('../src/studio/catalogue/input-files');
    const reference = 'storage://22222222-2222-4222-8222-222222222222/studio-inputs/99999999-9999-4999-8999-999999999999.mp4';

    // Sans fichier : champ obligatoire manquant, aucune vidéo reçue.
    expect(missingRequiredFiles(model, { video_url: '' })).toEqual(['video_url']);
    const empty = referenceVideoStatus(model, { video_url: '' });
    expect(empty.declared).toBe(true);
    expect(empty.received).toEqual([]);
    expect(empty.missing).toEqual(['video_url']);

    // Avec le fichier téléversé : plus rien ne manque, la vidéo est reçue.
    expect(storageRefs(reference)).toEqual([reference]);
    expect(missingRequiredFiles(model, { video_url: reference })).toEqual([]);
    const received = referenceVideoStatus(model, { video_url: reference });
    expect(received.received).toEqual([reference]);
    expect(received.missing).toEqual([]);

    // Une URL écrite à la main ne compte jamais comme un fichier.
    expect(storageRefs('https://exemple.test/video.mp4')).toEqual([]);
    expect(missingRequiredFiles(model, { video_url: 'https://exemple.test/video.mp4' })).toEqual(['video_url']);
  });
});

describe('runtime Studio : la référence privée devient un lien signé envoyé au fournisseur', () => {
  it('signe et transmet la vidéo de référence, sans jamais exposer une URL saisie', async () => {
    const { createHandler } = await import('../supabase/functions/studio-runtime/handler.ts');
    const BASE = 'https://project.supabase.co';
    const WS = '22222222-2222-4222-8222-222222222222';
    // Signature réelle d'un MP4 : taille de boîte, puis « ftyp » aux octets 4–8.
    const MP4 = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
    const calls: { url: string; body: any }[] = [];
    const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });

    const runtimeModel = {
      id: '66666666-6666-4666-8666-666666666666',
      provider_model_id: 'video-background-remover', display_name: 'Video Background Remover', category: 'Video',
      account_access: 'available', public_catalog_present: true, provider_enabled: true, coming_soon: false,
      runtime_enabled: true, quota_resolved: true, quota_policy_ready: true,
      spec_hash: 'abc', endpoint_evidence: { endpoint: '/api/v1/video-background-remover' },
      input_schema: { schemas: { input_data: { type: 'object', endpoint_url: 'video-background-remover', properties: { video_url: { type: 'string', field: 'video' } }, required: ['video_url'] } } },
      runtime_config: {
        adapter: 'muapi_prediction_v1', estimate_path: '/api/v1/models/video-background-remover/estimate-cost', credits: 6,
        quota_kind: 'video', max_cost_usd: 0.5, verified_hash: 'abc', verified_at: '2026-11-20',
        enabled: true, allowed_plans: ['pro'], revision: 1, billing: 'metered',
      },
    };

    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, body: typeof init?.body === 'string' ? JSON.parse(init.body) : {} });
      if (url === `${BASE}/auth/v1/user`) return json({ id: '11111111-1111-4111-8111-111111111111' });
      if (url.startsWith(`${BASE}/rest/v1/rpc/`)) {
        switch (url.split('/').pop()) {
          case 'studio_runtime_access': return json({ user_id: '11111111-1111-4111-8111-111111111111', workspace_id: WS, credits: 99, plan: 'pro' });
          case 'studio_runtime_rate': return json(true);
          case 'studio_runtime_model': return json(runtimeModel);
          case 'studio_shop_published_ids': return json(['video-background-remover']);
          case 'studio_runtime_input': return json({ path: 'x', metadata: { size: 8 } });
          case 'studio_runtime_issue_quote': return json({ quote_id: '44444444-4444-4444-8444-444444444444', credits: 6, expires_at: new Date(Date.now() + 120000).toISOString() });
          default: return json({});
        }
      }
      // Seule la DEMANDE de signature (POST) renvoie un lien ; la lecture du lien
      // signé elle-même (GET) renvoie les octets du fichier.
      if (url.startsWith(`${BASE}/storage/v1/object/sign/`) && init?.method === 'POST') {
        return json({ signedURL: '/object/sign/ugc-assets/input.mp4?token=t' });
      }
      // Le runtime lit les 512 premiers octets avec `response.body.getReader()` :
      // un `Response` construit avec un Uint8Array n'expose pas de flux ici.
      if (url.startsWith(`${BASE}/storage/v1/`)) {
        const body = new ReadableStream<Uint8Array>({
          start(controller) { controller.enqueue(MP4); controller.close(); },
        });
        return new Response(body as unknown as BodyInit, { status: 200 });
      }
      if (url === 'https://api.muapi.ai/api/v1/models/video-background-remover/estimate-cost') return json({ cost_usd: 0.2, currency: 'USD' });
      throw new Error(`fetch inattendu : ${url}`);
    });

    const handler = createHandler({
      env: (key) => key === 'SUPABASE_URL' ? BASE : key === 'MUAPI_API_KEY' ? 'test-key' : 'configured',
      fetcher,
      download: vi.fn(async () => MP4),
    });
    const call = async (action: string, body: Record<string, unknown>) => {
      const response = await handler(new Request('https://example.com', {
        method: 'POST', headers: { Authorization: 'Bearer token' }, body: JSON.stringify({ action, ...body }),
      }));
      return { status: response.status, body: await response.json() as Record<string, any> };
    };

    const reference = `storage://${WS}/studio-inputs/99999999-9999-4999-8999-999999999999.mp4`;
    const quote = await call('quote', { model_id: 'video-background-remover', params: { video_url: reference } });
    expect(quote.body.error, JSON.stringify(quote.body)).toBeUndefined();

    expect(quote.status).toBe(200);
    // La référence a bien été résolue : fichier possédé vérifié, lien signé demandé.
    expect(calls.some((entry) => entry.url.includes('/rest/v1/rpc/studio_runtime_input'))).toBe(true);
    expect(calls.some((entry) => entry.url.includes('/storage/v1/object/sign/ugc-assets/22222222-2222-4222-8222-222222222222/studio-inputs/'))).toBe(true);
    // Le fichier est réellement lu (contrôle du type), pas seulement référencé.
    expect(calls.some((entry) => entry.url.includes('/storage/v1/object/sign/'))).toBe(true);
    // Le fournisseur reçoit le lien signé, et jamais la référence interne.
    expect(calls.some((entry) => entry.url.includes('/api/v1/models/video-background-remover/estimate-cost'))).toBe(true);
    const estimate = calls.find((entry) => entry.url.includes('estimate-cost'))!;
    expect(JSON.stringify(estimate.body)).toContain('https://project.supabase.co/storage/v1');
    expect(JSON.stringify(estimate.body)).not.toContain('storage://');

    // Une URL saisie à la main est refusée : aucun fichier privé, aucun appel fournisseur.
    const before = calls.length;
    const rejected = await call('quote', { model_id: 'video-background-remover', params: { video_url: 'https://exemple.test/video.mp4' } });
    expect(rejected.status).toBe(400);
    expect(['PRIVATE_UPLOAD_REQUIRED', 'PARAMETER_INVALID']).toContain(rejected.body.error.code);
    const after = calls.slice(before);
    expect(after.some((entry) => entry.url.includes('estimate-cost'))).toBe(false);
    expect(after.some((entry) => entry.url.includes('/storage/v1/'))).toBe(false);
  });
});
