import { useSyncExternalStore } from 'react';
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
  /** URL publique du logo téléversé (bucket `brand-assets`), null = monogramme intégré. */
  logoUrl?: string | null;
  /** URL publique du favicon téléversé, null = favicon du dépôt. */
  faviconUrl?: string | null;
}

export interface BrandHistoryEntry extends BrandIdentity {
  at: string;
}

/** Palette centrale par défaut (cyan Studio / turquoise) si rien n'est configuré. */
export const DEFAULT_BRAND: BrandIdentity = { primary: '#22d3ee', secondary: '#2dd4bf' };

const HEX6 = /^#[0-9a-fA-F]{6}$/;

function isSafeBrandUrl(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('https://') && value.length <= 500;
}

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
  return {
    primary: record.primary.toLowerCase(),
    secondary: record.secondary.toLowerCase(),
    logoUrl: isSafeBrandUrl(record.logo_url) ? record.logo_url : null,
    faviconUrl: isSafeBrandUrl(record.favicon_url) ? record.favicon_url : null,
  };
}

/** Historique des identités précédentes (pour restauration), plus récent d'abord. */
export function parseBrandHistory(value: unknown): BrandHistoryEntry[] {
  if (!value || typeof value !== 'object') return [];
  const raw = (value as Record<string, unknown>).history;
  if (!Array.isArray(raw)) return [];
  const out: BrandHistoryEntry[] = [];
  for (const entry of raw.slice(0, 5)) {
    const parsed = parseBrandIdentity(entry);
    if (!parsed) continue;
    const at = (entry as Record<string, unknown>).at;
    out.push({ ...parsed, at: typeof at === 'string' ? at : '' });
  }
  return out;
}

// --- Logo courant (store minimal pour React) --------------------------------
let currentLogoUrl: string | null = null;
const logoListeners = new Set<() => void>();

function subscribeLogo(listener: () => void): () => void {
  logoListeners.add(listener);
  return () => { logoListeners.delete(listener); };
}

function getLogoSnapshot(): string | null {
  return currentLogoUrl;
}

/** URL du logo de marque configuré, ou null (monogramme intégré par défaut). */
export function useBrandLogoUrl(): string | null {
  return useSyncExternalStore(subscribeLogo, getLogoSnapshot, () => null);
}

/** Applique l'identité aux variables CSS racine (toute l'application). */
export function applyBrandIdentity(brand: BrandIdentity): void {
  const root = document.documentElement;
  root.style.setProperty('--vy-accent', hexToRgbTriple(brand.primary));
  root.style.setProperty('--vy-accent-2', hexToRgbTriple(brand.secondary));
  if (brand.logoUrl !== undefined && brand.logoUrl !== currentLogoUrl) {
    currentLogoUrl = brand.logoUrl;
    logoListeners.forEach((listener) => listener());
  }
  if (brand.faviconUrl) {
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    if (link.getAttribute('href') !== brand.faviconUrl) link.href = brand.faviconUrl;
  }
}
