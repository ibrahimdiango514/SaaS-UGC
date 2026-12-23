/**
 * Moteur Studio unique — vérifications de cohérence, sans réseau ni génération.
 *
 * Ces tests protègent trois choses qui ont réellement cassé la bascule
 * précédente :
 *   1. l'identifiant transmis par le monteur doit être celui que le moteur
 *      accepte (`provider_model_id`), jamais un UUID de catalogue historique ;
 *   2. un champ média ne doit jamais être envoyé comme une URL publique ;
 *   3. un champ obligatoire vide doit bloquer le devis AVANT tout appel serveur.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  runtimeInputSchema, runtimeInitialValues, runtimeMissing, runtimeParams, runtimeNumberBounds,
  humanFieldLabel,
} from '../src/studio/runtime/schema';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

/** Forme exacte produite par `customerSchema` du serveur (règles seules). */
const schema = {
  schemas: {
    input_data: {
      type: 'object',
      required: ['prompt', 'image_url'],
      'x-order-properties': ['prompt', 'image_url', 'aspect_ratio', 'duration', 'seed'],
      properties: {
        prompt: { type: 'string', minLength: 3 },
        image_url: { type: 'string', format: 'uri' },
        aspect_ratio: { type: 'string', enum: ['9:16', '16:9'], default: '9:16' },
        duration: { type: 'integer', minimum: 2, maximum: 10, default: 5 },
        seed: { type: 'integer' },
      },
    },
  },
};

describe('schéma client du moteur unique', () => {
  it('respecte l’ordre publié et les champs obligatoires', () => {
    const parsed = runtimeInputSchema(schema);
    expect(parsed).not.toBeNull();
    expect(parsed!.fields.map((field) => field.key)).toEqual(['prompt', 'image_url', 'aspect_ratio', 'duration', 'seed']);
    expect(parsed!.required).toEqual(['prompt', 'image_url']);
    expect(parsed!.fields.find((field) => field.key === 'prompt')!.required).toBe(true);
  });

  it('reconnaît un champ média par son nom et interdit toute URL publique', () => {
    const parsed = runtimeInputSchema(schema)!;
    const image = parsed.fields.find((field) => field.key === 'image_url')!;
    expect(image.media).toBe('image');
    expect(read('src/studio/runtime/client.ts')).toContain('uploadUniversalInput');
    expect(read('supabase/functions/studio-runtime/handler.ts')).toContain('storage://');
  });

  it('applique les défauts sans inventer de valeur', () => {
    const parsed = runtimeInputSchema(schema)!;
    expect(runtimeInitialValues(parsed)).toEqual({ aspect_ratio: '9:16', duration: 5 });
  });

  it('bloque un devis si un champ obligatoire est vide', () => {
    const parsed = runtimeInputSchema(schema)!;
    const values = runtimeInitialValues(parsed);
    expect(runtimeMissing(parsed.fields, values).map((field) => field.key)).toEqual(['prompt', 'image_url']);
    values.prompt = 'Une scène';
    values.image_url = 'storage://ws/studio-inputs/x.png';
    expect(runtimeMissing(parsed.fields, values)).toEqual([]);
  });

  it('n’envoie jamais une valeur vide écraser un défaut fournisseur', () => {
    const parsed = runtimeInputSchema(schema)!;
    const params = runtimeParams(parsed.fields, {
      prompt: 'Une scène', image_url: 'storage://ws/studio-inputs/x.png',
      aspect_ratio: '', duration: '7', seed: undefined,
    });
    expect(params).toEqual({ prompt: 'Une scène', image_url: 'storage://ws/studio-inputs/x.png', duration: 7 });
  });

  it('expose des bornes numériques réelles', () => {
    const parsed = runtimeInputSchema(schema)!;
    const duration = parsed.fields.find((field) => field.key === 'duration')!;
    expect(runtimeNumberBounds(duration)).toEqual({ min: 2, max: 10, step: 1 });
  });

  it('refuse un schéma absent plutôt que d’inventer des champs', () => {
    expect(runtimeInputSchema(null)).toBeNull();
    expect(runtimeInputSchema({ schemas: { input_data: { properties: {} } } })).toBeNull();
  });

  it('libelle en français les champs connus', () => {
    expect(humanFieldLabel('aspect_ratio')).toBe('Format');
    expect(humanFieldLabel('unknown_field')).toBe('Unknown field');
  });
});

describe('cohérence des identifiants entre catalogue et moteur', () => {
  it('le moteur expose l’identifiant fournisseur, pas l’UUID du catalogue historique', () => {
    const core = read('supabase/functions/studio-runtime/core.ts');
    expect(core).toContain('model_id:model.provider_model_id');
    expect(core).not.toContain('model_id:model.id');
  });

  it('le monteur transmet exactement cet identifiant', () => {
    const monteur = read('src/studio/MonteurCreation.tsx');
    // Devis, détail du modèle et suivi lisent la fiche par son identifiant fournisseur.
    expect(monteur).toContain('requestRuntimeQuote(model.id');
    expect(monteur).toContain('loadRuntimeModels({ query: id })');
    expect(monteur).toContain('item.model_id === id');
    const screen = read('src/studio/runtime/StudioRuntimeGeneration.tsx');
    expect(screen).toContain("search.get('model')");
    expect(screen).toContain('item.model_id === modelId');
  });

  it('le catalogue statique ne contient que des identifiants fournisseur', () => {
    const catalogue = JSON.parse(read('public/catalogue/sorahnex-studio.json')) as { models: Array<{ id: string }> };
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    expect(catalogue.models.length).toBeGreaterThan(800);
    expect(catalogue.models.some((model) => uuid.test(model.id))).toBe(false);
  });
});

describe('un seul chemin client', () => {
  it('la route de génération pointe sur le moteur unique', () => {
    const app = read('src/App.tsx');
    expect(app).toContain('path="studio/generation" element={<StudioRuntimeGeneration />}');
    expect(app).toContain('LEGACY_STUDIO_ENGINE ? <GenerationStudio /> : <Navigate to="/app/studio/generation" replace />');
    expect(app).toContain("import.meta.env.VITE_STUDIO_LEGACY_ENGINE === '1'");
  });

  it('le client n’appelle plus le moteur historique depuis le nouvel écran', () => {
    const screen = read('src/studio/runtime/StudioRuntimeGeneration.tsx');
    expect(screen).not.toContain('reelora_start_generation');
    expect(screen).not.toContain('reelora-video');
    expect(screen).toContain("from './client'");
    expect(read('src/studio/runtime/client.ts')).toContain('universalRuntime');
  });

  it('le nom réseau de la fonction est résolu, jamais écrit en dur', () => {
    const api = read('src/lib/api.ts');
    expect(api).toContain("invokeEdge<T>(edgeFunctionName('studioRuntime'),{...body,action})");
  });
});
