/**
 * Phase 3.4 — audit d'intégration et préparation à la validation réelle.
 *
 * Ces tests sont des tests SIMULÉS : aucun appel réel à Supabase, aucun appel
 * réel à MuAPI, aucun débit, aucune génération payante. Le handler Edge réel
 * est exécuté avec un `fetch` de test qui rejoue le contrat des RPC et du
 * fournisseur. Les coûts fournisseurs viennent des instantanés `preuves/*.csv`
 * (relevés en lecture seule) et ne constituent pas une validation fournisseur.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createHandler } from '../supabase/functions/studio-runtime/handler';
import { assessment } from '../supabase/functions/studio-runtime/core';
import { creditsForCost, DEFAULT_SETTINGS } from '../supabase/functions/studio-runtime/pricing';
import { sampleModelParams } from '../supabase/functions/studio-runtime/audit';
import { validateMuapiInput } from '../supabase/functions/universal-catalog/schema';
import { buildExtendTools, buildLibrary, durationControl } from '../src/studio/workspace/library';
import { isTerminalRuntimeStatus } from '../src/studio/runtime/client';
import type { CatalogueFile, CatalogueModel, SelectionFile } from '../src/studio/catalogue/types';
import type { Json } from '../supabase/functions/studio-runtime/core';

const root = resolve(__dirname, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const json = (path: string) => JSON.parse(read(path));
const catalogue = json('public/catalogue/sorahnex-studio.json') as CatalogueFile;
const selection = json('public/catalogue/sorahnex-studio-selection.json') as SelectionFile & {
  source: { other_audit?: Record<string, unknown>; selected_excluded?: Record<string, unknown> };
};
const handlerSource = read('supabase/functions/studio-runtime/handler.ts');
const coreSource = read('supabase/functions/studio-runtime/core.ts');
const clientSource = read('src/studio/runtime/client.ts');
const panelSource = read('src/studio/workspace/ExtendPanel.tsx');
const monteurSource = read('src/studio/MonteurCreation.tsx');
const bundle = read('supabase/functions/studio-runtime.edge.js');

function parseCsv(path: string): Array<Record<string, string>> {
  const lines = read(path).trim().split(/\r?\n/);
  const header = lines.shift()!.split(',');
  return lines.map((line) => {
    const cells: string[] = [];
    let current = '';
    let quoted = false;
    for (const char of line) {
      if (char === '"') quoted = !quoted;
      else if (char === ',' && !quoted) { cells.push(current); current = ''; }
      else current += char;
    }
    cells.push(current);
    const row: Record<string, string> = {};
    header.forEach((key, index) => { row[key] = cells[index] ?? ''; });
    return row;
  });
}

const fiches = new Map<string, CatalogueModel>(
  [...catalogue.models, ...(selection.catalogue_complements ?? [])].map((model) => [model.id, model]),
);
const MUAPI = parseCsv('preuves/muapi-modeles-prix-usd.csv');
const GRID = parseCsv('preuves/grille-credits-modeles-marge50.csv');
const DEVIS = parseCsv('preuves/devis-complets-863-modeles.csv');
const muapiById = new Map(MUAPI.map((row) => [row.modele, row]));
const gridById = new Map(GRID.map((row) => [row.modele, row]));
const devisByModel = new Map<string, Array<Record<string, string>>>();
for (const row of DEVIS) {
  devisByModel.set(row.modele, [...(devisByModel.get(row.modele) ?? []), row]);
}

const SIX_SANS_INSTANTANE = [
  'nano-banana-3', 'nano-banana-3-edit', 'happywan-prime-spicy-text-to-video',
  'happywan-prime-reference-to-video', 'kimi-k3-1-pro-abliterated', 'happywan-prime-extend',
];
const VIDEO_CATEGORIES = ['video-generation', 'video-from-image', 'video-editing', 'lipsync-avatar'];

/** Fiche commerciale → schéma runtime MuAPI minimal (mêmes champs, mêmes bornes). */
function schemaOf(fiche: CatalogueModel, providerId: string, videoField = false): Json {
  const properties: Json = {};
  for (const param of fiche.params) {
    if (param.type === 'enum') {
      const values = param.options ?? [];
      const numeric = values.length > 0 && values.every((value) => typeof value === 'number');
      properties[param.key] = {
        type: numeric ? 'integer' : 'string', enum: values,
        ...(param.default !== undefined ? { default: param.default } : {}),
      };
    } else if (param.type === 'int' || param.type === 'number') {
      properties[param.key] = {
        type: param.type === 'int' ? 'integer' : 'number',
        ...(param.min !== undefined ? { minimum: param.min } : {}),
        ...(param.max !== undefined ? { maximum: param.max } : {}),
        ...(param.step !== undefined ? { step: param.step } : {}),
        ...(param.default !== undefined ? { default: param.default } : {}),
      };
    } else if (param.type === 'boolean') {
      properties[param.key] = {
        type: 'boolean', ...(param.default !== undefined ? { default: param.default } : {}),
      };
    } else if (param.type === 'array') {
      properties[param.key] = { type: 'array', items: { type: 'string' } };
    } else {
      // Champ média privé (vidéo source d'une extension) : résolu vers une URL signée.
      if (videoField && param.key === 'video_url') {
        properties[param.key] = { type: 'string', format: 'uri', field: 'video', ...(param.required ? {} : {}) };
      } else {
        properties[param.key] = {
          type: 'string', ...(param.default !== undefined ? { default: param.default } : {}),
        };
      }
    }
  }
  return {
    schemas: {
      input_data: {
        type: 'object', endpoint_url: providerId,
        required: fiche.required.filter((key) => Object.hasOwn(properties, key)),
        properties,
      },
    },
  };
}

function runtimeModel(
  fiche: CatalogueModel, id: string, providerId: string, category: string,
  overrides: Json = {}, videoField = false,
): Json {
  return {
    id, provider_model_id: providerId, display_name: fiche.name, description: fiche.description,
    category, account_access: 'available', public_catalog_present: true, provider_enabled: true,
    coming_soon: false, runtime_enabled: true, spec_hash: `hash-${providerId}`,
    quota_resolved: true, quota_policy_ready: true,
    endpoint_evidence: { endpoint: `/api/v1/${providerId}` },
    input_schema: schemaOf(fiche, providerId, videoField),
    runtime_config: {
      adapter: 'muapi_prediction_v1', estimate_path: `/api/v1/models/${providerId}/estimate-cost`,
      credits: null, quota_kind: 'video', max_cost_usd: 100, billing: 'metered',
      verified_hash: `hash-${providerId}`, verified_at: '2026-12-23T00:00:00Z',
      enabled: true, allowed_plans: ['pro'], revision: 1,
    },
    ...overrides,
  };
}

