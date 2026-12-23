import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHandler } from '../supabase/functions/studio-runtime/handler';
import {
  buildExtendTools, buildLibrary, durationControl, isExtendModel, promptCopy,
  type StudioEntry,
} from '../src/studio/workspace/library';
import type { CatalogueModel, SelectionFile } from '../src/studio/catalogue/types';
import type { RuntimeExtensionModel, UniversalStudioModel } from '../src/studio/runtime/client';

const root = resolve(__dirname, '..');
const catalogue = JSON.parse(readFileSync(resolve(root, 'public/catalogue/sorahnex-studio.json'), 'utf8')) as {
  models: CatalogueModel[];
};
const selection = JSON.parse(readFileSync(resolve(root, 'public/catalogue/sorahnex-studio-selection.json'), 'utf8')) as SelectionFile & {
  source: { other_audit?: Record<string, unknown> };
};
const taxonomy = JSON.parse(readFileSync(resolve(root, 'src/studio/catalogue/taxonomy.json'), 'utf8')) as Array<{
  key?: string; id?: string; label: string; description?: string;
}>;

const handlerSource = readFileSync(resolve(root, 'supabase/functions/studio-runtime/handler.ts'), 'utf8');
const monteurSource = readFileSync(resolve(root, 'src/studio/MonteurCreation.tsx'), 'utf8');
const panelSource = readFileSync(resolve(root, 'src/studio/workspace/ExtendPanel.tsx'), 'utf8');
const clientSource = readFileSync(resolve(root, 'src/studio/runtime/client.ts'), 'utf8');

function entree(categoryId: string): StudioEntry {
  const entry = buildLibrary(catalogue.models, selection).find((item) => item.categoryId === categoryId);
  if (!entry) throw new Error(`catégorie absente: ${categoryId}`);
  return entry;
}

describe('Phase 3.3 — Autres outils IA', () => {
  it('audite 17 modèles, en sélectionne 3 réellement exploitables et documente les 13 bloqués', () => {
    const audit = selection.source.other_audit as {
      inventory: number; documented: number; selected: number; added_compatible: string[];
      still_blocked: number; reasons: Record<string, unknown>;
    };
    expect(audit.inventory).toBe(17);
    expect(audit.documented).toBe(16);
    expect(audit.selected).toBe(3);
    expect(audit.added_compatible).toEqual(['ocr-recognize-text', 'moderate-video']);
    expect(audit.still_blocked).toBe(13);
    const raisons = audit.reasons as Record<string, string[] | number>;
    expect(raisons.publication_reseau_compte_connecte).toHaveLength(10);
    expect(raisons.lien_public_externe).toEqual(['youtube-download', 'moderate-image']);
    expect(raisons.sans_tarif_fournisseur_fiable).toEqual(['gemini-omni-audio']);
    expect(raisons.inventaire_sans_fiche_publique).toBe(1);
    const totalBloques = 10 + 2 + 1;
    expect(totalBloques).toBe(audit.still_blocked);
  });

  it('expose 3 modèles réels dans le rail, avec leurs statuts et sans modèle fictif', () => {
    const entry = entree('other');
    expect(entry.models.map((model) => model.id)).toEqual(['openai-whisper', 'ocr-recognize-text', 'moderate-video']);
    expect(entry.totalInventory).toBe(17);
    expect(entry.preparing).toBe(true);
    expect(entry.models.map((model) => model.commercialStatus)).toEqual(['verification', 'soon', 'soon']);
    const category = selection.categories.find((item) => (item.key ?? '') === 'other' || (item as { id?: string }).id === 'other');
    expect(category).toMatchObject({ selected: 3, total: 17, state: 'preparing' });
  });

  it('ne sélectionne que des entrées fichiers privées, jamais de compte social ni de lien public', () => {
    const entry = entree('other');
    for (const model of entry.models) {
      expect(isExtendModel(model)).toBe(false);
      // Aucun compte social connecté ni lien public externe requis.
      expect(model.params.some((param) => /^(account_id|page_id|media_url|public_url|external_url)$/i.test(param.key))).toBe(false);
      const required = model.params.filter((param) => param.required);
      expect(required.length, model.id).toBeGreaterThan(0);
      expect(required.every((param) => /(audio|image|video|file)_?(url)?$|^file$/i.test(param.key) || /^(language|response_format)$/i.test(param.key)), model.id).toBe(true);
    }
  });
});

