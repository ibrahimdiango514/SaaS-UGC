/**
 * Vitrine publique — page partageable sans backend dédié.
 *
 * ## Ce que fait ce module
 *  - il encode la vitrine PUBLIÉE (titre, description, coordonnées publiques,
 *    produits visibles) dans le fragment d'URL (`#…`), qui n'est jamais envoyé
 *    à un serveur : le lien ne peut exposer ni les données d'un autre espace
 *    ni les produits décochés ni le brouillon ;
 *  - il produit le lien public `/boutique/<slug>#<charge>` et le relit de
 *    manière stricte (taille bornée, version vérifiée, champs bornés).
 *
 * ## Ce que ce module ne prétend pas faire
 * Un lien partagé n'est pas révocable ni traçable : une fois copié, il reste
 * affichable par qui le reçoit. La vitrine peut être dépubliée dans le
 * workspace (l'état persisté change, le badge passe à « Brouillon »), mais un
 * lien déjà transmis garde sa charge. C'est la même limite honnête que les
 * documents partagés.
 */

export const VITRINE_PAGE_VERSION = 1;

/**
 * Seuil au-delà duquel un lien devient peu fiable pour la transmission.
 *
 * Les applications de messagerie et de partage mobile tronquent ou refusent
 * les URL très longues (WhatsApp ~ 1 600, mailto ~ 2 000 caractères) ; le
 * Navigateur accepte beaucoup plus, mais un lien tronqué ne montre rien.
 * Au-delà de ce seuil, l'interface le dit et recommande le catalogue HTML.
 */
export const LIMITE_LIEN_CARACTERES = 2_000;

/** Limites de la charge publique — même esprit que les documents partagés. */
export const PAGE_LIMITS = {
  headline: 160,
  description: 1000,
  workspaceName: 160,
  contactEmail: 200,
  contactPhone: 60,
  productName: 200,
  productDescription: 400,
  productKind: 40,
  products: 60,
} as const;

/** Charge utile compacte : aucune donnée d'un autre espace, aucun secret. */
export interface VitrineCharge {
  v: number;
  w: string;
  h: string;
  d: string;
  e: string;
  p: string;
  pa: string;
  pr: Array<[string, string, number | null, string]>;
}

export interface VitrinePageProduct {
  name: string;
  description: string;
  price: number | null;
  kind: string;
}

export interface VitrinePagePayload {
  v: number;
  workspaceName: string;
  headline: string;
  description: string;
  contactEmail: string;
  contactPhone: string;
  publishedAt: string;
  products: VitrinePageProduct[];
}