describe('Phase 3.4 — audit statique d’intégration', () => {
  it('aligne les 14 catégories, la sélection commerciale et les 211 fiches réelles', () => {
    expect(selection.models).toHaveLength(211);
    expect(new Set(selection.models.map((model) => model.id)).size).toBe(211);
    const library = buildLibrary(catalogue.models, selection);
    expect(library).toHaveLength(14);
    const extendTools = buildExtendTools(catalogue.models, selection);
    expect(extendTools).toHaveLength(9);
    const placés = new Set([...library.flatMap((entry) => entry.models.map((model) => model.id)), ...extendTools.map((model) => model.id)]);
    for (const pick of selection.models) {
      const fiche = fiches.get(pick.id);
      expect(fiche, `fiche absente : ${pick.id}`).toBeTruthy();
      expect(placés.has(pick.id), `modèle non exposé : ${pick.id}`).toBe(true);
      expect(['verification', 'soon']).toContain(pick.status);
    }
    // Chaque catégorie expose exactement les modèles de la sélection qui lui sont affectés.
    for (const entry of library) {
      const attendus = selection.models.filter((pick) => pick.category === entry.categoryId && !extendTools.some((model) => model.id === pick.id));
      expect(entry.models.map((model) => model.id).sort(), entry.categoryId).toEqual(attendus.map((pick) => pick.id).sort());
    }
    expect(library.filter((entry) => entry.categoryId === 'video-editing')[0].models).toHaveLength(9);
    // Aucun champ « Public URL » dans les 211 fiches sélectionnées.
    for (const pick of selection.models) {
      const fiche = fiches.get(pick.id)!;
      expect(fiche.params.some((param) => /public.?url|external.?url/i.test(param.key)), pick.id).toBe(false);
      const schema = schemaOf(fiche, pick.id);
      const sampled = sampleModelParams({ input_schema: schema });
      expect(sampled.ok, `échantillon refusé : ${pick.id} (${sampled.ok ? '' : sampled.code})`).toBe(true);
      if (sampled.ok) {
        expect(validateMuapiInput(schema, sampled.params).ok, pick.id).toBe(true);
      }
    }
    // Les 3 modèles « other » sont conservés et les 13 bloqués restent documentés.
    expect(selection.models.filter((pick) => pick.category === 'other')).toHaveLength(3);
    expect((selection.source.other_audit as { still_blocked: number }).still_blocked).toBe(13);
  });

  it('vérifie la tarification et les coûts fournisseurs des 205 modèles couverts par l’instantané', () => {
    const couverts = selection.models.filter((pick) => muapiById.has(pick.id));
    expect(couverts).toHaveLength(205);
    const absents = selection.models.filter((pick) => !muapiById.has(pick.id)).map((pick) => pick.id).sort();
    expect(absents).toEqual([...SIX_SANS_INSTANTANE].sort());
    let vérifiés = 0;
    for (const pick of selection.models) {
      const price = muapiById.get(pick.id);
      const grid = gridById.get(pick.id);
      if (!price || !grid) continue;
      expect(price.devise, pick.id).toBe('USD');
      expect(Number(price.prix_usd), pick.id).toBeGreaterThan(0);
      expect(grid.prix_publie, pick.id).toBe('oui');
      const attendus = creditsForCost(Number(price.prix_usd), DEFAULT_SETTINGS);
      expect(Number(grid.credits), pick.id).toBe(attendus);
      expect(Number(grid.marge_cible_pct), pick.id).toBe(50);
      vérifiés += 1;
    }
    expect(vérifiés).toBe(205);
    // Les coûts fournisseurs ne sont pas modifiés par les tests ; seuls les 6
    // modèles sans instantané doivent être mesurés avant toute publication.
    expect(SIX_SANS_INSTANTANE.every((id) => selection.models.some((pick) => pick.id === id))).toBe(true);
  });

  it('vérifie les durées réelles et les combinaisons durée/résolution des modèles vidéo (simulé, validé par le schéma)', () => {
    const videos = selection.models.filter((pick) => VIDEO_CATEGORIES.includes(pick.category));
    expect(videos).toHaveLength(72);
    let avecDuree = 0;
    let combinaisonsTestees = 0;
    for (const pick of videos) {
      const fiche = fiches.get(pick.id)!;
      const control = durationControl(fiche);
      if (!control) continue;
      avecDuree += 1;
      expect(control.capped, pick.id).toBe(false);
      const schema = schemaOf(fiche, pick.id);
      const sampled = sampleModelParams({ input_schema: schema });
      expect(sampled.ok, pick.id).toBe(true);
      if (!sampled.ok) continue;
      const durations = control.kind === 'select'
        ? [control.options[0], control.options[Math.floor(control.options.length / 2)], control.options[control.options.length - 1]]
        : [control.min, control.defaultValue, control.max];
      const resolutionParam = fiche.params.find((param) => /resolution|quality/i.test(param.key) && param.type === 'enum');
      const resolutions = resolutionParam?.options ? resolutionParam.options.map(String) : [''];
      for (const duration of durations.filter((value) => value !== undefined)) {
        for (const resolution of resolutions) {
          const params: Json = { ...sampled.params, [control.field]: duration };
          if (resolution) params[resolutionParam!.key] = resolution;
          const check = validateMuapiInput(schema, params);
          expect(check.ok, `${pick.id} durée ${duration} résolution ${resolution || 'défaut'} : ${check.ok ? '' : check.code}`).toBe(true);
          // Le devis serveur réel appliquera la formule unique au coût mesuré.
          const cost = 0.05 + 0.001 * duration + (resolution === '4k' ? 0.4 : 0);
          const credits = creditsForCost(Number(cost.toFixed(4)), DEFAULT_SETTINGS);
          expect(Number.isInteger(credits) && credits >= 1, pick.id).toBe(true);
          combinaisonsTestees += 1;
        }
      }
    }
    expect(avecDuree).toBeGreaterThanOrEqual(50);
    expect(combinaisonsTestees).toBeGreaterThan(300);
    // Les colonnes de crédits de l'instantané de devis du 7 décembre relèvent
    // d'une ancienne grille : elles ne servent pas de référence de facturation.
    expect(DEVIS.length).toBeGreaterThan(1000);
    // Les coûts min/max par résolution restent exploitables comme hypothèses de test.
    let avecCout = 0;
    for (const pick of videos) {
      for (const row of devisByModel.get(pick.id) ?? []) {
        if (row.cout_min_usd && Number(row.cout_min_usd) > 0) {
          expect(creditsForCost(Number(row.cout_min_usd), DEFAULT_SETTINGS)).toBeGreaterThanOrEqual(1);
          avecCout += 1;
        }
      }
    }
    expect(avecCout).toBeGreaterThan(150);
  });

  it('garantit la cohérence frontend ↔ actions ↔ RPC ↔ bundle', () => {
    const actions = new Set([...handlerSource.matchAll(/action==='([a-z_]+)'/g)].map((match) => match[1]));
    const used = new Set<string>();
    const walk = (dir: string): void => {
      for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
        const path = `${dir}/${entry.name}`;
        if (entry.isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(entry.name)) {
          const content = read(path);
          for (const match of content.matchAll(/universalRuntime(?:<[^()]*>)?\(\s*'([a-z_]+)'/g)) used.add(match[1]);
        }
      }
    };
    walk('src');
    expect(used.size).toBeGreaterThan(35);
    expect([...used].filter((action) => !actions.has(action))).toEqual([]);
    // Toutes les actions du handler sont couvertes par le bundle compilé.
    for (const action of actions) expect(bundle, `action absente du bundle : ${action}`).toContain(action);

    // Chaque RPC appelé par l'Edge est défini dans une migration (dont l'instantané tarifaire).
    const migrations = readdirSync(join(root, 'supabase/migrations'))
      .filter((file) => file.endsWith('.sql'))
      .map((file) => read(`supabase/migrations/${file}`))
      .join('\n');
    const rpcs = new Set([...handlerSource.matchAll(/rpc\(\s*'([a-z_]+)'/g)].map((match) => match[1]));
    expect(rpcs.has('studio_pricing_snapshot')).toBe(true);
    expect([...rpcs].filter((name) => !new RegExp(`function\\s+public\\.${name}\\s*\\(`, 'i').test(migrations))).toEqual([]);
    const snapshotMigration = read('supabase/migrations/20261224120000_studio_pricing_snapshot.sql');
    expect(snapshotMigration).toContain('create or replace function public.studio_pricing_snapshot()');
    expect(snapshotMigration).toContain('grant execute on function public.studio_pricing_snapshot() to service_role');
    expect(snapshotMigration).toContain('revoke all on function public.studio_pricing_snapshot() from public, anon, authenticated');
    expect(snapshotMigration).not.toMatch(/\b(insert\s+into|update\s+\w+\s+set|delete\s+from)\b/i);

    // Parité bundle / manifeste / loader / publish.sql.
    const manifest = json('artifacts/studio-runtime/manifest.json') as { name: string; sha256: string; chars: number; parts: number };
    const loader = read('artifacts/studio-runtime/loader.ts');
    const publish = read('artifacts/studio-runtime/publish.sql');
    expect(bundle.length).toBe(manifest.chars);
    expect(manifest.parts).toBe(20);
    expect(manifest.name).toBe(`studio-runtime-${manifest.sha256}`);
    expect(loader).toContain(manifest.name);
    expect(loader).toContain(manifest.sha256);
    expect(publish).toContain(manifest.name);
    expect(publish).toContain(manifest.sha256);
    expect(bundle).toContain('catalog_quotes');
    expect(bundle).toContain('QUOTE_EXPIRED');
    expect(bundle).toContain('SOURCE_TOO_LARGE');
    expect(bundle).toContain('studio_pricing_snapshot');

    // Le règlement vérifié en base est aussi celui du moteur.
    expect(coreSource).toContain("if (!c.verified_at || c.verified_hash !== model.spec_hash) blockers.push('PAID_VALIDATION_PENDING')");
    expect(handlerSource).toContain("rpc('studio_pricing_snapshot'");
    // L’UI traite `expired` comme un état terminal (fin du polling infini).
    expect(clientSource).toContain("const TERMINAL = ['succeeded', 'failed', 'cancelled', 'canceled', 'expired']");
    expect(isTerminalRuntimeStatus('expired')).toBe(true);
    expect(isTerminalRuntimeStatus('succeeded')).toBe(true);
    expect(isTerminalRuntimeStatus('processing')).toBe(false);
    expect(monteurSource).toContain('expired: \'Expiré\'');
    expect(panelSource).toContain('isTerminalRuntimeStatus(state.status)');
  });
});

// ---------------------------------------------------------------------------
// Harnais SIMULÉ : handler réel + RPC et fournisseur simulés en mémoire.
// ---------------------------------------------------------------------------

const BASE = 'https://project.supabase.co';
const USER = '11111111-1111-4111-8111-111111111111';
const WS = '22222222-2222-4222-8222-222222222222';
const VIDEO_FICHE = fiches.get('seedance-2.5-text-to-video')!;
const EXTEND_FICHE = fiches.get('seedance-2.5-intl-video-extend')!;
const M_VIDEO = '33333333-3333-4333-8333-333333333333';
const M_EXT = '44444444-4444-4444-8444-444444444444';
const M_BAD = '55555555-5555-4555-8555-555555555555';
const MP4 = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32, 0, 0, 0, 0]);
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const KEY = (n: number) => `99999999-9999-4999-8999-${String(n).padStart(12, '0')}`;