describe('Phase 3.3 — Extend contextuel et durées réelles', () => {
  it('retire Extend de la navigation et le rend disponible comme outil contextuel', () => {
    const library = buildLibrary(catalogue.models, selection);
    expect(library).toHaveLength(14);
    const montage = library.find((entry) => entry.categoryId === 'video-editing')!;
    expect(montage.label).toBe('Montage vidéo');
    expect(montage.models).toHaveLength(9);
    expect(montage.models.some((model) => isExtendModel(model))).toBe(false);
    const outils = buildExtendTools(catalogue.models, selection);
    expect(outils).toHaveLength(9);
    expect(outils.every((model) => isExtendModel(model))).toBe(true);
    const tax = taxonomy.find((item) => (item.key ?? item.id) === 'video-editing')!;
    expect(tax.label).toBe('Montage vidéo');
    expect(tax.label).not.toContain('Extend');
  });

  it('détecte Extend indépendamment du mode vidéo et adapte le prompt', () => {
    const extend = buildExtendTools(catalogue.models, selection)[0];
    expect(promptCopy(entree('audio'), extend).title).toContain('suite');
    const other = entree('other');
    expect(promptCopy(other, other.models[0]).title).toBe('Consigne de l’outil');
  });

  it('expose toutes les durées réelles des modèles vidéo, sans plafond 4/8/12/30 s', () => {
    const ids = new Set(selection.models.map((pick) => pick.id));
    const fiches = new Map(catalogue.models.map((model) => [model.id, model]));
    for (const complement of selection.catalogue_complements ?? []) fiches.set(complement.id, complement);
    const modelesVideo = selection.models
      .filter((pick) => ['video-generation', 'video-from-image', 'video-editing', 'lipsync-avatar'].includes(pick.category))
      .map((pick) => fiches.get(pick.id))
      .filter((model): model is CatalogueModel => Boolean(model && ids.has(model.id) && model.duration));
    expect(modelesVideo.length).toBeGreaterThan(30);
    for (const model of modelesVideo) {
      const control = durationControl(model)!;
      expect(control.capped, model.id).toBe(false);
      const duration = model.duration!;
      if (duration.kind === 'select') {
        expect(control.options, model.id).toEqual([...(duration.options ?? [])].sort((a, b) => a - b));
      } else {
        expect(control.min, model.id).toBe(duration.min ?? 1);
        expect(control.max, model.id).toBe(duration.max ?? Math.max(duration.min ?? 1, (duration.min ?? 1) + 5));
      }
    }
    const happywan = fiches.get('happywan-prime-extend');
    expect(happywan).toBeTruthy();
    expect(durationControl(happywan!)!.max).toBeGreaterThan(30);
  });
});

