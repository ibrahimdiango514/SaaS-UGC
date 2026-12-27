/**
 * Relais Netlify → Edge Function Supabase `storefront`.
 *
 * ## Ce que ce fichier fait
 * Le navigateur appelle un chemin same-origin (`/api/storefront`) — jamais
 * directement `*.supabase.co`. Le relais transmet `Authorization` et `apikey`
 * tels quels, et n'ajoute rien. La frontière de sécurité vit dans la fonction
 * (`verify_jwt = false` : la fonction vérifie elle-même les actions owner,
 * les actions publiques n'exigent aucun jeton).
 *
 * ## Différence avec `/api/business-grow`
 * Le relais business-grow refuse les requêtes sans Bearer : toute la Grow est
 * privée. Celui-ci n'impose PAS le jeton — la boutique publique doit être
 * consultée sans session. Le serveur reste l'arbitre : sans Bearer valide, les
 * actions owner sont refusées par la fonction (401).
 */

const TARGET_URL = 'https://xbuuhfwobrafcbgtdgjx.supabase.co/functions/v1/storefront';

function jsonError(status, code, message) {
  return new Response(JSON.stringify({ error: { code, message } }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export const config = {
  path: '/api/storefront',
};

export default async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }
  if (request.method !== 'POST') {
    return jsonError(405, 'METHOD_NOT_ALLOWED', 'Méthode non autorisée.');
  }

  const authorization = request.headers.get('authorization') ?? '';
  const apikey = request.headers.get('apikey') ?? '';

  const body = await request.text();
  if (!body || body.length > 262_144) {
    return jsonError(400, 'INVALID_BODY', 'Corps de requête invalide ou trop volumineux.');
  }

  const headers = { 'Content-Type': 'application/json' };
  if (apikey) headers['apikey'] = apikey;
  if (authorization) headers['Authorization'] = authorization;

  try {
    const upstream = await fetch(TARGET_URL, {
      method: 'POST',
      headers,
      body,
      signal: AbortSignal.timeout(25_000),
    });
    const payload = await upstream.text();
    return new Response(payload, {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('Content-Type') ?? 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      return jsonError(504, 'STOREFRONT_TIMEOUT', 'La boutique a dépassé le délai de réponse.');
    }
    return jsonError(
      502,
      'STOREFRONT_UNAVAILABLE',
      'Le relais Netlify vers le service de boutique est momentanément indisponible.',
    );
  }
};