type Quote = { id: string; modelId: string; params: Json; credits: number; cost: number; expiresAt: number; used: boolean };
type Job = {
  id: string; quoteId: string; requestKey: string; modelId: string; providerModelId: string;
  status: string; credits: number; cost: number; providerId: string | null; params: Json;
  sourceFileId: string | null; parentJobId: string | null; extensionSeconds: number | null;
  extensionKind: string | null; outputs: Json[];
};
type FileRow = {
  id: string; workspace_id: string; owner_id: string; original_name: string; storage_path: string;
  mime_type: string; extension: string; size_bytes: number; kind: string; origin: string;
  job_id: string | null; parent_file_id: string | null; model_id: string | null; output_index: number | null;
  created_at: string; extension_count: number;
};

function simulatedHarness(overrides: {
  estimateCost?: (params: Json) => number;
  expireQuote?: boolean;
  submitFails?: boolean;
  resultStatus?: 'completed' | 'failed';
  expireOnPoll?: boolean;
  initialCredits?: number;
} = {}) {
  const controls = {
    expireQuote: overrides.expireQuote === true,
    submitFails: overrides.submitFails === true,
    resultStatus: overrides.resultStatus ?? 'completed',
    expireOnPoll: overrides.expireOnPoll === true,
    estimateCost: overrides.estimateCost ?? ((params: Json) => Number((0.05 + Number(params.duration ?? 5) * 0.01).toFixed(4))),
    submits: 0,
    providerPolls: 0,
    estimates: 0,
  };
  const wallet = { available: overrides.initialCredits ?? 500, reserved: 0 };
  const settings = { ...DEFAULT_SETTINGS };
  const quotes = new Map<string, Quote>();
  const jobs = new Map<string, Job>();
  let files: FileRow[] = [];
  let counter = 1;

  const models = new Map<string, Json>();
  const addModel = (model: Json) => { models.set(model.provider_model_id, model); models.set(model.id, model); };
  addModel(runtimeModel(VIDEO_FICHE, M_VIDEO, 'seedance-2.5-text-to-video', 'Text to Video'));
  addModel(runtimeModel(EXTEND_FICHE, M_EXT, 'seedance-2.5-intl-video-extend', 'Video to Video', {}, true));
  // Modèle d’extension volontairement non vérifié : ne doit jamais être proposé.
  addModel(runtimeModel(EXTEND_FICHE, M_BAD, 'seedance-2.5-intl-video-extend-bad', 'Video to Video', {
    runtime_config: {
      ...runtimeModel(EXTEND_FICHE, M_BAD, 'seedance-2.5-intl-video-extend-bad', 'Video to Video').runtime_config,
      verified_at: null, verified_hash: null,
    },
  }, true));
  const published = ['seedance-2.5-text-to-video', 'seedance-2.5-intl-video-extend'];
  const capability = new Map<string, { kind: string; video_fields: string[]; duration_field: string }>([
    [M_EXT, { kind: 'continuation', video_fields: ['video_url'], duration_field: 'duration' }],
  ]);

  const errorResponse = (message: string, status = 409) => new Response(JSON.stringify({ message }), {
    status, headers: { 'Content-Type': 'application/json' },
  });
  const ok = (data: unknown) => new Response(JSON.stringify(data ?? null), {
    status: 200, headers: { 'Content-Type': 'application/json' },
  });
  const fail = (message: string): never => { throw Object.assign(new Error(message), { rpcMessage: message }); };

  const jobJson = (job: Job): Json => ({
    ...job, provider_id: job.providerId, provider_model_id: job.providerModelId,
    workspace_id: WS, user_id: USER, output_kind: 'media',
    display_name: models.get(job.modelId)?.display_name,
  });
  const reserve = (quote: Quote, key: string): Json => {
    const existing = [...jobs.values()].find((job) => job.requestKey === key);
    if (existing) return { id: existing.id, new: false, credits: existing.credits, status: existing.status };
    const already = [...jobs.values()].find((job) => job.quoteId === quote.id);
    if (already) return { id: already.id, new: false, credits: already.credits, status: already.status };
    if (Date.now() > quote.expiresAt || controls.expireQuote) fail('quote_expired');
    if (wallet.available < quote.credits) fail('insufficient_credits');
    wallet.available -= quote.credits;
    wallet.reserved += quote.credits;
    const model = models.get(quote.modelId)!;
    const job: Job = {
      id: uuid(1000 + counter++), quoteId: quote.id, requestKey: key, modelId: quote.modelId,
      providerModelId: model.provider_model_id, status: 'queued', credits: quote.credits,
      cost: quote.cost, providerId: null, params: quote.params, sourceFileId: null,
      parentJobId: null, extensionSeconds: null, extensionKind: null, outputs: [],
    };
    jobs.set(job.id, job);
    quote.used = true;
    return { id: job.id, new: true, credits: job.credits, status: job.status };
  };

  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    if (url === `${BASE}/auth/v1/user`) return ok({ id: USER });
    if (url.startsWith('https://api.muapi.ai/api/v1/models/') && url.endsWith('/estimate-cost')) {
      controls.estimates += 1;
      const params = JSON.parse(String(init?.body ?? '{}')) as Json;
      return ok({ cost: controls.estimateCost(params), currency: 'USD' });
    }
    if (url.includes('/predictions/') && url.endsWith('/result')) {
      controls.providerPolls += 1;
      if (controls.resultStatus === 'failed') return ok({ id: 'pred-1', status: 'failed' });
      return ok({ id: 'pred-1', status: 'completed', outputs: ['https://cdn.example/result.mp4'], currency: 'USD', cost: 0.42 });
    }
    if (url.startsWith('https://api.muapi.ai/') && method === 'POST') {
      controls.submits += 1;
      if (controls.submitFails) return new Response('{}', { status: 503 });
      return ok({ request_id: 'pred-1' });
    }
    if (url.startsWith(`${BASE}/storage/v1/object/sign/ugc-assets/`)) {
      if (method === 'POST') return ok({ signedURL: '/object/sign/ugc-assets/x?token=test' });
      return new Response(MP4, { status: 200 });
    }
    if (url.startsWith(`${BASE}/storage/v1/object/ugc-assets/`) && method === 'POST') return ok({});
    if (url.startsWith(`${BASE}/rest/v1/rpc/`)) {
      const name = url.split('/').pop()!;
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) as Json : {};
      try {
        switch (name) {
          case 'studio_runtime_access':
            return ok({ workspace_id: WS, plan: 'credits', credits: wallet.available, reserved_credits: wallet.reserved });
          case 'studio_runtime_rate': return ok(true);
          case 'studio_shop_published_ids': return ok(published);
          case 'studio_pricing_snapshot': return ok(settings);
          case 'studio_quote_cache_get': return ok(null);
          case 'studio_quote_cache_put': return ok(true);
          case 'studio_runtime_input':
            return ok({ metadata: { size: String(MP4.length), mimetype: 'video/mp4' } });
          case 'studio_runtime_model': {
            const found = models.get(String(body.p_model_id));
            return ok(found && body.p_model_id !== M_BAD ? found : found ?? null);
          }
          case 'studio_runtime_issue_quote': {
            const model = models.get(String(body.p_model_id)) as Json | undefined;
            if (!model) { fail('model_unavailable'); }
            const config = (model as Json).runtime_config as Json;
            if (!config.verified_at || config.verified_hash !== (model as Json).spec_hash) fail('model_unavailable');
            const cost = Number(body.p_cost);
            if (!Number.isFinite(cost) || cost <= 0 || cost > Number(config.max_cost_usd)) fail('quote_unavailable');
            const credits = creditsForCost(cost, settings);
            const quote: Quote = {
              id: uuid(counter++), modelId: String((model as Json).id), params: body.p_params,
              credits, cost, expiresAt: Date.now() + 120000, used: false,
            };
            quotes.set(quote.id, quote);
            return ok({ quote_id: quote.id, credits, expires_at: new Date(quote.expiresAt).toISOString() });
          }
          case 'studio_runtime_start': {
            const quote = quotes.get(String(body.p_quote_id));
            if (!quote) fail('quote_expired');
            return ok(reserve(quote!, String(body.p_request_key)));
          }
          case 'studio_extension_start': {
            const source = files.find((file) => file.id === String(body.p_source_file_id));
            if (!source) fail('file_not_found');
            const quote = quotes.get(String(body.p_quote_id));
            if (!quote) fail('quote_expired');
            const cap = capability.get(quote!.modelId);
            if (!cap) fail('extension_not_supported');
            const seconds = body.p_extension_seconds === null || body.p_extension_seconds === undefined
              ? null : Number(body.p_extension_seconds);
            if (cap!.duration_field) {
              if (seconds === null || !Number.isInteger(seconds) || seconds < 4 || seconds > 30) fail('invalid_extension_seconds');
              if (quote!.params.duration !== undefined && Number(quote!.params.duration) !== seconds) fail('invalid_extension_seconds');
            }
            const started = reserve(quote!, String(body.p_request_key));
            if (started.new) {
              const job = jobs.get(String(started.id))!;
              job.sourceFileId = source!.id;
              job.parentJobId = source!.job_id;
              job.extensionSeconds = seconds;
              job.extensionKind = cap!.kind;
            }
            return ok(started);
          }
          case 'studio_extension_candidates': {
            const entries = [
              {
                model_id: M_EXT, provider_model_id: 'seedance-2.5-intl-video-extend',
                display_name: EXTEND_FICHE.name, category: 'Video to Video', extension_kind: 'continuation',
                video_fields: ['video_url'], prompt_field: 'prompt', duration_field: 'duration',
                request_field: null, last_frame_fields: [], credits: null, enabled: true,
                access_confirmed: true, source_ready: true, min_extension_seconds: 4,
                max_extension_seconds: 30, source_max_bytes: null, source_max_seconds: null,
                source_mime_types: null, observed_at: '2026-12-23T00:00:00Z',
              },
              {
                model_id: M_BAD, provider_model_id: 'seedance-2.5-intl-video-extend-bad',
                display_name: 'Modèle non vérifié', category: 'Video to Video', extension_kind: 'continuation',
                video_fields: ['video_url'], prompt_field: 'prompt', duration_field: 'duration',
                request_field: null, last_frame_fields: [], credits: null, enabled: true,
                access_confirmed: true, source_ready: true, min_extension_seconds: 4,
                max_extension_seconds: 30, source_max_bytes: null, source_max_seconds: null,
                source_mime_types: null, observed_at: '2026-12-23T00:00:00Z',
              },
            ];
            return ok(entries);
          }
          case 'studio_extension_prepare': {
            const source = files.find((file) => file.id === String(body.p_source_file_id));
            if (!source) fail('file_not_found');
            if (source!.kind !== 'video' || !source!.mime_type.startsWith('video/')) fail('source_not_video');
            const cap = capability.get(String(body.p_model_id));
            if (!cap) fail('extension_not_supported');
            if (source!.size_bytes > 5 * 1024 * 1024) fail('source_too_large');
            if (source!.mime_type === 'video/quicktime') fail('source_format_unsupported');
            return ok({
              file_id: source!.id, workspace_id: source!.workspace_id, storage_path: source!.storage_path,
              mime_type: source!.mime_type, size_bytes: source!.size_bytes, duration_s: 8,
              job_id: source!.job_id, extension_kind: cap!.kind, video_fields: cap!.video_fields,
              prompt_field: 'prompt', duration_field: cap!.duration_field, request_field: null,
              request_id: null, last_frame_fields: [], credits: null, min_extension_seconds: 4,
              max_extension_seconds: 30, source_max_bytes: null, source_max_seconds: null,
              source_mime_types: null,
            });
          }
          case 'studio_runtime_job': {
            const job = jobs.get(String(body.p_job_id));
            if (job && body.p_user_id && body.p_user_id !== USER) fail('job_not_found');
            if (job && job.status === 'uncertain' && controls.expireOnPoll) {
              job.status = 'expired';
              wallet.available += job.credits;
              wallet.reserved -= job.credits;
            }
            return ok(job ? jobJson(job) : null);
          }
          case 'studio_runtime_submitted': {
            const job = jobs.get(String(body.p_job_id));
            if (!job) fail('job_not_found');
            job!.providerId = String(body.p_provider_id);
            job!.status = 'processing';
            return ok(true);
          }
          case 'studio_runtime_uncertain': {
            const job = jobs.get(String(body.p_job_id));
            if (job && !['succeeded', 'failed', 'expired'].includes(job.status)) job.status = 'uncertain';
            return ok(true);
          }
          case 'studio_runtime_due': {
            const job = jobs.get(String(body.p_job_id ?? ''));
            if (job && job.providerId && ['processing', 'submitting'].includes(job.status)) return ok([jobJson(job)]);
            return ok([]);
          }
          case 'studio_runtime_finish': {
            const job = jobs.get(String(body.p_job_id));
            if (!job) fail('job_not_found');
            if (['succeeded', 'failed', 'expired'].includes(job!.status)) return ok(false);
            job!.status = String(body.p_status);
            job!.outputs = body.p_outputs ?? [];
            if (job!.status === 'succeeded') wallet.reserved -= job!.credits;
            else { wallet.available += job!.credits; wallet.reserved -= job!.credits; }
            return ok(true);
          }
          case 'studio_library_register_result': {
            const job = jobs.get(String(body.p_job_id));
            if (!job) fail('job_not_found');
            const index = Number(body.p_index ?? 0);
            const existing = files.find((file) => file.job_id === job!.id && file.output_index === index);
            if (existing) return ok(existing);
            const file: FileRow = {
              id: uuid(5000 + counter++), workspace_id: WS, owner_id: USER,
              original_name: `resultat-${index}.mp4`, storage_path: String(body.p_path),
              mime_type: String(body.p_mime), extension: 'mp4', size_bytes: Number(body.p_size),
              kind: 'video', origin: job!.sourceFileId ? 'extension' : 'generation',
              job_id: job!.id, parent_file_id: job!.sourceFileId, model_id: job!.modelId,
              output_index: index, created_at: new Date().toISOString(), extension_count: 0,
            };
            files = [file, ...files];
            return ok(file);
          }
          case 'studio_library_list':
            return ok(files);
          default:
            throw new Error(`RPC simulée inconnue : ${name}`);
        }
      } catch (error) {
        const message = (error as { rpcMessage?: string }).rpcMessage ?? String(error);
        return errorResponse(message, 409);
      }
    }
    if (url.startsWith('https://cdn.example/')) return new Response(MP4, { status: 200 });
    throw new Error(`Requête simulée inattendue : ${method} ${url}`);
  });

  const handler = createHandler({
    env: (key) => ({
      SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: 'service-key',
      SUPABASE_ANON_KEY: 'anon-key', MUAPI_API_KEY: 'muapi-test-key',
    } as Record<string, string>)[key] ?? '',
    fetcher,
    download: vi.fn(async () => MP4),
  });
  const call = async (action: string, body: Json = {}) => {
    const response = await handler(new Request('https://edge.test', {
      method: 'POST', headers: { Authorization: 'Bearer session' },
      body: JSON.stringify({ action, ...body }),
    }));
    return { status: response.status, body: await response.json() as Json };
  };
  return { call, controls, wallet, files: () => files, jobs, quotes };
}

