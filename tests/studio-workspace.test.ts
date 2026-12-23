import { describe, expect, it } from 'vitest';
import type { CatalogueDuration, CatalogueModel, CatalogueParam } from '../src/studio/catalogue/types';
import {
  allEntries, buildLibrary, buildModelParams, durationControl, entryForModel, exampleQuoteCredits,
  filterLibrary, formPlan, initialDraft, isExtendModel, modelSummary, videoModesOf,
} from '../src/studio/workspace/library';

/**
 * Logique pure de l'espace de création (sans React, sans réseau).
 *
 * - la bibliothèque masque les catégories vides et découpe l'espace vidéo en
 *   quatre fonctions réelles ;
 * - les durées et options proposées viennent de la fiche du modèle, plafonnées
 *   à 30 s pour le Studio ;
 * - le devis d'aperçu suit la durée réelle ; aucune valeur n'est inventée.
 */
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
const TOUS_PUBLIES = new Set(MODELES.map((entry) => entry.id));

describe('bibliothèque verticale — catégories réelles, jamais vides', () => {
  it('groupe l’espace vidéo en quatre fonctions réelles', () => {
    const library = buildLibrary(MODELES, TOUS_PUBLIES);
    const video = library.find((group) => group.id === 'video')!;
    expect(video.label).toBe('Vidéo');
    expect(video.entries.map((entry) => entry.id)).toEqual([
      'video:text-to-video', 'video:image-to-video', 'video:video-editing', 'video:extend',
    ]);
    expect(video.entries.map((entry) => entry.label)).toEqual(['Texte → Vidéo', 'Image → Vidéo', 'Montage vidéo', 'Prolonger']);
    expect(video.entries.find((entry) => entry.videoMode === 'text-to-video')!.models.map((m) => m.id)).toEqual(['modele-t2v', 'modele-long']);
    expect(video.entries.find((entry) => entry.videoMode === 'extend')!.models.map((m) => m.id)).toEqual(['modele-extend']);
  });

  it('affiche des libellés français et masque les catégories sans modèle publié', () => {
    const library = buildLibrary(MODELES, TOUS_PUBLIES);
    expect(library.map((group) => group.id)).toEqual(['video', 'image', 'audio']);
    const image = library.find((group) => group.id === 'image')!;
    expect(image.entries[0].label).toBe('Texte → Image');
    const audio = library.find((group) => group.id === 'audio')!;
    expect(audio.entries[0].label).toBe('Audio & Voix');

    // Seul le modèle image est publié : aucun groupe vidéo ou audio vide.
    const partielle = buildLibrary(MODELES, new Set(['modele-image']));
    expect(partielle.map((group) => group.id)).toEqual(['image']);
    expect(allEntries(partielle).map((entry) => entry.id)).toEqual(['cat:image-generation']);

    // Rien de publié : bibliothèque vide, aucun repli sur le catalogue complet.
    expect(buildLibrary(MODELES, new Set())).toEqual([]);
  });

  it('filtre le rail et retrouve l’entrée d’un modèle', () => {
    const library = buildLibrary(MODELES, TOUS_PUBLIES);
    expect(entryForModel(library, 'modele-i2v')?.id).toBe('video:image-to-video');
    expect(entryForModel(library, 'inconnu')).toBeNull();

    const filtree = filterLibrary(library, 'portrait');
    expect(filtree.map((group) => group.id)).toEqual(['video', 'image']);
    expect(filtree.flatMap((group) => group.entries).map((entry) => entry.id)).toEqual(['video:image-to-video', 'cat:image-generation']);
    expect(filterLibrary(library, '   ')).toBe(library);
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

describe('durées et options — uniquement celles du modèle, plafonnées à 30 s', () => {
  it('ne propose aucune durée quand la fiche n’en déclare pas', () => {
    expect(durationControl(modeleImage)).toBeNull();
    expect(durationControl(modeleI2V)).toBeNull();
  });

  it('garde les options réelles et retire celles au-delà de 30 s', () => {
    const extend = durationControl(modeleExtend)!;
    expect(extend.kind).toBe('select');
    expect(extend.options).toEqual([4, 8]);
    expect(extend.defaultValue).toBe(4);
    expect(extend.capped).toBe(true);
    expect(durationControl(modeleAudio)!.options).toEqual([5, 10, 15]);
  });

  it('borne une plage réelle à 30 s pour le Studio', () => {
    const long = durationControl(modeleLong)!;
    expect(long.kind).toBe('range');
    expect(long.min).toBe(2);
    expect(long.max).toBe(30);
    expect(long.capped).toBe(true);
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
    expect(modelSummary(modeleExtend)).toMatchObject({ duration: '4 / 8 s', extendable: true, hasPrompt: false });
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
