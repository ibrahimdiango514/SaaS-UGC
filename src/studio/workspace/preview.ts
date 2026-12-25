/**
 * Aperçu visuel du Studio — repères d'EXEMPLE uniquement.
 *
 * Le catalogue affiché en aperçu est le catalogue réel (`sorahnex-studio.json`)
 * et la sélection commerciale réelle (`sorahnex-studio-selection.json`), jamais
 * des fiches inventées. Ce module ne fournit que des repères de mise en page :
 * un solde d'exemple, un historique étiqueté « Exemple » et des idées de
 * prompts. Aucune génération réelle, aucun débit.
 */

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
    id: 'apercu-job-1', title: 'Sérum Éclat — plan produit', modelId: 'pixverse-v6-max-text-to-video',
    status: 'succeeded', credits: 10, createdAt: hoursAgo(2), poster: '/studio-examples/cosmetique.jpg', kind: 'video',
  },
  {
    id: 'apercu-job-2', title: 'Portrait studio — collection hiver', modelId: 'gpt-image-2.6-flare-text-to-image',
    status: 'succeeded', credits: 4, createdAt: hoursAgo(5), poster: '/studio-examples/mode.jpg', kind: 'image',
  },
  {
    id: 'apercu-job-3', title: 'Café artisanal — animation', modelId: 'seedance-2-omni-reference',
    status: 'succeeded', credits: 8, createdAt: hoursAgo(26), poster: '/studio-examples/food.jpg', kind: 'video',
  },
  {
    id: 'apercu-job-4', title: 'Sneaker — restyle', modelId: 'flux-3-video-extend',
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
