/**
 * Empreinte des paramètres d'un devis.
 *
 * Le cache fournisseur doit reconnaître une configuration identique. Or les
 * références privées deviennent des URLs signées à chaque appel : la partie
 * `?token=…` change sans que la génération change. On normalise donc les URLs
 * (schéma, hôte, chemin conservés ; requête et fragment retirés) et on trie les
 * clés avant de calculer l'empreinte.
 *
 * Aucune décision de prix n'est prise ici : cette empreinte sert uniquement de
 * clé de cache. Le coût relu reste revalidé contre le plafond du modèle.
 */

type Json = Record<string, unknown>;

function isRecord(value: unknown): value is Json {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normaliseString(value: string): string {
  if (!/^https:\/\//i.test(value)) return value;
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`;
  } catch {
    return value;
  }
}

/** Copie normalisée et triée : deux configurations égales ont la même forme. */
export function normaliseQuoteParams(value: unknown): unknown {
  if (typeof value === 'string') return normaliseString(value);
  if (Array.isArray(value)) return value.map(normaliseQuoteParams);
  if (!isRecord(value)) return value;
  const out: Json = {};
  for (const key of Object.keys(value).sort()) {
    out[key] = normaliseQuoteParams(value[key]);
  }
  return out;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Empreinte SHA-256 stable des paramètres d'une configuration. */
export function quoteParamsFingerprint(params: unknown): Promise<string> {
  return sha256Hex(JSON.stringify(normaliseQuoteParams(params)));
}

export const QUOTE_CACHE_TTL_SECONDS = 300;
