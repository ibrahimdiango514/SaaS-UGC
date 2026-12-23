import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import taxonomyData from '../src/studio/catalogue/taxonomy.json';
import { canonicalCategoryOf } from '../src/studio/catalogue/categories';
import {
  buildPayload, coerceParam, durationLabel, formatCredits, initialValues, validateDraft,
} from '../src/studio/catalogue/payload';
import type {
  CatalogueCoherence, CatalogueFile, CatalogueModel, CatalogueParam, TaxonomyEntry,
} from '../src/studio/catalogue/types';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const catalogue = JSON.parse(read('../public/catalogue/sorahnex-studio.json')) as CatalogueFile;
const coherence = JSON.parse(read('../public/catalogue/sorahnex-studio-coherence.json')) as CatalogueCoherence;
const taxonomy = taxonomyData as TaxonomyEntry[];
const models = catalogue.models;
const source = read('../src/studio/MonteurCreation.tsx');
const librarySource = read('../src/studio/workspace/library.ts');

const DURATION_FIELDS = new Set([
  'duration', 'duration_seconds', 'video_length', 'seconds', 'clip_length',
  'max_duration', 'num_frames', 'length',
]);

const OWNER_LABELS = [
  'Texte vers Image',
  'Édition d’image',
  'Texte vers Vidéo',
  'Image vers Vidéo',
  'Montage vidéo et Extend',
  'Audio et Voix',
  'Avatars et Lipsync',
  'Image vers 3D',
  'Texte vers 3D',
  'Entraînement LoRA',
  'Génération de texte',
  'LLM et Assistants IA',
  'Styles et Visages LoRA',
  'Autres outils IA',
];

function validValue(param: CatalogueParam): string | boolean | number | string[] {
  if (param.type === 'enum') return String((param.options ?? [''])[0]);
  if (param.type === 'boolean') return true;
  if (param.type === 'array') return ['https://exemple.test/fichier.png'];
  if (param.type === 'int') return '4';
  if (param.type === 'number') return '1.5';
  if (param.type === 'object') return '{"cle":"valeur"}';
  return 'https://exemple.test/fichier.png';
}

describe('catalogue du Studio — cohérence', () => {
  it('classe les 878 modèles du catalogue public dans les 14 catégories officielles', () => {
    expect(coherence.totalMuapi).toBe(878);
    expect(coherence.totalStored).toBe(878);
    expect(coherence.totalClassified).toBe(878);
    expect(coherence.totalAutres).toBe(0);
    expect(models).toHaveLength(coherence.totalStored);
    expect(models.every((model) => model.categories.length > 0)).toBe(true);
    expect(taxonomy.some((entry) => entry.id === 'other')).toBe(true);
  });

  it('expose les 14 catégories officielles, dans l’ordre demandé, avec nom, description et icône', () => {
    expect(taxonomy.map((entry) => entry.label)).toEqual(OWNER_LABELS);
    expect(new Set(taxonomy.map((entry) => entry.id)).size).toBe(OWNER_LABELS.length);
    expect(taxonomy.every((entry) => entry.description.trim().length > 10)).toBe(true);
    expect(taxonomy.every((entry) => typeof entry.icon === 'string' && entry.icon.length > 0)).toBe(true);
  });

  it('classe chaque modèle dans une seule catégorie officielle', () => {
    const ids = new Set(taxonomy.map((entry) => entry.id));
    for (const model of models) {
      expect(ids.has(canonicalCategoryOf(model)), `${model.id} → ${canonicalCategoryOf(model)}`).toBe(true);
    }
    // Les étiquettes de classification d’origine restent comptées sans perte.
    const recomputed: Record<string, number> = {};
    for (const model of models) for (const id of model.categories) recomputed[id] = (recomputed[id] ?? 0) + 1;
    expect(recomputed).toEqual(coherence.byCategory);
  });

  it('garde les 14 catégories visibles dans le monteur, même celles à faible inventaire', () => {
    expect(librarySource).toContain('return TAXONOMY.map((entry) => {');
    expect(librarySource).not.toContain('if (list.length === 0) continue;');
    expect(librarySource).toContain('preparing: models.length < SELECTION_MIN');
    expect(source).toContain('buildLibrary(');
    expect(source).toContain('sorahnex-studio-selection.json');
    expect(source).not.toContain('PREVIEW_MODELS');
  });

  it('affiche chaque modèle avec son nom public, jamais un nom de fournisseur technique', () => {
    for (const model of models) {
      expect(model.name.trim().length).toBeGreaterThan(0);
      expect(model.name).not.toMatch(/muapi/i);
    }
    expect(source).not.toMatch(/muapi/i);
  });
});

