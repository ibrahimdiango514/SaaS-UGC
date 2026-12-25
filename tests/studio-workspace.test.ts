import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type {
  CatalogueDuration, CatalogueFile, CatalogueModel, CatalogueParam, ModelStatus, SelectionFile,
} from '../src/studio/catalogue/types';
import {
  MODEL_STATUS_LABELS, SELECTION_MAX, SELECTION_MIN, TAXONOMY, allEntries, buildExtendTools, buildLibrary,
  buildModelParams, durationControl, entryForModel, exampleQuoteCredits, filterLibrary, formPlan,
  initialDraft, isExtendModel, isOperational, modelStatusLabel, modelSummary, promptCopy,
  videoModesOf, type StudioEntry,
} from '../src/studio/workspace/library';

/**
 * Logique pure de l'espace de création (sans React, sans réseau).
 *
 * - la bibliothèque permanente affiche les 14 catégories de la taxonomie,
 *   même celles qui ont peu de modèles ;
 * - chaque catégorie expose la sélection commerciale réelle (10 à 20 modèles
 *   lorsque l'inventaire le permet), avec un statut distinct de la présence ;
 * - les durées et options proposées viennent de la fiche du modèle, plafonnées
 *   à 30 s pour le Studio ;
 * - le devis d'aperçu suit la durée réelle ; aucune valeur n'est inventée.
 */
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const catalogue = JSON.parse(read('../public/catalogue/sorahnex-studio.json')) as CatalogueFile;
const selection = JSON.parse(read('../public/catalogue/sorahnex-studio-selection.json')) as SelectionFile;

