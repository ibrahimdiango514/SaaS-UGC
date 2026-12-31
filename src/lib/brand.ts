/**
 * Identité de marque dynamique — couleurs principales/secondaires.
 *
 * La configuration est stockée côté serveur (paramètre `brand_identity`,
 * écrit uniquement via la RPC admin auditée) et lue publiquement via
 * `sorahnex_public_brand_identity()` qui ne expose que cette clé.
 * L'application se fait par les variables CSS `--vy-accent` /
 * `--vy-accent-2` déjà utilisées par tout le design system : un seul
 * endroit à changer, aucun composant ne code sa propre couleur de marque.
 */

export interface BrandIdentity {
  primary: string;
  secondary: string;
}

/** Palette centrale par défaut (cyan Studio / turquoise) si rien n'est configuré. */
export const DEFAULT_BRAND: BrandIdentity = { primary: '#22d3ee', secondary: '#2dd4bf' };

const HEX6 = /^#[0-9a-fA-F]{6}$/;

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX6.test(value.trim());
}

/** `#22d3ee` -> `34 211 238` (format attendu par rgb(var(--vy-accent) / a)). */
export function hexToRgbTriple(hex: string): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `${r} ${g} ${b}`;
}

/** Valide une valeur brute (JSONB serveur) en identité de marque ou null. */
export function parseBrandIdentity(value: unknown): BrandIdentity | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  if (!isHexColor(record.primary) || !isHexColor(record.secondary)) return null;
  return { primary: record.primary.toLowerCase(), secondary: record.secondary.toLowerCase() };
}

/** Applique l'identité aux variables CSS racine (toute l'application). */
export function applyBrandIdentity(brand: BrandIdentity): void {
  const root = document.documentElement;
  root.style.setProperty('--vy-accent', hexToRgbTriple(brand.primary));
  root.style.setProperty('--vy-accent-2', hexToRgbTriple(brand.secondary));
}
