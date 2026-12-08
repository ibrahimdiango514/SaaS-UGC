/**
 * Attestation d'accès aux modèles MuAPI.
 *
 * Source de preuve UNIQUE : le catalogue AUTHENTIFIÉ renvoyé par MuAPI avec la
 * clé du compte (`GET /api/v1/models` + `x-api-key`). Un modèle présent dans
 * cette réponse est utilisable par notre compte ; un modèle absent d'un
 * instantané COMPLET ne l'est pas ; toute erreur réseau laisse le modèle
 * `unverified` — on ne dégrade jamais une preuve par une supposition.
 *
 * Ce module ne lit ni ne journalise la clé. Il ne décide d'aucune activation :
 * il produit une preuve, la base la valide et l'applique (`studio_attest_account_access`).
 */
import type { CatalogSnapshot } from '../universal-catalog/catalog.ts';

export const ACCESS_EVIDENCE_SOURCE = 'https://api.muapi.ai/api/v1/models';

export interface AccessAttestation {
  /** Identifiants fournisseur réellement renvoyés par le catalogue authentifié. */
  models: string[];
  evidence: Record<string, unknown>;
}

const MODEL_ID = /^[A-Za-z0-9._~-]{1,160}$/;

export async function sha256Hex(text: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('CRYPTO_UNAVAILABLE');
  const bytes = new TextEncoder().encode(text);
  const digest = await subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Construit la preuve à partir d'un instantané déjà validé par le lecteur de
 * catalogue (pagination complète, liens `next` de confiance, total stable).
 */
export async function buildAccessAttestation(
  snapshot: CatalogSnapshot, now: Date = new Date(),
): Promise<AccessAttestation> {
  if (snapshot.scope !== 'account') throw new Error('CATALOG_SCOPE_NOT_AUTHENTICATED');
  if (!Array.isArray(snapshot.models) || snapshot.models.length === 0) throw new Error('CATALOG_EMPTY');
  if (snapshot.models.length !== snapshot.total) throw new Error('CATALOG_TOTAL_MISMATCH');
  const ids = snapshot.models.map((model) => model.provider_model_id);
  if (ids.some((id) => !MODEL_ID.test(id))) throw new Error('CATALOG_INVALID_MODEL_ID');
  if (new Set(ids).size !== ids.length) throw new Error('CATALOG_DUPLICATE_MODEL');
  ids.sort();
  const catalogDigest = await sha256Hex(ids.join('\n'));
  return {
    models: ids,
    evidence: {
      source: ACCESS_EVIDENCE_SOURCE,
      scope: 'account',
      authenticated: 'true',
      complete: 'true',
      http_status: 200,
      total: ids.length,
      pages: snapshot.pages,
      observed_at: now.toISOString(),
      catalog_digest: catalogDigest,
    },
  };
}

/** Envoie la preuve à la seule RPC habilitée ; renvoie ses compteurs. */
export async function attestAccountAccess(
  rpc: (fn: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>,
  attestation: AccessAttestation,
): Promise<Record<string, unknown>> {
  return rpc('studio_attest_account_access', {
    p_models: attestation.models,
    p_evidence: attestation.evidence,
  });
}
