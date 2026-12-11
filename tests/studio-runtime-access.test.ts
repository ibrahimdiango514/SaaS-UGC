/**
 * Accès MuAPI — preuve serveur, jamais une supposition.
 *
 * Vérifie les décisions du module Edge (`access.ts`) et les garde-fous SQL :
 * portée authentifiée obligatoire, instantané complet, preuve fraîche, aucune
 * activation, aucune écriture de configuration.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildAccessAttestation, sha256Hex, ACCESS_EVIDENCE_SOURCE } from '../supabase/functions/studio-runtime/access';
import type { CatalogSnapshot } from '../supabase/functions/universal-catalog/catalog';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const migration = read('supabase/migrations/20261208091000_studio_access_attestation.sql');

function snapshot(overrides: Partial<CatalogSnapshot> = {}): CatalogSnapshot {
  const models = [
    { provider_model_id: 'veo-3', display_name: 'Veo', category: 'Video', description: null, input_fields: [], required_fields: [], input_schema: null, output_schema: null, provider_enabled: true, coming_soon: false, metadata: {} },
    { provider_model_id: 'flux-pro', display_name: 'Flux', category: 'Image', description: null, input_fields: [], required_fields: [], input_schema: null, output_schema: null, provider_enabled: true, coming_soon: false, metadata: {} },
  ];
  return { models, total: models.length, pages: 1, scope: 'account', ...overrides };
}

describe('construction de la preuve d’accès', () => {
  it('accepte uniquement le catalogue authentifié', async () => {
    await expect(buildAccessAttestation(snapshot({ scope: 'public' }))).rejects.toThrow('CATALOG_SCOPE_NOT_AUTHENTICATED');
    const attestation = await buildAccessAttestation(snapshot());
    expect(attestation.evidence.scope).toBe('account');
    expect(attestation.evidence.authenticated).toBe('true');
    expect(attestation.evidence.source).toBe(ACCESS_EVIDENCE_SOURCE);
    expect(attestation.evidence.http_status).toBe(200);
    expect(attestation.evidence.complete).toBe('true');
  });

  it('trie et déduplique les identifiants, et empreinte l’instantané', async () => {
    const attestation = await buildAccessAttestation(snapshot());
    expect(attestation.models).toEqual(['flux-pro', 'veo-3']);
    expect(attestation.evidence.catalog_digest).toBe(await sha256Hex('flux-pro\nveo-3'));
    expect(attestation.evidence.catalog_digest).toMatch(/^[0-9a-f]{64}$/);
  });

  it('refuse un instantané vide, incohérent ou dupliqué', async () => {
    await expect(buildAccessAttestation(snapshot({ total: 0 }))).rejects.toThrow('CATALOG_TOTAL_MISMATCH');
    await expect(buildAccessAttestation(snapshot({ total: 99 }))).rejects.toThrow('CATALOG_TOTAL_MISMATCH');
    const duplicated = snapshot();
    duplicated.models = [duplicated.models[0], duplicated.models[0]];
    duplicated.total = 2;
    await expect(buildAccessAttestation(duplicated)).rejects.toThrow('CATALOG_DUPLICATE_MODEL');
  });

  it('refuse un identifiant hors format', async () => {
    const invalid = snapshot();
    invalid.models = [{ ...invalid.models[0], provider_model_id: '../../secret' }];
    invalid.total = 1;
    await expect(buildAccessAttestation(invalid)).rejects.toThrow('CATALOG_INVALID_MODEL_ID');
  });

  it('ne contient jamais de clé ni d’en-tête', async () => {
    const attestation = await buildAccessAttestation(snapshot());
    const text = JSON.stringify(attestation);
    expect(text).not.toMatch(/x-api-key|api_key|authorization|bearer/i);
  });
});

describe('garde-fous SQL de l’attestation', () => {
  it('réserve l’acte au service_role', () => {
    expect(migration).toContain("if auth.role() is distinct from 'service_role' then raise exception 'forbidden'");
    expect(migration).toContain('revoke all on function public.studio_attest_account_access(text[],jsonb) from public, anon, authenticated');
  });

  it('refuse une preuve incomplète, non authentifiée, périmée ou incohérente', () => {
    for (const code of [
      'invalid_evidence_scope', 'evidence_not_authenticated', 'evidence_incomplete',
      'invalid_evidence_source', 'invalid_evidence_http_status', 'stale_evidence',
      'invalid_evidence_digest', 'invalid_snapshot_size', 'invalid_snapshot_duplicates',
      'evidence_total_mismatch',
    ]) expect(migration).toContain(`'${code}'`);
    expect(migration).toContain("interval '30 minutes'");
  });

  it('exclut explicitement les modèles absents d’un instantané complet', () => {
    expect(migration).toContain("set account_access = 'unavailable'");
    expect(migration).toContain('not (provider_model_id = any(p_models))');
  });

  it('n’active aucune configuration et ne valide aucun modèle', () => {
    expect(migration).not.toMatch(/set\s+enabled\s*=\s*true/i);
    expect(migration).not.toContain('verified_at');
    expect(migration).toContain("'configs_activated', 0");
  });
});

describe('branchement Edge', () => {
  it('expose une tâche worker dédiée et une lecture administrateur', () => {
    const handler = read('supabase/functions/studio-runtime/handler.ts');
    expect(handler).toContain("if(body.task==='access')");
    expect(handler).toContain("await attestAccountAccess");
    expect(handler).toContain("if(action==='admin_access')");
    expect(handler).toContain("if(action==='admin_access_list')");
    expect(handler).toContain('fetchMuapiCatalog(fetcher,key)');
  });

  it('exige la clé fournisseur avant tout appel', () => {
    const handler = read('supabase/functions/studio-runtime/handler.ts');
    const task = handler.slice(handler.indexOf("body.task==='access'"), handler.indexOf("body.task==='integrations'"));
    expect(task).toContain("if(!key) error('PROVIDER_NOT_CONFIGURED',503)");
  });
});
