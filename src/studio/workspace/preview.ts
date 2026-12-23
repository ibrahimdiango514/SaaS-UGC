/**
 * Aperçu visuel du Studio — données d'EXEMPLE, jamais utilisées par le moteur.
 *
 * Ce module n'est lu que par la route publique `/apercu-studio` (et par
 * `?apercu=1`) : il fournit des fiches de démonstration, un solde d'exemple et
 * un historique fictif pour examiner l'interface sans backend, sans débit et
 * sans aucune génération réelle. Les noms, durées et options servent
 * uniquement à montrer la mise en page : aucun modèle n'est déclaré
 * opérationnel en production par ce fichier.
 */
import type { CatalogueModel } from '../catalogue/types';

function model(partial: Partial<CatalogueModel> & Pick<CatalogueModel, 'id' | 'name' | 'category' | 'categories'>): CatalogueModel {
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
    ...partial,
  };
}

export const PREVIEW_MODELS: CatalogueModel[] = [
  model({
    id: 'apercu-cinema', name: 'Cinéma 1080p', category: 'Text to Video', categories: ['video-generation'],
    description: 'Plans cinématographiques avec contrôle du mouvement, du format et du son.',
    outputs: ['video'],
    duration: { field: 'duration', kind: 'range', label: 'Duration', min: 4, max: 12, step: 1, default: 6, required: false, unit: 'secondes' },
    required: ['prompt'],
    params: [
      { key: 'prompt', label: 'Prompt', type: 'text', required: true },
      { key: 'aspect_ratio', label: 'Aspect Ratio', type: 'enum', required: false, options: ['16:9', '9:16', '1:1'], default: '9:16' },
      { key: 'resolution', label: 'Resolution', type: 'enum', required: false, options: ['720p', '1080p'], default: '1080p' },
      { key: 'generate_audio', label: 'Generate Audio', type: 'boolean', required: false },
      { key: 'duration', label: 'Duration', type: 'int', required: false, min: 4, max: 12 },
    ],
  }),
  model({
    id: 'apercu-mouvement', name: 'Mouvement fluide', category: 'Text to Video', categories: ['video-generation'],
    description: 'Mouvements de caméra souples et transitions nettes pour les formats sociaux.',
    outputs: ['video'],
    duration: { field: 'duration', kind: 'select', label: 'Duration', options: [5, 10, 15], default: 5, required: false, unit: 'secondes' },
    required: ['prompt'],
    params: [
      { key: 'prompt', label: 'Prompt', type: 'text', required: true },
      { key: 'aspect_ratio', label: 'Aspect Ratio', type: 'enum', required: false, options: ['9:16', '16:9', '1:1'], default: '9:16' },
      { key: 'resolution', label: 'Resolution', type: 'enum', required: false, options: ['480p', '720p', '1080p'], default: '720p' },
      { key: 'duration', label: 'Duration', type: 'int', required: false, min: 5, max: 15 },
    ],
  }),
  model({
    id: 'apercu-portrait-anime', name: 'Portrait animé', category: 'Image to Video', categories: ['video-from-image'],
    description: 'Donnez vie à un portrait avec un mouvement naturel du visage et du regard.',
    outputs: ['video'],
    duration: { field: 'duration', kind: 'select', label: 'Duration', options: [5, 10], default: 5, required: false, unit: 'secondes' },
    required: ['image_url'],
    params: [
      { key: 'prompt', label: 'Prompt', type: 'text', required: false },
      { key: 'image_url', label: 'Image URL', type: 'text', required: true },
      { key: 'last_image', label: 'Last Image', type: 'text', required: false },
      { key: 'aspect_ratio', label: 'Aspect Ratio', type: 'enum', required: false, options: ['9:16', '16:9', '1:1'], default: '9:16' },
      { key: 'resolution', label: 'Resolution', type: 'enum', required: false, options: ['720p', '1080p'], default: '720p' },
      { key: 'duration', label: 'Duration', type: 'int', required: false, min: 5, max: 10 },
    ],
  }),
  model({
    id: 'apercu-debut-fin', name: 'Début et fin', category: 'Image to Video', categories: ['video-from-image'],
    description: 'Créez une transition fluide entre une image de départ et une image d’arrivée.',
    outputs: ['video'],
    duration: { field: 'duration', kind: 'select', label: 'Duration', options: [5, 8], default: 5, required: false, unit: 'secondes' },
    required: ['image_url', 'end_image_url'],
    params: [
      { key: 'prompt', label: 'Prompt', type: 'text', required: false },
      { key: 'image_url', label: 'Image URL', type: 'text', required: true },
      { key: 'end_image_url', label: 'End Image URL', type: 'text', required: true },
      { key: 'aspect_ratio', label: 'Aspect Ratio', type: 'enum', required: false, options: ['9:16', '16:9'], default: '9:16' },
      { key: 'resolution', label: 'Resolution', type: 'enum', required: false, options: ['720p', '1080p'], default: '720p' },
      { key: 'duration', label: 'Duration', type: 'int', required: false, min: 5, max: 8 },
    ],
  }),
  model({
    id: 'apercu-nettoyage', name: 'Nettoyage vidéo', category: 'Video to Video', categories: ['video-editing'],
    description: 'Retirez les éléments gênants et stabilisez une vidéo existante.',
    outputs: ['video'],
    required: ['video_url', 'prompt'],
    params: [
      { key: 'video_url', label: 'Video URL', type: 'text', required: true },
      { key: 'prompt', label: 'Prompt', type: 'text', required: true },
      { key: 'aspect_ratio', label: 'Aspect Ratio', type: 'enum', required: false, options: ['9:16', '16:9', '1:1'], default: '9:16' },
      { key: 'resolution', label: 'Resolution', type: 'enum', required: false, options: ['720p', '1080p'], default: '720p' },
      { key: 'generate_audio', label: 'Generate Audio', type: 'boolean', required: false },
    ],
  }),
  model({
    id: 'apercu-restyle', name: 'Restyle vidéo', category: 'Video to Video', categories: ['video-editing'],
    description: 'Appliquez un nouveau style à chaque plan sans perdre le mouvement.',
    outputs: ['video'],
    required: ['video_url', 'prompt'],
    params: [
      { key: 'video_url', label: 'Video URL', type: 'text', required: true },
      { key: 'prompt', label: 'Prompt', type: 'text', required: true },
      { key: 'strength', label: 'Strength', type: 'int', required: false, min: 0, max: 100, default: 70, description: 'Intensité du nouveau style.' },
      { key: 'aspect_ratio', label: 'Aspect Ratio', type: 'enum', required: false, options: ['16:9', '9:16'], default: '16:9' },
    ],
  }),
  model({
    id: 'apercu-extend', name: 'Prolongement vidéo', category: 'Video to Video', categories: ['video-editing'],
    description: 'Prolongez un plan de quelques secondes en conservant son mouvement.',
    outputs: ['video'],
    duration: { field: 'duration', kind: 'select', label: 'Extension duration', options: [4, 8], default: 4, required: false, unit: 'secondes' },
    required: ['video_url'],
    params: [
      { key: 'prompt', label: 'Prompt', type: 'text', required: false },
      { key: 'video_url', label: 'Video URL', type: 'text', required: true },
      { key: 'aspect_ratio', label: 'Aspect Ratio', type: 'enum', required: false, options: ['16:9', '9:16'], default: '16:9' },
      { key: 'resolution', label: 'Resolution', type: 'enum', required: false, options: ['720p', '1080p'], default: '1080p' },
      { key: 'duration', label: 'Duration', type: 'int', required: false, min: 4, max: 8 },
    ],
  }),
  model({
    id: 'apercu-portrait', name: 'Portrait studio', category: 'Text to Image', categories: ['image-generation'],
    description: 'Portraits nets et lumineux, prêts pour vos campagnes et vos fiches produit.',
    outputs: ['image'],
    required: ['prompt'],
    params: [
      { key: 'prompt', label: 'Prompt', type: 'text', required: true },
      { key: 'aspect_ratio', label: 'Aspect Ratio', type: 'enum', required: false, options: ['1:1', '4:5', '9:16', '16:9'], default: '4:5' },
      { key: 'resolution', label: 'Resolution', type: 'enum', required: false, options: ['1024×1024', '1536×1536'], default: '1024×1024' },
      { key: 'num_images', label: 'Number of images', type: 'int', required: false, min: 1, max: 4, default: 1 },
    ],
  }),
  model({
    id: 'apercu-voix', name: 'Voix off', category: 'Text to Audio', categories: ['audio'],
    description: 'Voix off naturelle pour vos vidéos, publicités et messages de marque.',
    outputs: ['audio'],
    duration: { field: 'duration', kind: 'select', label: 'Duration', options: [5, 10, 15], default: 10, required: false, unit: 'secondes' },
    required: ['prompt'],
    params: [
      { key: 'prompt', label: 'Prompt', type: 'text', required: true },
      { key: 'voice', label: 'Voice', type: 'enum', required: false, options: ['Douce', 'Énergique', 'Grave', 'Claire'], default: 'Douce' },
      { key: 'duration', label: 'Duration', type: 'int', required: false, min: 5, max: 15 },
    ],
  }),
  model({
    id: 'apercu-avatar', name: 'Avatar parlant', category: 'Audio to Video', categories: ['lipsync-avatar'],
    description: 'Synchronisez une photo de personnage avec votre voix off.',
    outputs: ['video'],
    required: ['image_url', 'audio_url'],
    params: [
      { key: 'image_url', label: 'Image URL', type: 'text', required: true },
      { key: 'audio_url', label: 'Audio URL', type: 'text', required: true },
      { key: 'prompt', label: 'Prompt', type: 'text', required: false },
      { key: 'aspect_ratio', label: 'Aspect Ratio', type: 'enum', required: false, options: ['9:16', '16:9'], default: '9:16' },
      { key: 'resolution', label: 'Resolution', type: 'enum', required: false, options: ['720p', '1080p'], default: '720p' },
    ],
  }),
];