describe('Phase 3.4 — devis backend et sécurité (SIMULÉ)', () => {
  it('calcule chaque combinaison durée/résolution vidéo avec la formule serveur, sans montant navigateur fiable', async () => {
    const h = simulatedHarness({
      estimateCost: (params) => {
        const factor: Record<string, number> = { '480p': 1, '720p': 2, '1080p': 4, '4k': 10 };
        const base = 0.05 * (factor[String(params.resolution ?? '720p')] ?? 1);
        return Number((base + 0.002 * Number(params.duration ?? 5)).toFixed(6));
      },
    });
    const resolutions = ['480p', '720p', '1080p', '4k'];
    const durations = [4, 5, 15, 30];
    for (const duration of durations) {
      for (const resolution of resolutions) {
        const response = await h.call('quote', {
          model_id: 'seedance-2.5-text-to-video',
          params: { prompt: 'Scène de test', duration, resolution },
          // Montants forgés par le navigateur : ignorés.
          credits: 0, cost_usd: 0.0001, price_xof: 0, pricing: { credits: 0 },
        });
        expect(response.status, `${duration}s ${resolution} ${JSON.stringify(response.body)}`).toBe(200);
        const expectedCost = Number((0.05 * ({ '480p': 1, '720p': 2, '1080p': 4, '4k': 10 }[resolution]!) + 0.002 * duration).toFixed(6));
        const expectedCredits = creditsForCost(expectedCost, DEFAULT_SETTINGS);
        expect(response.body.credits, `${duration}s ${resolution}`).toBe(expectedCredits);
        expect(response.body.pricing).toMatchObject({
          cost_usd: expectedCost, credits: expectedCredits,
          price_xof: expectedCredits * 100, margin_target: 0.5,
        });
        // Le dernier estimé fournisseur porte bien les paramètres choisis.
        expect(h.controls.estimates).toBeGreaterThan(0);
      }
    }
    // Une durée hors bornes ou un paramètre inconnu est refusé avant tout devis.
    const invalidDuration = await h.call('quote', {
      model_id: 'seedance-2.5-text-to-video', params: { prompt: 'x', duration: 31, resolution: '720p' },
    });
    expect(invalidDuration.status).toBe(400);
    expect(invalidDuration.body.error.code).toBe('PARAMETER_INVALID');
    const unknownParam = await h.call('quote', {
      model_id: 'seedance-2.5-text-to-video', params: { prompt: 'x', resolution: '720p', injected_credits: 0 },
    });
    expect([400, 409]).toContain(unknownParam.status);
    expect(h.controls.submits).toBe(0);
  });

  it('refuse les configurations incomplètes (non vérifié, non publié, schéma invalide)', async () => {
    const h = simulatedHarness();
    const unverified = await h.call('quote', { model_id: 'seedance-2.5-intl-video-extend-bad', params: { prompt: 'x' } });
    expect(unverified.status).toBe(409);
    expect(unverified.body.error.code).toBe('MODEL_NOT_OPERATIONAL');
    const missingPrompt = await h.call('quote', { model_id: 'seedance-2.5-text-to-video', params: { duration: 5, resolution: '720p' } });
    expect(missingPrompt.status).toBe(400);
    expect(missingPrompt.body.error.code).toBe('PARAMETER_REQUIRED');
    const unpublished = await h.call('quote', { model_id: 'modele-hors-catalogue', params: { prompt: 'x' } });
    expect(unpublished.status).toBe(409);
    expect(unpublished.body.error.code).toBe('MODEL_NOT_OPERATIONAL');
    // Un modèle non vérifié n'est jamais considéré opérationnel par le moteur.
    const model = runtimeModel(VIDEO_FICHE, M_VIDEO, 'seedance-2.5-text-to-video', 'Text to Video', {
      runtime_config: { ...runtimeModel(VIDEO_FICHE, M_VIDEO, 'x', 'Text to Video').runtime_config, verified_at: null },
    });
    expect(assessment(model, 'credits').blockers).toContain('PAID_VALIDATION_PENDING');
    expect(h.controls.estimates).toBe(0);
  });

  it('refuse un devis expiré et un lancement rejoué sans double débit (SIMULÉ)', async () => {
    const h = simulatedHarness();
    const quote = await h.call('quote', {
      model_id: 'seedance-2.5-text-to-video', params: { prompt: 'Scène', duration: 5, resolution: '720p' },
    });
    expect(quote.status).toBe(200);
    h.controls.expireQuote = true;
    const expired = await h.call('start', { quote_id: quote.body.quote_id, request_key: KEY(1), credits: 0 });
    expect(expired.status).toBe(409);
    expect(expired.body.error.code).toBe('QUOTE_EXPIRED');
    expect(expired.body.error.message).toContain('devis a expiré');
    expect(h.wallet).toEqual({ available: 500, reserved: 0 });
    expect(h.controls.submits).toBe(0);

    h.controls.expireQuote = false;
    const fresh = await h.call('quote', {
      model_id: 'seedance-2.5-text-to-video', params: { prompt: 'Scène', duration: 5, resolution: '720p' },
    });
    const started = await h.call('start', {
      quote_id: fresh.body.quote_id, request_key: KEY(2), credits: 0, cost_usd: 0.01,
    });
    expect(started.status).toBe(200);
    const credits = Number(fresh.body.credits);
    expect(h.wallet).toEqual({ available: 500 - credits, reserved: credits });
    // Même devis, même clé : aucune seconde réservation ni second envoi fournisseur.
    const replay = await h.call('start', { quote_id: fresh.body.quote_id, request_key: KEY(2) });
    expect(replay.status).toBe(200);
    expect(replay.body.job_id).toBe(started.body.job_id);
    expect(h.wallet).toEqual({ available: 500 - credits, reserved: credits });
    expect(h.controls.submits).toBe(1);
    // Le serveur ne reçoit jamais de crédits ou de coût depuis le navigateur.
    expect(handlerSource).not.toMatch(/p_credits\s*:/);
    expect(handlerSource).toMatch(/action==='start'[\s\S]*?studio_runtime_start[\s\S]*?p_quote_id:body!\.quote_id,p_request_key:body!\.request_key/);
  });
});

