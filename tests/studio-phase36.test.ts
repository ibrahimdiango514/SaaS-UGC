/**
 * Phase 3.6 — développement final du Studio.
 *
 * Tests HORS LIGNE uniquement : routes, URL ZIP publique des LoRA Trainer,
 * garde-fou des schémas de sortie vides, prix mesurés (devis locaux) et
 * intégrations Extend. Aucun appel Supabase/MuAPI, aucune génération.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { creditsForCost, DEFAULT_SETTINGS } from '../supabase/functions/studio-runtime/pricing';
import { assessment } from '../supabase/functions/studio-runtime/core';
import { validateMuapiInput, isHttpsInput, declaredExternalLink } from '../supabase/functions/universal-catalog/schema';
import { declaredPublicLink, isPublicHttpsUrl } from '../src/studio/catalogue/input-files';
import { buildExtendTools, buildLibrary, buildModelParams, formPlan, initialDraft } from '../src/studio/workspace/library';
import type { CatalogueFile, CatalogueModel, SelectionFile } from '../src/studio/catalogue/types';
import type { Json } from '../supabase/functions/studio-runtime/core';

const root = resolve(__dirname, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const json = <T,>(path: string) => JSON.parse(read(path)) as T;

const catalogue = json<CatalogueFile>('public/catalogue/sorahnex-studio.json');
const selection = json<SelectionFile>('public/catalogue/sorahnex-studio-selection.json');
const fiches = new Map<string, CatalogueModel>(
  [...catalogue.models, ...(selection.catalogue_complements ?? [])].map((model) => [model.id, model]),
);

const TRAINERS_ZIP = [
  'flux-1-dev-style-lora-trainer', 'flux-2-klein-4b-style-lora-trainer',
  'flux-2-klein-9b-style-lora-trainer', 'qwen-image-2512-lora-trainer',
  'qwen-image-lora-trainer', 'z-image-base-lora-trainer', 'z-image-lora-trainer',
];

function model(overrides: Json = {}): Json {
  return {
    provider_model_id: 'modele-test', display_name: 'Modèle test', category: 'Text to Image',
    account_access: 'available', public_catalog_present: true, provider_enabled: true,
    coming_soon: false, runtime_enabled: true, spec_hash: 'hash',
    endpoint_evidence: { endpoint: '/api/v1/modele-test' },
    input_schema: { schemas: { input_data: {
      type: 'object', endpoint_url: 'modele-test', required: ['prompt'],
      properties: { prompt: { type: 'string' } },
    } } },
    output_schema: { schemas: { properties: {
      id: { type: 'string' }, status: { type: 'string' },
      output: { type: 'object', properties: {
        image: { type: 'string', format: 'uri', field: 'image' },
      } },
    } } },
    runtime_config: {
      adapter: 'muapi_prediction_v1', estimate_path: '/api/v1/models/modele-test/estimate-cost',
      credits: 4, quota_kind: 'image', max_cost_usd: 0.3, billing: 'metered',
      verified_hash: 'hash', verified_at: '2026-12-23T00:00:00Z', enabled: true,
      allowed_plans: ['pro'], revision: 1,
    },
    ...overrides,
  };
}

describe('Phase 3.6 — route /app/studio/generation', () => {
  it('ouvre l’espace complet et masque la barre latérale globale', () => {
    const app = read('src/App.tsx');
    const layout = read('src/components/Layout.tsx');
    expect(app).toContain('path="studio/generation" element={<MonteurCreation />}');
    expect(app).toContain('path="studio" element={<MonteurCreation />}');
    expect(layout).toContain("location.pathname === '/app/studio' || location.pathname === '/app/studio/generation'");
    const monteur = read('src/studio/MonteurCreation.tsx');
    expect(monteur).toContain('monteur-public-link-');
    expect(monteur).not.toContain('Ce modèle attend un lien public fourni par le fournisseur : génération indisponible dans le Studio.');
  });
});

describe('Phase 3.6 — URL ZIP HTTPS des LoRA Trainer', () => {
  it('détecte les 7 trainers dataset/data et laisse les médias privés inchangés', () => {
    const trouves: string[] = [];
    for (const pick of selection.models) {
      const fiche = fiches.get(pick.id)!;
      const publics = formPlan(fiche).publicLinkParams;
      if (publics.length) trouves.push(fiche.id);
      if (/lora-trainer$/.test(fiche.id)) {
        expect(publics.map((param) => param.key), fiche.id).toEqual([/^flux-1/.test(fiche.id) || /^flux-2/.test(fiche.id) ? 'dataset' : 'data']);
        expect(fiche.params.some((param) => declaredPublicLink(param)), fiche.id).toBe(true);
      } else {
        // Les références média ordinaires restent des imports privés.
        for (const param of fiche.params) {
          if (/^(images_list|videos_list|audios_list|image_url|video_url|audio_url)$/.test(param.key)
              && !/public\s+url/i.test(`${param.label} ${param.description ?? ''}`)) {
            expect(declaredPublicLink(param), `${fiche.id}:${param.key}`).toBe(false);
          }
        }
      }
    }
    expect(trouves.sort()).toEqual([...TRAINERS_ZIP].sort());
  });

  it('accepte le lien public du trainer et bloque HTTP, IP privée, identifiants et port', () => {
    const fiche = fiches.get('flux-1-dev-style-lora-trainer')!;
    const plan = formPlan(fiche);
    expect(plan.publicLinkParams.map((param) => param.key)).toEqual(['dataset']);
    expect(plan.mediaParams).toEqual([]);
    const draft = initialDraft(fiche);
    expect(draft.dataset).toBe('');

    const valide = buildModelParams(fiche, { ...draft, dataset: 'https://cdn.example.com/train.zip' });
    expect(valide.ok).toBe(true);
    expect(valide.params.dataset).toBe('https://cdn.example.com/train.zip');

    for (const url of [
      'http://cdn.example.com/train.zip', 'https://127.0.0.1/train.zip', 'https://10.0.0.5/train.zip',
      'https://169.254.169.254/train.zip', 'https://localhost/train.zip', 'https://cdn.example.com:8443/train.zip',
      'https://user:pass@cdn.example.com/train.zip', 'https://intranet/train.zip', 'https://foo.test/train.zip',
    ]) {
      expect(isPublicHttpsUrl(url), url).toBe(false);
      const built = buildModelParams(fiche, { ...draft, dataset: url });
      expect(built.ok, url).toBe(false);
      expect(built.errors.dataset, url).toContain('Lien HTTPS public requis');
    }
    const vide = buildModelParams(fiche, draft);
    expect(vide.ok).toBe(false);
    expect(vide.missing).toContain('dataset');
  });

  it('le front et le backend appliquent le même contrôle HTTPS public', () => {
    const echantillons = [
      'https://cdn.example.com/train.zip', 'http://cdn.example.com/train.zip',
      'https://127.0.0.1/a.zip', 'https://10.0.0.5/a.zip', 'https://172.16.4.2/a.zip',
      'https://192.168.1.10/a.zip', 'https://100.64.0.1/a.zip', 'https://[::1]/a.zip',
      'https://localhost/a.zip', 'https://service.local/a.zip', 'https://thing.home.arpa/a.zip',
      'https://foo.test/a.zip', 'https://user:pass@cdn.example.com/a.zip', 'https://cdn.example.com:8443/a.zip',
    ];
    for (const url of echantillons) {
      expect(isPublicHttpsUrl(url), url).toBe(isHttpsInput(url));
    }
    const champ = { type: 'string', field: 'zip', title: 'Dataset Zip URL', description: 'URL to ZIP archive containing training images.' };
    expect(declaredExternalLink(champ)).toBe(true);
    expect(validateMuapiInput({ schemas: { input_data: { type: 'object', properties: { dataset: champ }, required: ['dataset'] } } }, { dataset: 'https://cdn.example.com/train.zip' }).ok).toBe(true);
    expect(validateMuapiInput({ schemas: { input_data: { type: 'object', properties: { dataset: champ }, required: ['dataset'] } } }, { dataset: 'http://cdn.example.com/train.zip' }).ok).toBe(false);
  });
});

describe('Phase 3.6 — schémas de sortie vides', () => {
  it('un schéma de sortie vide rend le modèle non opérationnel, sans inventer de champ', () => {
    expect(assessment(model(), 'credits').blockers).toEqual([]);
    for (const vide of [
      { schemas: { properties: {} } },
      { schemas: { properties: { output: { type: 'object', properties: {} } } } },
      { schemas: { properties: { id: { type: 'string' }, status: { type: 'string' } } } },
    ]) {
      const result = assessment(model({ output_schema: vide }), 'credits');
      expect(result.operational).toBe(false);
      expect(result.blockers).toContain('RESPONSE_CONTRACT_UNSUPPORTED');
    }
    // Un modèle sans schéma de sortie déclaré garde son verrou existant.
    const absent = assessment(model({ output_schema: null }), 'credits');
    expect(absent.blockers).not.toContain('RESPONSE_CONTRACT_UNSUPPORTED');
    // Les trois sorties statiques vides restent telles quelles : rien n'est inventé.
    for (const id of ['nano-banana-3', 'nano-banana-3-edit', 'ltx-2.3-video-extend']) {
      expect(fiches.get(id)!.outputs).toEqual([]);
      expect(selection.models.find((pick) => pick.id === id)!.status).toBe('verification');
    }
  });
});

describe('Phase 3.6 — prix mesurés et six coûts manquants', () => {
  const migration = read('supabase/migrations/20261225120000_studio_phase36_measured_prices.sql');
  const lignes: Record<string, { min: number; maxText: string; credits: number }> = {
    'pixverse-v5.5-i2v': { min: 0.30, maxText: '0.30, 1.32', credits: 4 },
    'ltx-2-19b-lipsync': { min: 0.098, maxText: '0.098, 0.195', credits: 2 },
    'runway-aleph-v2v': { min: 0.90, maxText: '0.90, 0.90', credits: 12 },
    'flux-3-video-extend': { min: 1.25, maxText: '1.25, 8.40', credits: 16 },
    'flux-1-dev-style-lora-trainer': { min: 2.50, maxText: '2.50, 2.50', credits: 31 },
  };

  it('aligne les cinq divergences sur les devis locaux et garde la formule serveur', () => {
    for (const [id, attendu] of Object.entries(lignes)) {
      expect(migration, id).toContain(`('${id}', ${attendu.maxText})`);
      expect(creditsForCost(attendu.min, DEFAULT_SETTINGS)).toBe(attendu.credits);
    }
    // Aucune activation ni validation n'est écrite par la migration.
    expect(migration).not.toMatch(/verified_at\s*=/);
    expect(migration).not.toMatch(/verified_hash\s*=/);
    expect(migration).not.toMatch(/\benabled\s*=/);
  });

  it('le catalogue commercial affiche « Dès » sur le coût minimum mesuré', () => {
    expect(migration).toContain("c.credit_pricing->>'min_cost_usd'");
    expect(migration).toContain('join saas_ugc.studio_runtime_configs c on c.model_id = v.id');
    expect(migration).not.toContain('studio_credits_for_margin(v.max_cost_usd)');
  });

  it('les six modèles sans coût confirmé restent hors génération payante', () => {
    const sansCout = ['nano-banana-3', 'nano-banana-3-edit', 'happywan-prime-spicy-text-to-video',
      'happywan-prime-reference-to-video', 'happywan-prime-extend', 'kimi-k3-1-pro-abliterated'];
    for (const id of sansCout) {
      expect(selection.models.find((pick) => pick.id === id)?.status, id).toBe('verification');
      expect(migration, id).not.toContain(`'${id}'`);
      const sansPrix = assessment(model({
        provider_model_id: id,
        runtime_config: { ...model().runtime_config, max_cost_usd: 0 },
      }), 'credits');
      expect(sansPrix.operational).toBe(false);
      expect(sansPrix.blockers).toContain('PRICING_REQUIRED');
    }
  });
});

describe('Phase 3.6 — intégrations Extend', () => {
  it('conserve les 9 modèles Extend réels, hors navigation, et les capacités SQL', () => {
    const extend = buildExtendTools(catalogue.models, selection);
    expect(extend).toHaveLength(9);
    const library = buildLibrary(catalogue.models, selection);
    const montage = library.find((entry) => entry.categoryId === 'video-editing')!;
    for (const outil of extend) {
      expect(montage.models.some((fiche) => fiche.id === outil.id), outil.id).toBe(false);
      expect(outil.params.some((param) => param.key === 'video_url'), outil.id).toBe(true);
    }
    const capabilities = read('livrables/N-extension-capabilities-2026-12-09.sql');
    const extendsPreuves = readdirSync(join(root, 'livrables')).filter((file) => file.startsWith('N-extension-capabilities'));
    expect(extendsPreuves.length).toBe(1);
    for (const id of extend.map((outil) => outil.id)) expect(capabilities, id).toContain(`('${id}', 'continuation'`);
  });
});