export const PREVIEW_IDS = new Set(PREVIEW_MODELS.map((entry) => entry.id));
export const PREVIEW_BALANCE = 350;

export interface DemoJob {
  id: string;
  title: string;
  modelId: string;
  status: 'succeeded' | 'failed' | 'processing';
  credits: number;
  createdAt: string;
  poster: string;
  kind: 'video' | 'image' | 'audio';
}

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3600_000).toISOString();

export const PREVIEW_HISTORY: DemoJob[] = [
  {
    id: 'apercu-job-1', title: 'Sérum Éclat — plan produit', modelId: 'apercu-cinema',
    status: 'succeeded', credits: 10, createdAt: hoursAgo(2), poster: '/studio-examples/cosmetique.jpg', kind: 'video',
  },
  {
    id: 'apercu-job-2', title: 'Portrait studio — collection hiver', modelId: 'apercu-portrait',
    status: 'succeeded', credits: 4, createdAt: hoursAgo(5), poster: '/studio-examples/mode.jpg', kind: 'image',
  },
  {
    id: 'apercu-job-3', title: 'Café artisanal — animation', modelId: 'apercu-portrait-anime',
    status: 'succeeded', credits: 8, createdAt: hoursAgo(26), poster: '/studio-examples/food.jpg', kind: 'video',
  },
  {
    id: 'apercu-job-4', title: 'Sneaker — restyle', modelId: 'apercu-restyle',
    status: 'failed', credits: 6, createdAt: hoursAgo(30), poster: '/studio-examples/ecommerce.jpg', kind: 'video',
  },
];

export interface Inspiration {
  src: string;
  label: string;
  prompt: string;
}

export const INSPIRATIONS: Inspiration[] = [
  { src: '/studio-examples/cosmetique.jpg', label: 'Beauté', prompt: 'Un sérum cosmétique posé sur un socle clair, lumière naturelle douce, caméra qui avance lentement.' },
  { src: '/studio-examples/food.jpg', label: 'Food', prompt: 'Un burger gourmand filmé de près, la vapeur s’élève, la caméra tourne autour du plat.' },
  { src: '/studio-examples/ecommerce.jpg', label: 'E-commerce', prompt: 'Un accessoire tech en gros plan sur fond sombre, reflets métalliques, mouvement de caméra fluide.' },
  { src: '/studio-examples/mode.jpg', label: 'Mode', prompt: 'Un mannequin marche dans une rue éclairée, manteau fluide, caméra qui recule doucement.' },
];
