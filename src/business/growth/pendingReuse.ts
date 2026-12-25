/**
 * Réutilisation d'une création Studio depuis Grow vers une campagne marketing.
 *
 * Quand le panneau de récupération affiche une création terminée, le bouton
 * « Réutiliser » navigue vers le Marketing avec cet objet. Ce module détient
 * le passage en singleton consommé **une seule fois** : la fiche de création
 * marketing s'ouvre avec les métadonnées et le message suggéré, puis l'état
 * est effacé. Aucune donnée ne persiste au-delà du montage de la fiche.
 *
 * Seules des métadonnées (sans clé de stockage ni contenu) traversent ce
 * passage ; la signature du lien reste faite à la demande, dans l'espace qui
 * le consulte.
 */
import type { StudioMediaItem } from './studioMedia';

const MAX_AGE_MS = 5 * 60 * 1000;

let pending: { item: StudioMediaItem; at: number } | null = null;

export function stashReuseStudioMedia(item: StudioMediaItem): void {
  pending = { item, at: Date.now() };
}

export function consumeReuseStudioMedia(): StudioMediaItem | null {
  const value = pending;
  pending = null;
  if (!value) return null;
  if (Date.now() - value.at > MAX_AGE_MS) return null;
  return value.item;
}