const CATEGORIES_ATTENDUES = [
  'Texte vers Image',
  'Édition d’image',
  'Texte vers Vidéo',
  'Image vers Vidéo',
  'Montage vidéo',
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

const EFFECTIFS_ATTENDUS: Record<string, number> = {
  'image-generation': 20,
  'image-editing': 20,
  'video-generation': 18,
  'video-from-image': 20,
  'video-editing': 9,
  audio: 20,
  'lipsync-avatar': 16,
  'image-to-3d': 7,
  'text-to-3d': 3,
  training: 11,
  lora: 15,
  'text-assistant': 20,
  llm: 20,
  other: 3,
};

function model(overrides: Partial<CatalogueModel> & Pick<CatalogueModel, 'id' | 'name' | 'category' | 'categories'>): CatalogueModel {
  return {
    description: '',
    group: null,
    domain: null,
    family: null,
    availability: { status: 'public', reason: '' },
    duration: null,
    required: [],
    params: [],
    outputs: ['video'],
    ...overrides,
  };
}

const prompt: CatalogueParam = { key: 'prompt', label: 'Prompt', type: 'text', required: true };

const modeleImage = model({
  id: 'modele-image', name: 'Portrait studio', category: 'Text to Image', categories: ['image-generation'],
  outputs: ['image'], required: ['prompt'], params: [prompt],
});

const modeleT2V = model({
  id: 'modele-t2v', name: 'Cinéma 1080p', category: 'Text to Video', categories: ['video-generation'],
  duration: { field: 'duration', kind: 'range', label: 'Duration', min: 4, max: 12, step: 1, default: 6, required: false, unit: 'secondes' },
  required: ['prompt'],
  params: [
    prompt,
    { key: 'aspect_ratio', label: 'Aspect Ratio', type: 'enum', required: false, options: ['16:9', '9:16'], default: '16:9' },
    { key: 'resolution', label: 'Resolution', type: 'enum', required: false, options: ['720p', '1080p'], default: '1080p' },
    { key: 'duration', label: 'Duration', type: 'int', required: false, min: 4, max: 12 },
  ],
});

const modeleI2V = model({
  id: 'modele-i2v', name: 'Portrait animé', category: 'Image to Video', categories: ['video-from-image'],
  required: ['image_url'],
  params: [
    prompt,
    { key: 'image_url', label: 'Image URL', type: 'text', required: true },
    { key: 'aspect_ratio', label: 'Aspect Ratio', type: 'enum', required: false, options: ['9:16', '16:9'] },
  ],
});

const modeleV2V = model({
  id: 'modele-v2v', name: 'Nettoyage vidéo', category: 'Video to Video', categories: ['video-editing'],
  required: ['video_url', 'prompt'],
  params: [
    { key: 'video_url', label: 'Video URL', type: 'text', required: true },
    { ...prompt },
    { key: 'strength', label: 'Strength', type: 'int', required: false, min: 0, max: 100, default: 70 },
  ],
});

const modeleExtend = model({
  id: 'modele-extend', name: 'Prolongement vidéo', category: 'Video to Video', categories: ['video-editing'],
  duration: { field: 'duration', kind: 'select', label: 'Extension duration', options: [4, 8, 60], default: 4, required: false, unit: 'secondes' },
  required: ['video_url'],
  params: [
    { key: 'video_url', label: 'Video URL', type: 'text', required: true },
    { key: 'duration', label: 'Duration', type: 'int', required: false, min: 4, max: 60 },
  ],
});

const modeleAudio = model({
  id: 'modele-voix', name: 'Voix off', category: 'Text to Audio', categories: ['audio'],
  outputs: ['audio'],
  duration: { field: 'duration', kind: 'select', label: 'Duration', options: [5, 10, 15], default: 10, required: false, unit: 'secondes' },
  required: ['prompt'],
  params: [prompt, { key: 'duration', label: 'Duration', type: 'int', required: false, min: 5, max: 15 }],
});

const modeleLong = model({
  id: 'modele-long', name: 'Plan long', category: 'Text to Video', categories: ['video-generation'],
  duration: { field: 'duration', kind: 'range', label: 'Duration', min: 2, max: 120, step: 1, default: 10, required: false, unit: 'secondes' },
  required: ['prompt'],
  params: [prompt, { key: 'duration', label: 'Duration', type: 'int', required: false, min: 2, max: 120 }],
});

const MODELES = [modeleImage, modeleT2V, modeleI2V, modeleV2V, modeleExtend, modeleAudio, modeleLong];

function selectionAvec(ids: Array<{ id: string; category: string; status?: ModelStatus; order?: number }>): SelectionFile {
  return {
    generated_at: '2026-12-23',
    source: {},
    categories: [],
    models: ids.map((item, index) => ({
      id: item.id, category: item.category, order: item.order ?? index + 1, status: item.status ?? 'verification',
    })),
  };
}

const SELECTION_TEST = selectionAvec([
  { id: 'modele-image', category: 'image-generation' },
  { id: 'modele-t2v', category: 'video-generation' },
  { id: 'modele-long', category: 'video-generation' },
  { id: 'modele-i2v', category: 'video-from-image' },
  { id: 'modele-v2v', category: 'video-editing' },
  { id: 'modele-extend', category: 'video-editing' },
  { id: 'modele-voix', category: 'audio' },
]);

function entree(categoryId: string, videoMode: StudioEntry['videoMode'] = null, models: CatalogueModel[] = []): StudioEntry {
  const meta = TAXONOMY.find((entry) => entry.id === categoryId)!;
  return {
    id: `cat:${categoryId}`, categoryId, videoMode,
    label: meta.label, description: meta.description, models,
    minimum: SELECTION_MIN, maximum: SELECTION_MAX, totalInventory: 0, preparing: models.length < SELECTION_MIN,
  };
}

describe('sélection commerciale réelle — 14 catégories, 10 à 20 modèles', () => {
  const library = buildLibrary(catalogue.models, selection, new Set());

  it('affiche les 14 catégories, dans l’ordre demandé, sans jamais en masquer une', () => {
    expect(library).toHaveLength(14);
    expect(library.map((entry) => entry.label)).toEqual(CATEGORIES_ATTENDUES);
    expect(library.map((entry) => entry.categoryId)).toEqual(TAXONOMY.map((entry) => entry.id));
    expect(allEntries(library)).toEqual(library);
  });

  it('expose la sélection réelle par catégorie, entre 10 et 20 quand l’inventaire le permet', () => {
    for (const entry of library) {
      expect(entry.models.length, entry.categoryId).toBe(EFFECTIFS_ATTENDUS[entry.categoryId]);
      expect(entry.totalInventory, `${entry.categoryId} : inventaire réel`).toBeGreaterThanOrEqual(entry.models.length);
      expect(entry.maximum).toBe(20);
      if (entry.models.length >= 10) {
        expect(entry.preparing, `${entry.categoryId} ne doit pas être en préparation`).toBe(false);
      } else {
        expect(entry.preparing, `${entry.categoryId} doit signaler le manque`).toBe(true);
        // Aucun modèle fictif n'est ajouté pour atteindre 10.
        expect(entry.models.length).toBeLessThan(10);
        if (entry.categoryId === 'other') expect(entry.totalInventory).toBe(17);
      }
    }
    // Les 9 modèles Extend restent dans la sélection technique, hors navigation.
    const extendTools = buildExtendTools(catalogue.models, selection, new Set());
    expect(extendTools).toHaveLength(9);
    expect(extendTools.every((item) => isExtendModel(item))).toBe(true);
    expect(library.reduce((total, entry) => total + entry.models.length, 0) + extendTools.length).toBe(selection.models.length);
    expect(selection.models).toHaveLength(211);
    expect(library.filter((entry) => entry.preparing).map((entry) => entry.categoryId)).toEqual([
      'video-editing', 'image-to-3d', 'text-to-3d', 'other',
    ]);
    // Extend n'est plus une catégorie de la navigation : aucun modèle Extend dans le rail.
    expect(library.find((entry) => entry.categoryId === 'video-editing')!.models.some((item) => /extend/i.test(item.id))).toBe(false);
  });

  it('n’invente aucun modèle : chaque identifiant existe dans le catalogue ou ses compléments réels', () => {
    const reels = new Set([...catalogue.models, ...(selection.catalogue_complements ?? [])].map((item) => item.id));
    for (const picked of selection.models) {
      expect(reels.has(picked.id), picked.id).toBe(true);
    }
    // Les modèles des compléments sont bien exposés (ex. Nano Banana 3).
    const image = library.find((entry) => entry.categoryId === 'image-generation')!;
    expect(image.models.map((item) => item.id)).toContain('nano-banana-3');
    // Aucun identifiant d'exemple de l'ancien aperçu.
    expect(library.some((entry) => entry.models.some((item) => item.id.startsWith('apercu-')))).toBe(false);
  });

  it('sépare présence et opérationnalité : aucun modèle vérifié n’est déclaré disponible', () => {
    expect(Object.values(MODEL_STATUS_LABELS)).toEqual(['Disponible', 'En vérification', 'Bientôt disponible', 'Indisponible']);
    expect(modelStatusLabel(undefined)).toBe('En vérification');
    const statuts = new Set(library.flatMap((entry) => entry.models.map((item) => item.commercialStatus)));
    expect(statuts).toEqual(new Set(['verification', 'soon']));
    expect(library.flatMap((entry) => entry.models).every((item) => isOperational(item) === false)).toBe(true);

    // Le serveur seul accorde « Disponible » via la liste opérationnelle.
    const avecServeur = buildLibrary(catalogue.models, selection, new Set(['nano-banana-3']));
    const nano = avecServeur.find((entry) => entry.categoryId === 'image-generation')!.models
      .find((item) => item.id === 'nano-banana-3')!;
    expect(nano.commercialStatus).toBe('available');
    expect(isOperational(nano)).toBe(true);
    expect(avecServeur.flatMap((entry) => entry.models).filter((item) => item.commercialStatus === 'available')).toHaveLength(1);
    // Le statut de la sélection est préservé pour les autres.
    expect(avecServeur.flatMap((entry) => entry.models).filter((item) => item.commercialStatus === 'verification')).toHaveLength(199);
    expect(avecServeur.flatMap((entry) => entry.models).filter((item) => item.commercialStatus === 'soon')).toHaveLength(2);
  });
});

describe('bibliothèque permanente — catégories, filtre et modèle associé', () => {
  const library = buildLibrary(MODELES, SELECTION_TEST, new Set());

  it('garde les 14 catégories même quand elles n’ont aucun modèle sélectionné', () => {
    expect(library).toHaveLength(14);
    const vide = library.find((entry) => entry.categoryId === 'lipsync-avatar')!;
    expect(vide.models).toEqual([]);
    expect(vide.preparing).toBe(true);
    expect(allEntries(library).map((entry) => entry.id)).toContain('cat:lipsync-avatar');
  });

  it('porte le mode vidéo des trois catégories vidéo et le statut de chaque modèle', () => {
    expect(library.find((entry) => entry.categoryId === 'video-generation')!.videoMode).toBe('text-to-video');
    expect(library.find((entry) => entry.categoryId === 'video-from-image')!.videoMode).toBe('image-to-video');
    expect(library.find((entry) => entry.categoryId === 'video-editing')!.videoMode).toBe('video-editing');
    expect(library.find((entry) => entry.categoryId === 'image-generation')!.videoMode).toBeNull();
    const video = library.find((entry) => entry.categoryId === 'video-generation')!;
    expect(video.models.map((item) => item.id)).toEqual(['modele-t2v', 'modele-long']);
    expect(video.models.every((item) => item.commercialStatus === 'verification')).toBe(true);
  });

  it('filtre les catégories et retrouve l’entrée d’un modèle', () => {
    expect(entryForModel(library, 'modele-i2v')?.id).toBe('cat:video-from-image');
    expect(entryForModel(library, 'inconnu')).toBeNull();

    const filtree = filterLibrary(library, 'portrait');
    expect(filtree.map((entry) => entry.categoryId).sort()).toEqual(['image-generation', 'video-from-image']);
    expect(filtree.every((entry) => entry.models.length > 0)).toBe(true);
    expect(filterLibrary(library, '   ')).toBe(library);
    // Une catégorie dont le libellé correspond garde ses modèles.
    const parCategorie = filterLibrary(library, 'Audio');
    expect(parCategorie.map((entry) => entry.categoryId)).toEqual(['audio']);
    expect(parCategorie[0].models.map((item) => item.id)).toEqual(['modele-voix']);
  });
});

describe('prompt adapté à la catégorie et au modèle', () => {
  it('adapte titre et aide à chaque type de création', () => {
    expect(promptCopy(entree('image-generation'), modeleImage).title).toBe('Décrivez votre image');
    expect(promptCopy(entree('image-editing'), modeleImage).title).toBe('Décrivez votre image');
    expect(promptCopy(entree('video-generation', 'text-to-video'), modeleT2V).title).toBe('Décrivez votre vidéo');
    expect(promptCopy(entree('video-from-image', 'image-to-video'), modeleI2V).title).toBe('Décrivez le mouvement');
    expect(promptCopy(entree('audio'), modeleAudio).title).toBe('Texte ou consigne audio');
    expect(promptCopy(entree('lipsync-avatar'), modeleAudio).title).toBe('Texte ou consigne audio');
    expect(promptCopy(entree('image-to-3d'), modeleImage).title).toBe('Décrivez l’objet 3D');
    expect(promptCopy(entree('text-to-3d'), modeleImage).title).toBe('Décrivez votre objet 3D');
    expect(promptCopy(entree('training'), modeleT2V).title).toBe('Décrivez le style ou le visage à entraîner');
    expect(promptCopy(entree('lora'), modeleT2V).title).toBe('Décrivez la création avec votre style');
    expect(promptCopy(entree('text-assistant'), modeleT2V).title).toBe('Rédigez votre demande');
    expect(promptCopy(entree('llm'), modeleT2V).title).toBe('Posez votre question ou donnez une consigne');
    expect(promptCopy(entree('other'), modeleAudio).title).toBe('Consigne de l’outil');
  });

  it('distingue prolongement et montage dans « Montage vidéo »', () => {
    const montage = entree('video-editing', 'video-editing');
    expect(isExtendModel(modeleExtend)).toBe(true);
    expect(promptCopy(montage, modeleExtend).title).toBe('Décrivez la suite');
    expect(promptCopy(montage, modeleExtend).help).toContain('suite du plan');
    expect(promptCopy(montage, modeleV2V).title).toBe('Décrivez la modification');
    expect(promptCopy(montage, undefined).title).toBe('Décrivez la modification');
  });
});

describe('fonctions vidéo — déduites de la fiche, jamais inventées', () => {
  it('attribue chaque modèle à la fonction que sa fiche déclare', () => {
    expect(videoModesOf(modeleT2V)).toEqual(['text-to-video']);
    expect(videoModesOf(modeleI2V)).toEqual(['image-to-video']);
    expect(videoModesOf(modeleV2V)).toEqual(['video-editing']);
    expect(videoModesOf(modeleExtend)).toEqual(['extend']);
    expect(videoModesOf(modeleImage)).toEqual([]);
  });

  it('reconnaît un modèle de prolongement par un champ explicite', () => {
    expect(isExtendModel(modeleExtend)).toBe(true);
    expect(isExtendModel(modeleT2V)).toBe(false);
    expect(isExtendModel(model({
      id: 'modele-suite', name: 'Suite', category: 'Video', categories: ['video-editing'],
      params: [{ key: 'extend_times', label: 'Extend times', type: 'int', required: false }],
    }))).toBe(true);
  });
});

describe('durées et options — toutes celles du modèle, sans plafond arbitraire', () => {
  it('ne propose aucune durée quand la fiche n’en déclare pas', () => {
    expect(durationControl(modeleImage)).toBeNull();
    expect(durationControl(modeleI2V)).toBeNull();
  });

  it('garde toutes les options réelles déclarées', () => {
    const extend = durationControl(modeleExtend)!;
    expect(extend.kind).toBe('select');
    expect(extend.options).toEqual([4, 8, 60]);
    expect(extend.defaultValue).toBe(4);
    expect(extend.capped).toBe(false);
    expect(durationControl(modeleAudio)!.options).toEqual([5, 10, 15]);
  });

  it('expose la plage réelle complète du modèle', () => {
    const long = durationControl(modeleLong)!;
    expect(long.kind).toBe('range');
    expect(long.min).toBe(2);
    expect(long.max).toBe(120);
    expect(long.capped).toBe(false);
    const cinema = durationControl(modeleT2V)!;
    expect(cinema).toMatchObject({ min: 4, max: 12, defaultValue: 6, capped: false });
  });
});

describe('formulaire adapté au modèle', () => {
  it('répartit les champs déclarés sans en inventer', () => {
    const plan = formPlan(modeleT2V);
    expect(plan.promptParam?.key).toBe('prompt');
    expect(plan.mediaParams).toEqual([]);
    expect(plan.ratioParam?.key).toBe('aspect_ratio');
    expect(plan.resolutionParam?.key).toBe('resolution');
    expect(plan.duration?.field).toBe('duration');
    expect(plan.extraParams).toEqual([]);

    const planV2V = formPlan(modeleV2V);
    expect(planV2V.mediaParams.map((entry) => ({ key: entry.param.key, kind: entry.kind }))).toEqual([{ key: 'video_url', kind: 'video' }]);
    expect(planV2V.extraParams.map((param) => param.key)).toEqual(['strength']);
  });

  it('résume les capacités réelles pour les cartes de modèles', () => {
    expect(modelSummary(modeleT2V)).toMatchObject({
      duration: '4–12 s', formats: ['16:9', '9:16'], resolutions: ['720p', '1080p'], inputs: ['prompt'], extendable: false,
    });
    expect(modelSummary(modeleI2V)).toMatchObject({ duration: 'Durée libre', inputs: ['prompt', 'image'] });
    expect(modelSummary(modeleExtend)).toMatchObject({ duration: '4 / 8 / 60 s', extendable: true, hasPrompt: false });
  });

  it('prépare les valeurs initiales depuis les défauts déclarés', () => {
    const draft = initialDraft(modeleT2V);
    expect(draft.duration).toBe(6);
    expect(draft.aspect_ratio).toBe('16:9');
    expect(draft.resolution).toBe('1080p');
    // Sans défaut déclaré pour le format, 9:16 est préféré s'il existe dans la fiche.
    expect(initialDraft(modeleI2V).aspect_ratio).toBe('9:16');
  });

  it('bloque tant qu’un champ obligatoire manque, puis convertit aux types réels', () => {
    const vide = buildModelParams(modeleT2V, initialDraft(modeleT2V));
    expect(vide.ok).toBe(false);
    expect(vide.missing).toEqual(['prompt']);

    const valeurs = { ...initialDraft(modeleT2V), prompt: 'Un plan produit' };
    const pret = buildModelParams(modeleT2V, valeurs);
    expect(pret.ok).toBe(true);
    expect(pret.params.prompt).toBe('Un plan produit');
    expect(typeof pret.params.duration).toBe('number');
    expect(pret.params.duration).toBe(6);
  });

  it('donne un coût d’exemple qui suit la durée réelle', () => {
    expect(exampleQuoteCredits(modeleT2V, initialDraft(modeleT2V))).toBe(10);
    expect(exampleQuoteCredits(modeleImage, initialDraft(modeleImage))).toBe(4);
    expect(exampleQuoteCredits(modeleAudio, initialDraft(modeleAudio))).toBe(3);
    expect(exampleQuoteCredits(modeleExtend, initialDraft(modeleExtend))).toBe(6);
  });
});

describe('aucune fuite technique dans la logique de l’espace', () => {
  it('les durées déclarées restent des nombres finis', () => {
    const duration: CatalogueDuration = { field: 'duration', kind: 'select', label: 'Durée', options: [5, 10], default: 5, required: true, unit: 'secondes' };
    const control = durationControl(model({
      id: 'modele-test', name: 'Test', category: 'Video', categories: ['video-generation'], duration,
      params: [{ key: 'duration', label: 'Durée', type: 'int', required: true, min: 5, max: 10 }],
    }))!;
    expect(control.options.every((option) => Number.isFinite(option))).toBe(true);
    expect(control.max).toBe(10);
  });
});