describe('fiche de chaque modèle — durée et champs obligatoires', () => {
  it('ne déclare une durée que si la fiche donne un minimum, un maximum ou des choix numériques', () => {
    let ranges = 0;
    let selects = 0;
    for (const model of models) {
      const duration = model.duration;
      if (!duration) continue;
      const durationParam = model.params.find((param) => param.key === duration.field);
      expect(durationParam, `${model.id} : la durée doit être un champ de la fiche`).toBeTruthy();
      expect(DURATION_FIELDS.has(duration.field), `${model.id} : ${duration.field}`).toBe(true);
      if (duration.kind === 'range') {
        ranges += 1;
        expect(typeof duration.min).toBe('number');
        expect(typeof duration.max).toBe('number');
        expect(duration.max as number).toBeGreaterThanOrEqual(duration.min as number);
        expect(duration.step).toBeGreaterThan(0);
        expect(durationLabel(duration)).toMatch(/à/);
      } else {
        selects += 1;
        expect((duration.options ?? []).length).toBeGreaterThanOrEqual(2);
        expect((duration.options ?? []).every((value) => Number.isFinite(value))).toBe(true);
      }
    }
    expect(ranges).toBe(coherence.withDurationRange);
    expect(selects).toBe(coherence.withDurationSelect);
    expect(coherence.withoutDuration + ranges + selects).toBe(coherence.totalStored);
    // Aucun contrôle de durée vide : l'interface ne rend le bloc que si la fiche en déclare un.
    expect(source).toContain('durationCtl && (');
    expect(librarySource).toContain('if (!duration) return null;');
  });

  it('rend saisissable chaque champ obligatoire, sans champ caché', () => {
    for (const model of models) {
      const keys = new Set(model.params.map((param) => param.key));
      for (const required of model.required) {
        expect(keys.has(required), `${model.id} : ${required} manque à la fiche`).toBe(true);
        const param = model.params.find((candidate) => candidate.key === required);
        expect(param?.required, `${model.id} : ${required} doit être marqué obligatoire`).toBe(true);
      }
    }
    expect(coherence.syntheticRequiredFields).toBe(0);
    expect(source).toContain('plan.promptParam.required');
    // Chaque champ obligatoire est rendu saisissable : la description, les
    // références, la durée, le format, la résolution, puis les paramètres
    // supplémentaires listés par `formPlan`.
    expect(librarySource).toContain('export function formPlan');
    expect(librarySource).toContain('extraParams: CatalogueParam[]');
    expect(source).toContain('plan.extraParams');
    expect(librarySource).toContain('validateDraft(model, values)');
  });

  it('valide une fiche réelle avec tous ses champs obligatoires', () => {
    const model = models.find((candidate) => candidate.required.length >= 2 && candidate.duration) as CatalogueModel;
    const values = initialValues(model);
    const blocked = validateDraft(model, values);
    expect(blocked.ok).toBe(false);
    expect(blocked.missing.length).toBeGreaterThan(0);
    for (const param of model.params.filter((candidate) => candidate.required)) values[param.key] = validValue(param);
    const payload = buildPayload(model, values);
    expect(payload.ok).toBe(true);
    if (payload.ok) {
      const params = payload.payload.params as Record<string, unknown>;
      for (const key of model.required) expect(params).toHaveProperty(key);
    }
  });
});

describe('payload — types réels', () => {
  it('envoie un entier comme entier, jamais comme chaîne', () => {
    const model = models.find((candidate) => candidate.params.some((param) => param.type === 'int')) as CatalogueModel;
    const param = model.params.find((candidate) => candidate.type === 'int') as CatalogueParam;
    const coerced = coerceParam(param, '7');
    expect(coerced.ok).toBe(true);
    if (coerced.ok) expect(typeof coerced.value).toBe('number');
    expect(coerceParam(param, '7,5').ok).toBe(false);

    const values = initialValues(model);
    values[param.key] = '7';
    for (const required of model.params.filter((candidate) => candidate.required)) values[required.key] = validValue(required);
    const payload = buildPayload(model, values);
    expect(payload.ok).toBe(true);
    if (payload.ok) expect(typeof (payload.payload.params as Record<string, unknown>)[param.key]).toBe('number');
  });

  it('envoie un tableau comme tableau, jamais comme chaîne', () => {
    const model = models.find((candidate) => candidate.params.some((param) => param.type === 'array' && param.required)) as CatalogueModel;
    const param = model.params.find((candidate) => candidate.type === 'array') as CatalogueParam;
    const values = initialValues(model);
    for (const required of model.params.filter((candidate) => candidate.required)) values[required.key] = validValue(required);
    values[param.key] = 'https://exemple.test/a.png\nhttps://exemple.test/b.png';
    const payload = buildPayload(model, values);
    expect(payload.ok).toBe(true);
    if (payload.ok) {
      const sent = (payload.payload.params as Record<string, unknown>)[param.key];
      expect(Array.isArray(sent)).toBe(true);
      expect((sent as unknown[]).length).toBe(2);
    }
  });

  it('refuse une fiche dont un champ obligatoire est vide', () => {
    const model = models.find((candidate) => candidate.required.length > 0) as CatalogueModel;
    const values = initialValues(model);
    const result = buildPayload(model, values);
    expect(result.ok).toBe(false);
  });
});

describe('affichage — crédits uniquement, aucune fuite technique', () => {
  it('ne produit aucun symbole monétaire', () => {
    expect(formatCredits(12)).toBe('12 crédits');
    expect(formatCredits(0.5)).toBe('0.5 crédit');
    expect(formatCredits(null)).toBeNull();
    expect(formatCredits(Number.NaN)).toBeNull();
    for (const value of [formatCredits(12), formatCredits(0.5)]) {
      expect(value).not.toMatch(/[€$]|FCFA|USD|EUR/);
    }
  });

  it('aucun prix monétaire ni nom de fournisseur dans l’écran du monteur', () => {
    expect(source).not.toMatch(/€|\$\s?\d/);
    expect(source).not.toMatch(/\b(?:FCFA|USD|EUR|USDT)\b/);
    expect(source).not.toMatch(/muapi/i);
    expect(source).not.toMatch(/VITE_[A-Z_]*KEY/);
    expect(source).not.toMatch(/bearer\s+[a-z0-9]/i);
    expect(source).not.toMatch(/\bslate-|\bcyan-|\bblue-/);
  });

  it('ne contient aucune clé d’API dans le catalogue statique', () => {
    const raw = read('../public/catalogue/sorahnex-studio.json');
    expect(raw).not.toMatch(/api[_-]?key/i);
    expect(raw).not.toMatch(/authorization/i);
    expect(raw).not.toMatch(/bearer\s+[a-z0-9]/i);
  });
});
