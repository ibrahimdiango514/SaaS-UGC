/**
 * Bibliothèque unique de catégories du Studio SORAHNEX.
 *
 * Les 14 catégories viennent de `taxonomy.json` : c'est la seule source de
 * vérité pour l'affichage. Chaque modèle est classé par sa catégorie réelle
 * déclarée par la fiche (`category` du catalogue), jamais par une liste codée
 * en dur dans un écran.
 *
 * Les clés sont identiques aux `category_key` commerciales de la base
 * (`studio_commercial_categories`) : la bibliothèque du monteur et celle de la
 * boutique lisent donc exactement les mêmes familles.
 */
import taxonomyData from './taxonomy.json';
import type { CatalogueModel, TaxonomyEntry } from './types';

export const CATEGORIES = taxonomyData as TaxonomyEntry[];

const CATEGORY_IDS = new Set(CATEGORIES.map((entry) => entry.id));

const BY_PROVIDER_CATEGORY: Record<string, string> = {
  'Text to Image': 'image-generation',
  'Image to Image': 'image-editing',
  'Text to Video': 'video-generation',
  'Image to Video': 'video-from-image',
  'Video to Video': 'video-editing',
  'Text to Audio': 'audio',
  'Audio to Audio': 'audio',
  'Video to Audio': 'audio',
  'Audio to Video': 'lipsync-avatar',
  'Image to 3D': 'image-to-3d',
  'Text to 3D': 'text-to-3d',
  Training: 'training',
  'Lora Support': 'lora',
};

/** Catégorie unique d'un modèle, dérivée de champs réellement présents. */
export function canonicalCategoryOf(
  model: Pick<CatalogueModel, 'category' | 'group' | 'family' | 'id'> & { categories?: string[] },
): string {
  // Une fiche déjà classée avec une clé canonique la conserve.
  const direct = (model.categories ?? []).find((entry) => CATEGORY_IDS.has(entry));
  if (direct) return direct;

  const provider = String(model.category ?? '').trim();
  if (BY_PROVIDER_CATEGORY[provider]) return BY_PROVIDER_CATEGORY[provider];

  if (provider === 'Text to Text') {
    const group = String(model.group ?? '').toLowerCase();
    const identity = `${model.id} ${model.family ?? ''}`.toLowerCase();
    if (group === 'text') return 'llm';
    if (/assistant|chat|agent/.test(identity)) return 'llm';
    if (group === 'seo' || group === 'ai-tools' || group === 'video') return 'text-assistant';
    return 'other';
  }
  return 'other';
}

/** Normalise une clé reçue du serveur (clé commerciale ou catégorie fournisseur). */
export function normalizeCategoryKey(key: string | null | undefined): string {
  const raw = String(key ?? '').trim();
  if (!raw) return '';
  if (CATEGORY_IDS.has(raw)) return raw;
  return BY_PROVIDER_CATEGORY[raw] ?? '';
}

export function categoryLabel(id: string | null | undefined): string {
  const key = normalizeCategoryKey(id);
  return CATEGORIES.find((entry) => entry.id === key)?.label ?? '';
}