describe('Phase 3.3 — devis backend et Extended réel', () => {
  const workspace = '11111111-1111-4111-8111-111111111111';
  const user = '22222222-2222-4222-8222-222222222222';
  const quoteId = '44444444-4444-4444-8444-444444444444';
  const baseModel = {
    id: '33333333-3333-4333-8333-333333333333',
    provider_model_id: 'model-a', display_name: 'Model A', category: 'Text to Image',
    account_access: 'available', public_catalog_present: true, provider_enabled: true, coming_soon: false,
    runtime_enabled: true, spec_hash: 'hash', quota_resolved: true, quota_policy_ready: true,
    input_schema: {
      schemas: {
        input_data: {
          type: 'object', endpoint_url: 'model-a', required: ['prompt'],
          properties: { prompt: { type: 'string' }, duration: { type: 'integer', minimum: 1, maximum: 30, default: 5 } },
        },
      },
    },
    runtime_config: {
      adapter: 'muapi_prediction_v1', estimate_path: '/api/v1/models/model-a/estimate-cost',
      credits: 4, quota_kind: 'image', max_cost_usd: 1, billing: 'metered', verified_hash: 'hash',
      verified_at: '2026-11-20', enabled: true, allowed_plans: ['pro'], revision: 1,
    },
  };
  const unverified = {
    ...baseModel, id: '55555555-5555-4555-8555-555555555555', provider_model_id: 'model-b',
    runtime_config: { ...baseModel.runtime_config, enabled: false },
  };

  function harness() {
    const calls: Array<{ url: string; body: any }> = [];
    const fetcher = vi.fn(async (url: unknown, init?: RequestInit) => {
      const target = String(url);
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
      calls.push({ url: target, body });
      if (target.endsWith('/auth/v1/user')) return Response.json({ id: user });
      if (target.endsWith('/rpc/studio_runtime_access')) return Response.json({ workspace_id: workspace, plan: 'pro', credits: 100 });
      if (target.endsWith('/rpc/studio_runtime_rate')) return Response.json(true);
      if (target.endsWith('/rpc/studio_shop_published_ids')) return Response.json(['model-a', 'model-b']);
      if (target.endsWith('/rpc/studio_pricing_snapshot')) {
        return Response.json({ margin_target: 0.5, usd_to_xof: 620, credit_value_xof: 100, processing_cost_usd: 0 });
      }
      if (target.endsWith('/rpc/studio_runtime_model')) {
        return Response.json(body?.p_model_id === 'model-a' ? baseModel : unverified);
      }
      if (target.endsWith('/rpc/studio_quote_cache_get')) return Response.json(null);
      if (target.endsWith('/rpc/studio_quote_cache_put')) return Response.json(true);
      if (target.includes('/estimate-cost')) return Response.json({ cost: 0.2, currency: 'USD' });
      if (target.endsWith('/rpc/studio_runtime_issue_quote')) {
        return Response.json({ quote_id: quoteId, credits: 4, expires_at: new Date(Date.now() + 120000).toISOString() });
      }
      throw new Error(`Unexpected request ${target}`);
    });
    const handler = createHandler({
      env: (key) => key === 'SUPABASE_URL' ? 'https://project.supabase.co' : 'configured', fetcher, download: vi.fn(),
    });
    const catalogQuotes = (items: unknown) => handler(new Request('https://example.com', {
      method: 'POST', headers: { Authorization: 'Bearer session' },
      body: JSON.stringify({ action: 'catalog_quotes', items }),
    }));
    return { calls, catalogQuotes };
  }

  it('catalog_quotes calcule chaque devis côté serveur, refuse les modèles non opérationnels et les paramètres invalides', async () => {
    const { calls, catalogQuotes } = harness();
    const response = await catalogQuotes([
      { model_id: 'model-a', params: { prompt: 'Un chat', duration: 5 } },
      { model_id: 'model-b', params: { prompt: 'Un chien' } },
      { model_id: 'model-a', params: { prompt: 'Durée invalide', duration: 99 } },
      { model_id: 'model-a', params: { duration: 9 } },
    ]);
    expect(response.status).toBe(200);
    const body = await response.json() as { quotes: Array<Record<string, unknown>> };
    expect(body.quotes).toHaveLength(4);

    const ok = body.quotes[0];
    expect(ok).toMatchObject({ model_id: 'model-a', available: true, quote_id: quoteId, credits: 4, balance: 100 });
    expect(ok.pricing).toMatchObject({ cost_usd: 0.2, credits: 4 });
    const estimate = calls.find((call) => call.url.includes('/estimate-cost'))!;
    expect(estimate.body).toMatchObject({ prompt: 'Un chat', duration: 5 });
    const issued = calls.find((call) => call.url.endsWith('/rpc/studio_runtime_issue_quote'))!;
    expect(issued.body).toMatchObject({ p_model_id: baseModel.id, p_cost: 0.2, p_hash: 'hash', p_revision: 1 });
    expect(issued.body.p_params).toMatchObject({ prompt: 'Un chat', duration: 5 });

    expect(body.quotes[1]).toMatchObject({ model_id: 'model-b', available: false, reason: 'MODEL_NOT_OPERATIONAL' });
    expect(body.quotes[2].available).toBe(false);
    expect(body.quotes[3].available).toBe(false);
    // Seul le premier item valide déclenche une estimation et une réservation de devis.
    expect(calls.filter((call) => call.url.includes('/estimate-cost'))).toHaveLength(1);
    expect(calls.filter((call) => call.url.endsWith('/rpc/studio_runtime_issue_quote'))).toHaveLength(1);
    // Aucune génération réelle n'est déclenchée par un devis.
    expect(calls.some((call) => /studio_runtime_start|studio_runtime_finish|wallet|api\/v1\/model-a$/.test(call.url))).toBe(false);
  });

  it('refuse plus de 20 devis ou une liste vide', async () => {
    const { calls, catalogQuotes } = harness();
    expect((await catalogQuotes([])).status).toBe(400);
    const tooMany = Array.from({ length: 21 }, () => ({ model_id: 'model-a', params: { prompt: 'x' } }));
    expect((await catalogQuotes(tooMany)).status).toBe(400);
    expect(calls.some((call) => call.url.includes('/estimate-cost'))).toBe(false);
  });

  it('le lancement réel exige un devis serveur et ne transmet jamais de crédits depuis le navigateur', () => {
    expect(handlerSource).toContain("action==='catalog_quotes'");
    expect(handlerSource).toContain('studio_runtime_issue_quote');
    expect(handlerSource).toMatch(/action==='start'[\s\S]*?studio_runtime_start[\s\S]*?p_quote_id:body!\.quote_id/);
    expect(handlerSource).not.toMatch(/p_credits\s*:/);
    expect(panelSource).toContain('quoteRuntimeExtension');
    expect(panelSource).toContain('startRuntimeExtension');
    expect(panelSource).toContain('refresh: true');
    expect(panelSource).toContain('listRuntimeExtensionModels');
    expect(panelSource).not.toMatch(/fetch\s*\(/);
    expect(clientSource).toContain('export async function requestCatalogQuotes');
    expect(clientSource).toContain('export function quoteRuntimeExtension');
    expect(clientSource).toContain('export async function startRuntimeExtension');
  });

  it('le frontend ne calcule aucun tarif réel : l’exemple est isolé dans le mode aperçu', () => {
    expect(monteurSource).toContain('requestCatalogQuotes');
    expect(monteurSource).toContain("data-testid=\"studio-extend-action\"");
    expect(monteurSource).not.toContain('extendCurrent');
    // `exampleQuoteCredits` n'est utilisé que dans la branche d'aperçu du sélecteur.
    const previewBranch = monteurSource.slice(monteurSource.indexOf('if (previewMode) {', monteurSource.indexOf('const quoteInfoFor')));
    expect(previewBranch).toContain('exampleQuoteCredits');
    const realQuoteLookup = monteurSource.slice(monteurSource.indexOf('const item = catalogQuotes'), monteurSource.indexOf('if (catalogQuotesLoading)'));
    expect(realQuoteLookup).toContain('item.credits');
    expect(realQuoteLookup).not.toContain('exampleQuoteCredits');
    expect(panelSource).not.toContain('USD_PER_CREDIT');
  });
});

// Vérifie que les types d'aperçu restent alignés sur le client runtime.
const _typeCheck: RuntimeExtensionModel | null = null;
const _modelCheck: UniversalStudioModel | null = null;
void _typeCheck; void _modelCheck;
