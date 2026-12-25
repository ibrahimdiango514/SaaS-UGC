import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assessment, publishedModels } from '../supabase/functions/studio-runtime/core';

/**
 * Filtrage strict du sélecteur.
 *
 * Prouve que la liste publiée vient de la MÊME règle que le moteur
 * (`assessment`) : un modèle non activé, sans accès confirmé, sans plafond de
 * coût ou sans test réel réussi (`verified_at` + empreinte à jour) n'est jamais
 * proposé. C'est la règle de la base (`studio_runtime_issue_quote`,
 * `studio_runtime_start`, `studio_publication_guard`) depuis la Phase 2.
 * Aucune seconde liste n'existe ; le serveur filtre en plus le catalogue commercial.
 */

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const handler = read('supabase/functions/studio-runtime/handler.ts');
const monteur = read('src/studio/MonteurCreation.tsx');

function modele(overrides: Record<string, unknown> = {}) {
  return {
    provider_model_id: 'modele-test',
    display_name: 'Modèle test',
    category: 'Text to Video',
    provider_enabled: true,
    coming_soon: false,
    public_catalog_present: true,
    account_access: 'available',
    quota_resolved: true,
    runtime_enabled: true,
    spec_hash: 'hash-1',
    input_schema: { schemas: { input_data: { type: 'object', properties: { prompt: { type: 'string' } } } } },
    endpoint_evidence: { endpoint_url: 'modele-test' },
    runtime_config: {
      max_cost_usd: 1.2,
      billing: 'metered',
      quota_kind: 'video',
      estimate_path: '/api/v1/models/modele-test/estimate-cost',
      adapter: 'muapi_prediction_v1',
      verified_at: '2026-12-10T00:00:00Z',
      verified_hash: 'hash-1',
      enabled: true,
    },
    ...overrides,
  };
}

describe('catalogue — filtrage strict par la règle du moteur', () => {
  it('publie un modèle pleinement vérifié', () => {
    expect(assessment(modele(), 'credits').blockers).toEqual([]);
    expect(publishedModels([modele()], 'credits')).toEqual([
      { model_id: 'modele-test', category: 'Text to Video' },
    ]);
  });

  it('refuse un modèle sans génération payante vérifiée (verified_at nul)', () => {
    const m = modele({ runtime_config: { ...modele().runtime_config, verified_at: null, verified_hash: null } });
    expect(assessment(m, 'credits').blockers).toEqual(['PAID_VALIDATION_PENDING']);
    expect(publishedModels([m], 'credits')).toEqual([]);
  });

  it('refuse un modèle dont la fiche a changé depuis le test réel', () => {
    const m = modele({ spec_hash: 'hash-2' });
    expect(assessment(m, 'credits').blockers).toEqual(['PAID_VALIDATION_PENDING']);
    expect(publishedModels([m], 'credits')).toEqual([]);
  });

  it('ne publie pas un modèle dont l’accès au compte n’est pas confirmé', () => {
    expect(publishedModels([modele({ account_access: 'unconfirmed' })], 'credits')).toEqual([]);
  });

  it('ne publie pas un modèle désactivé ou sans plafond de coût', () => {
    expect(publishedModels([modele({ runtime_config: { ...modele().runtime_config, enabled: false } })], 'credits')).toEqual([]);
    expect(publishedModels([modele({ runtime_config: { ...modele().runtime_config, max_cost_usd: 0 } })], 'credits')).toEqual([]);
  });

  it('ne publie pas un modèle sans point de devis vérifié', () => {
    const m = modele({ runtime_config: { ...modele().runtime_config, estimate_path: 'https://exemple.test/cost' } });
    expect(publishedModels([m], 'credits')).toEqual([]);
  });

  it('ne publie rien quand l’exécution Studio est fermée', () => {
    expect(publishedModels([modele({ runtime_enabled: false })], 'credits')).toEqual([]);
  });
});

describe('catalogue — un seul chemin, aucun modèle non vérifié dans le sélecteur', () => {
  it('le serveur expose la liste publiée par la règle unique', () => {
    expect(handler).toContain("if(action==='catalog_published')");
    expect(handler).toContain("const allowed=await commercialIds(jwt);");
    expect(handler).toContain('published.push(...publishedModels(batch.items.filter((m:Json)=>allowed.has(String(m.provider_model_id))),ctx.plan))');
  });

  it('le monteur ne garde que les identifiants publiés', () => {
    expect(monteur).toContain('modelsValides = useMemo');
    expect(monteur).toContain('publies.has(model.id)');
    expect(monteur).toContain("listPublishedModels()");
    // Aucun repli sur le catalogue complet : une liste inconnue n'autorise rien.
    expect(monteur).toContain('setPublies(new Set());');
    expect(monteur).not.toMatch(/models\.filter\(\(model\) => \{\s*if \(!model\.categories/);
    expect(monteur).toContain('data-testid="monteur-catalogue-vide"');
  });
});
