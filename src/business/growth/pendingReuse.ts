/**
 * Réutilisation d'une création Studio depuis Grow vers un workflow de
 * communication (Marketing, Messages).
 *
 * Quand le panneau de récupération / la bibliothèque choisit une création,
 * l'objet et sa cible sont stockés dans ce singleton consommé **une seule
 * fois** : l'écran de destination ouvre sa fiche présélectionnée, puis
 * l'état est effacé. Aucune donnée ne persiste au-delà du montage de la
 * fiche.
 *
 * Seules des métadonnées (jamais la clé Storage ni le contenu) traversent ce
 * passage ; la signature du lien reste faite à la demande, dans l'espace qui
 * le consulte.
 */
import type { StudioMediaItem } from './studioMedia';

export type ReuseTarget = 'marketing' | 'messages';

const MAX_AGE_MS = 5 * 60 * 1000;

let pending: { item: StudioMediaItem; target: ReuseTarget; at: number } | null = null;

export function stashReuseStudioMedia(item: StudioMediaItem, target: ReuseTarget = 'marketing'): void {
  pending = { item, target, at: Date.now() };
}

export function consumeReuseStudioMedia(target?: ReuseTarget): { item: StudioMediaItem; target: ReuseTarget } | null {
  const value = pending;
  if (!value) return null;
  if (target && value.target !== target) return null;
  pending = null;
  if (Date.now() - value.at > MAX_AGE_MS) return null;
  return { item: value.item, target: value.target };
}