/** Encodage URL sûr de l'UTF-8 (pas de `btoa` sur des accents). */
function encoderUtf8(texte: string): string {
  const octets = new TextEncoder().encode(texte);
  let binaire = '';
  for (const octet of octets) binaire += String.fromCharCode(octet);
  return btoa(binaire).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decoderUtf8(base64url: string): string {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const binaire = atob(base64 + '==='.slice((base64.length + 3) % 4));
  const octets = Uint8Array.from(binaire, (caractere) => caractere.charCodeAt(0));
  return new TextDecoder().decode(octets);
}

function str(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/**
 * Charge publique, construite uniquement à partir de ce qui est publié.
 * Les produits masqués et les produits inactifs n'y figurent jamais ;
 * l'état « published » est vérifié en amont par l'appelant.
 */
export function chargeDeVitrine(input: {
  workspaceName: string;
  headline: string;
  description: string;
  contactEmail: string;
  contactPhone: string;
  /** Date de publication réelle (celle du dernier enregistrement), jamais l'heure du jour. */
  publishedAt?: string;
  products: ReadonlyArray<{ name: string; description: string; price: number | null; kind: string }>;
}): VitrinePagePayload {
  return {
    v: VITRINE_PAGE_VERSION,
    workspaceName: str(input.workspaceName, PAGE_LIMITS.workspaceName) || 'Votre entreprise',
    headline: str(input.headline, PAGE_LIMITS.headline) || 'Notre catalogue',
    description: str(input.description, PAGE_LIMITS.description),
    contactEmail: str(input.contactEmail, PAGE_LIMITS.contactEmail).toLowerCase(),
    contactPhone: str(input.contactPhone, PAGE_LIMITS.contactPhone),
    publishedAt: (() => {
      const date = input.publishedAt ? new Date(input.publishedAt) : null;
      return date && !Number.isNaN(date.getTime()) ? date.toISOString() : new Date().toISOString();
    })(),
    products: input.products.slice(0, PAGE_LIMITS.products).map((product) => ({
      name: str(product.name, PAGE_LIMITS.productName) || 'Produit',
      description: str(product.description, PAGE_LIMITS.productDescription),
      price: typeof product.price === 'number' && Number.isFinite(product.price) ? product.price : null,
      kind: str(product.kind, PAGE_LIMITS.productKind),
    })),
  };
}

function chargePublique(payload: VitrinePagePayload): VitrineCharge {
  return {
    v: VITRINE_PAGE_VERSION,
    w: payload.workspaceName,
    h: payload.headline,
    d: payload.description,
    e: payload.contactEmail,
    p: payload.contactPhone,
    pa: payload.publishedAt,
    // On borne : un lien trop long devient illisible dans un message.
    pr: payload.products.slice(0, PAGE_LIMITS.products).map((product) => [
      product.name.slice(0, PAGE_LIMITS.productName),
      product.description.slice(0, PAGE_LIMITS.productDescription),
      product.price,
      product.kind.slice(0, PAGE_LIMITS.productKind),
    ]),
  };
}

/** Lien de la page publique. La charge est dans le FRAGMENT : jamais transmise au serveur. */
export function lienPublique(payload: VitrinePagePayload, slug: string, base = ''): string {
  const charge = encoderUtf8(JSON.stringify(chargePublique(payload)));
  const racine = base || (typeof window !== 'undefined' ? window.location.origin : '');
  const adresse = slug ? `/boutique/${encodeURIComponent(slug)}` : '/boutique';
  return `${racine}${adresse}#${charge}`;
}

/**
 * Relit un lien partagé ; `null` si la charge est absente, malformée ou hors limites.
 * Aucun identifiant de session ni secret n'est recherché ici.
 */
export function vitrineDepuisPartage(fragment: string): VitrinePagePayload | null {
  const brut = (fragment ?? '').trim().replace(/^#/, '');
  if (!brut) return null;
  try {
    const charge = JSON.parse(decoderUtf8(brut)) as Record<string, unknown>;
    if (!charge || typeof charge !== 'object') return null;
    if (charge.v !== VITRINE_PAGE_VERSION) return null;
    const rawProducts = Array.isArray(charge.pr) ? charge.pr : [];
    const products: VitrinePageProduct[] = rawProducts.slice(0, PAGE_LIMITS.products).map((raw) => {
      const tuple = Array.isArray(raw) ? raw : [];
      return {
        name: str(tuple[0], PAGE_LIMITS.productName) || 'Produit',
        description: str(tuple[1], PAGE_LIMITS.productDescription),
        price: typeof tuple[2] === 'number' && Number.isFinite(tuple[2]) ? tuple[2] : null,
        kind: str(tuple[3], PAGE_LIMITS.productKind),
      };
    });
    return {
      v: VITRINE_PAGE_VERSION,
      workspaceName: str(charge.w, PAGE_LIMITS.workspaceName) || 'Votre entreprise',
      headline: str(charge.h, PAGE_LIMITS.headline) || 'Notre catalogue',
      description: str(charge.d, PAGE_LIMITS.description),
      contactEmail: str(charge.e, PAGE_LIMITS.contactEmail).toLowerCase(),
      contactPhone: str(charge.p, PAGE_LIMITS.contactPhone),
      publishedAt: typeof charge.pa === 'string' ? charge.pa.slice(0, 40) : '',
      products,
    };
  } catch {
    return null;
  }
}