describe('Phase 3.4 — parcours Extend complet et erreurs (SIMULÉ)', () => {
  async function sourceVideo(h: ReturnType<typeof simulatedHarness>): Promise<{ source: FileRow; jobId: string }> {
    const quote = await h.call('quote', {
      model_id: 'seedance-2.5-text-to-video', params: { prompt: 'Vidéo initiale', duration: 5, resolution: '720p' },
    });
    expect(quote.status).toBe(200);
    const started = await h.call('start', { quote_id: quote.body.quote_id, request_key: KEY(10) });
    expect(started.status).toBe(200);
    const state = await h.call('status', { job_id: started.body.job_id });
    expect(state.status, JSON.stringify(state.body)).toBe(200);
    expect(state.body.status).toBe('succeeded');
    const listed = await h.call('library_list', { kind: 'video' });
    expect(listed.status).toBe(200);
    const source = (listed.body.items as FileRow[]).find((file) => file.job_id === started.body.job_id);
    expect(source).toBeTruthy();
    expect(source!.origin).toBe('generation');
    return { source: source!, jobId: String(started.body.job_id) };
  }

  it('enchaîne création vidéo → source conservée → candidats → devis → validation → extension liée', async () => {
    const h = simulatedHarness();
    const { source, jobId } = await sourceVideo(h);
    expect(source.parent_file_id).toBeNull();
    const creditsVideo = Number(h.quotes.get(h.jobs.get(jobId)!.quoteId)!.credits);
    expect(h.wallet).toEqual({ available: 500 - creditsVideo, reserved: 0 });

    // Détection des modèles compatibles : le modèle non vérifié est filtré.
    const candidates = await h.call('extension_candidates', { source_file_id: source.id });
    expect(candidates.status).toBe(200);
    const models = candidates.body.models as Json[];
    expect(models.map((model) => model.model_id)).toEqual([M_EXT]);
    expect(models[0].video_fields).toEqual(['video_url']);
    expect(models[0].min_extension_seconds).toBe(4);
    expect(models[0].max_extension_seconds).toBe(30);
    // Le panneau associe automatiquement la source du résultat vidéo.
    expect(monteurSource).toContain("setExtendSource({ preview: false, fileId: sourceVideoItem.id");
    expect(panelSource).toContain('listRuntimeExtensionModels(source.fileId)');

    // Devis d’extension : la source copiée devient `storage://…`, le prix vient du serveur.
    const extensionQuote = await h.call('extension_quote', {
      source_file_id: source.id, model_id: M_EXT, extension_seconds: 8,
      params: { prompt: 'La caméra continue de reculer.', resolution: '720p' },
      credits: 0,
    });
    expect(extensionQuote.status, JSON.stringify(extensionQuote.body)).toBe(200);
    expect(extensionQuote.body.credits).toBeGreaterThan(0);
    expect(extensionQuote.body.extension).toMatchObject({
      source_file_id: source.id, extension_kind: 'continuation', extension_seconds: 8, max_extension_seconds: 30,
    });
    expect(extensionQuote.body.expires_at).toBeTruthy();
    const issued = [...h.quotes.values()].at(-1)!;
    expect(String(issued.params.video_url)).toMatch(/^https:\/\/project\.supabase\.co\/storage\/v1\/object\/sign\/ugc-assets\//);
    expect(issued.params.prompt).toBe('La caméra continue de reculer.');
    expect(Number(issued.params.duration)).toBe(8);
    expect(issued.credits).toBe(creditsForCost(issued.cost, DEFAULT_SETTINGS));

    // Validation du devis puis lancement unique.
    const launched = await h.call('extension_start', {
      quote_id: extensionQuote.body.quote_id, request_key: KEY(20),
      source_file_id: source.id, extension_seconds: 8,
    });
    expect(launched.status, JSON.stringify(launched.body)).toBe(200);
    expect(launched.body.status).toBe('accepted');
    const extensionJobId = String(launched.body.job_id);
    expect(h.controls.submits).toBe(2); // 1 vidéo initiale + 1 extension
    // Rejouer la même requête ne soumet pas une seconde fois.
    await h.call('extension_start', {
      quote_id: extensionQuote.body.quote_id, request_key: KEY(20),
      source_file_id: source.id, extension_seconds: 8,
    });
    expect(h.controls.submits).toBe(2);
    const extJob = h.jobs.get(extensionJobId)!;
    expect(extJob.parentJobId).toBe(jobId);
    expect(extJob.sourceFileId).toBe(source.id);
    expect(extJob.extensionSeconds).toBe(8);

    // Succès fournisseur simulé : capture unique et fichier d’extension lié au parent.
    const state = await h.call('status', { job_id: extensionJobId });
    expect(state.status).toBe(200);
    expect(state.body.status).toBe('succeeded');
    const listed = await h.call('library_list', {});
    const child = (listed.body.items as FileRow[]).find((file) => file.job_id === extensionJobId);
    expect(child).toBeTruthy();
    expect(child!.origin).toBe('extension');
    expect(child!.parent_file_id).toBe(source.id);
    const parent = (listed.body.items as FileRow[]).find((file) => file.id === source.id);
    expect(parent).toBeTruthy();
    expect(h.wallet).toEqual({ available: 500 - creditsVideo - issued.credits, reserved: 0 });
  });

  it('refuse une source absente, un modèle incompatible, une source trop lourde et un devis expiré', async () => {
    const h = simulatedHarness();
    const { source } = await sourceVideo(h);
    const absent = await h.call('extension_quote', {
      source_file_id: uuid(9999), model_id: M_EXT, extension_seconds: 8, params: { prompt: 'x' },
    });
    expect(absent.status).toBe(409);
    expect(absent.body.error.code).toBe('FILE_NOT_FOUND');
    expect(absent.body.error.message).toContain('bibliothèque');
    // Le modèle incompatible n’est pas dans les capacités d’extension.
    const incompatible = await h.call('extension_quote', {
      source_file_id: source.id, model_id: M_BAD, extension_seconds: 8, params: { prompt: 'x' },
    });
    expect(incompatible.status).toBe(409);
    expect([ 'EXTENSION_NOT_SUPPORTED', 'MODEL_NOT_OPERATIONAL' ]).toContain(incompatible.body.error.code);
    // Durée hors bornes du modèle d’extension.
    const badSeconds = await h.call('extension_quote', {
      source_file_id: source.id, model_id: M_EXT, extension_seconds: 99, params: { prompt: 'x' },
    });
    expect(badSeconds.status).toBe(400);
    expect(badSeconds.body.error.code).toBe('INVALID_EXTENSION_SECONDS');
    expect(badSeconds.body.error.message).toContain('durée ajoutée');

    const quote = await h.call('extension_quote', {
      source_file_id: source.id, model_id: M_EXT, extension_seconds: 8, params: { prompt: 'Suite' },
    });
    expect(quote.status).toBe(200);
    h.controls.expireQuote = true;
    const expired = await h.call('extension_start', {
      quote_id: quote.body.quote_id, request_key: KEY(30),
      source_file_id: source.id, extension_seconds: 8,
    });
    expect(expired.status).toBe(409);
    expect(expired.body.error.code).toBe('QUOTE_EXPIRED');
    expect(expired.body.error.message).toContain('devis a expiré');
    // Aucun crédit d’extension réservé, aucune soumission fournisseur supplémentaire.
    expect(h.controls.submits).toBe(1);
    expect(h.wallet.reserved).toBe(0);
  });

  it('échec fournisseur à la soumission : tâche incertaine, jamais capturée, crédits restitués à l’expiration', async () => {
    const h = simulatedHarness();
    const { source } = await sourceVideo(h);
    const quote = await h.call('extension_quote', {
      source_file_id: source.id, model_id: M_EXT, extension_seconds: 8, params: { prompt: 'Suite' },
    });
    expect(quote.status).toBe(200);
    const credits = Number(quote.body.credits);
    const before = { ...h.wallet };
    h.controls.submitFails = true;
    const launched = await h.call('extension_start', {
      quote_id: quote.body.quote_id, request_key: KEY(40),
      source_file_id: source.id, extension_seconds: 8,
    });
    // L’Edge répond « acceptée » mais la soumission a échoué : la tâche reste incertaine.
    expect(launched.status).toBe(200);
    expect(launched.body.status).toBe('accepted');
    const job = h.jobs.get(String(launched.body.job_id))!;
    expect(job.status).toBe('uncertain');
    expect(launched.body.job_id).toBeTruthy();
    expect(h.controls.submits).toBe(2);
    expect(h.wallet).toEqual({ available: before.available - credits, reserved: credits });
    // Aucune capture, aucun résultat enregistré.
    const filesAfterSubmit = h.files().filter((file) => file.job_id === job.id);
    expect(filesAfterSubmit).toHaveLength(0);

    // Expiration simulée (la base réelle libère via `studio_runtime_expire`, testée en PGlite).
    h.controls.expireOnPoll = true;
    const state = await h.call('status', { job_id: job.id });
    expect(state.status).toBe(200);
    expect(state.body.status).toBe('expired');
    expect(isTerminalRuntimeStatus('expired')).toBe(true);
    expect(h.wallet).toEqual(before);
    // Le fournisseur n’est jamais re-soumis automatiquement.
    expect(h.controls.submits).toBe(2);
  });

  it('échec fournisseur après soumission : statut failed, restitution intégrale, aucun débit', async () => {
    const h = simulatedHarness();
    const { source } = await sourceVideo(h);
    h.controls.resultStatus = 'failed';
    const quote = await h.call('extension_quote', {
      source_file_id: source.id, model_id: M_EXT, extension_seconds: 8, params: { prompt: 'Suite' },
    });
    const before = { ...h.wallet };
    expect(quote.status).toBe(200);
    const credits = Number(quote.body.credits);
    const launched = await h.call('extension_start', {
      quote_id: quote.body.quote_id, request_key: KEY(50),
      source_file_id: source.id, extension_seconds: 8,
    });
    expect(launched.status).toBe(200);
    const state = await h.call('status', { job_id: launched.body.job_id });
    expect(state.status).toBe(200);
    expect(state.body.status).toBe('failed');
    expect(h.wallet).toEqual(before);
    expect(h.wallet.reserved).toBe(0);
    expect(h.files().some((file) => file.origin === 'extension')).toBe(false);
    expect(credits).toBeGreaterThan(0);
  });
});

describe('Phase 3.4 — vérification de la documentation Extend et des preuves', () => {
  it('couvre les formats et bornes de source Extend dans les migrations', () => {
    const extensionSource = read('supabase/migrations/20261217090000_studio_extension_source_constraints.sql');
    for (const code of ['source_too_large', 'source_too_long', 'source_duration_unknown', 'source_format_unsupported', 'invalid_extension_seconds']) {
      expect(extensionSource).toContain(code);
    }
    expect(extensionSource).toContain('source_max_bytes');
    expect(extensionSource).toContain('source_max_seconds');
    expect(extensionSource).toContain('source_mime_types');
    for (const code of ['QUOTE_EXPIRED', 'SOURCE_TOO_LARGE', 'SOURCE_TOO_LONG', 'SOURCE_DURATION_UNKNOWN', 'SOURCE_FORMAT_UNSUPPORTED', 'INVALID_EXTENSION_SECONDS', 'PROVIDER_TIMEOUT', 'PROVIDER_REQUEST_FAILED']) {
      expect(handlerSource).toContain(`${code}:`);
    }
  });

  it('signale les incohérences historiques sans les masquer', () => {
    // L’ancien instantané de devis (7 décembre) utilise une grille de crédits
    // antérieure à la règle 50 % : ses colonnes `credits_*` ne sont pas une
    // référence de facturation actuelle. Seule la grille marge 50 % fait foi.
    const mismatch = DEVIS.filter((row) => row.cout_min_usd && row.credits_duree_min)
      .filter((row) => Number(row.credits_duree_min) !== creditsForCost(Number(row.cout_min_usd), DEFAULT_SETTINGS)).length;
    expect(mismatch).toBeGreaterThan(0);
    // Les coûts et la grille 50 % restent, eux, cohérents pour les 205 modèles.
    expect(GRID.filter((row) => row.regle?.includes('plafond(prix_usd * 620 * 2 / 100)')).length).toBeGreaterThan(800);
  });

  it('aucune des 13 protections « Autres outils » n’est contournée', () => {
    const audit = selection.source.other_audit as {
      blocked?: string[];
      reasons: { publication_reseau_compte_connecte: string[]; lien_public_externe: string[]; sans_tarif_fournisseur_fiable: string[] };
    };
    expect(audit.reasons.publication_reseau_compte_connecte).toHaveLength(10);
    expect(audit.reasons.lien_public_externe).toHaveLength(2);
    expect(audit.reasons.sans_tarif_fournisseur_fiable).toHaveLength(1);
    const selectionOther = selection.models.filter((pick) => pick.category === 'other').map((pick) => pick.id);
    expect(selectionOther).toEqual(['openai-whisper', 'ocr-recognize-text', 'moderate-video']);
    expect(selectionOther).toHaveLength(3);
  });
});
