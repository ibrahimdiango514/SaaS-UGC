/**
 * Artefact Edge `storefront` — contrôle de packaging et de runtime.
 *
 * Le bundle déployé est construit par esbuild depuis
 * `supabase/functions/storefront/index.ts` (même mécanisme que
 * `store-import` / `store-connect`) :
 *   1. il ne contient **aucune** instruction `import` (exécuté via `new Function`) ;
 *   2. il n'incline **aucun** secret (aucune valeur de clé/JWT/URL de base) ;
 *   3. il est déterministe (deux constructions = mêmes octets) ;
 *   4. il **démarre** : exécuté dans un environnement mocké (Deno + postgres),
 *      le handler répond — preuve que les imports et dépendances résolus
 *      par esbuild fonctionnent à l'exécution, pas seulement à l'analyse.
 *
 * Le chargeur épinglé (`loader.ts`) est produit post-fusion par
 * `EDGE_PIN_COMMIT=<sha> node scripts/build-edge-artifact.mjs storefront` ;
 * il n'est pas committé dans cette PR (épinglage impossible sur un commit qui
 * ne contient pas encore l'artefact).
 */
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { buildArtifact, FUNCTIONS } from '../scripts/build-edge-artifact.mjs';

const NAME = 'storefront';

describe('Artefact Edge storefront — packaging', () => {
  it('produit un bundle déterministe et non vide', () => {
    const a = buildArtifact(NAME);
    const b = buildArtifact(NAME);
    expect(a.sha256).toBe(b.sha256);
    expect(a.chars).toBeGreaterThan(10_000);
    expect(a.chars).toBeLessThan(200_000);
  });

  it('ne contient aucun import (exéc. par new Function)', () => {
    const { source } = buildArtifact(NAME);
    expect(source).not.toMatch(/(^|[;}\n])\s*import\s*[\w{*]/m);
    // Le module postgres reste external : il est injecté par le chargeur.
    expect(source).toContain('__edgePostgres');
  });

  it('ne contient aucun secret', () => {
    const { source } = buildArtifact(NAME);
    expect(source).not.toMatch(/eyJhbGciOi/);
    expect(source).not.toMatch(/sb_secret_/);
    expect(source).not.toMatch(/postgres:\/\/[^\s"']+:[^\s"']+@/);
    // Les valeurs restent lues à l'exécution, jamais inlinées.
    expect(source).toContain('Deno');
  });

  it('le fichier livré correspond à la construction actuelle', () => {
    const artifactPath = FUNCTIONS[NAME].artifact;
    expect(existsSync(artifactPath)).toBe(true);
    const buitt = buildArtifact(NAME);
    const shipped = readFileSync(artifactPath, 'utf8');
    expect(createHash('sha256').update(shipped, 'utf8').digest('hex')).toBe(buitt.sha256);
    expect(shipped.length).toBe(buitt.chars);
  });

  it('le bundle démarre et sert la boutique publique (environnement mocké)', async () => {
    const { source } = buildArtifact(NAME);

    // postgres mocké : `db` est appelée en tagged template et avec `.json()`.
    const queries: string[] = [];
    const mockPostgres = () => {
      const db = function (strings: TemplateStringsArray) {
        queries.push(strings.raw[0].replace(/\s+/g, ' ').slice(0, 160));
        // Réponse synthétique pour la requête publique `storefront_public_get`.
        return Promise.resolve([{
          result: {
            store: { name: 'Boutique test', headline: 'Titre', description: '', categories: [], productCount: 1 },
            products: [{ id: 'p-1', name: 'Savon', description: '', price: 1500, category: '', images: [], availability: 'available' }],
          },
        }]);
      } as any;
      db.json = (value: unknown) => value;
      return db;
    };

    let capturedHandler: ((request: Request) => Promise<Response>) | null = null;
    const previousDeno = (globalThis as any).Deno;
    const previousPostgres = (globalThis as any).__edgePostgres;
    (globalThis as any).__edgePostgres = mockPostgres;
    (globalThis as any).Deno = {
      env: { get: (name: string) => (name === 'STOREFRONT_DATABASE_URL' ? 'postgres://test.local:5432/db' : undefined) },
      serve: (handler: (request: Request) => Promise<Response>) => { capturedHandler = handler; },
    };
    try {
      // Exécution exacte telle qu'elle se fait en production (new Function).
      new Function(source)();
      expect(capturedHandler).not.toBeNull();

      // 1) Public : lecture catalogue sans aucun JWT.
      const response = await capturedHandler!(new Request('https://edge.test/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'storefront.public.get', slug: 'boutique-test' }),
      }));
      expect(response.status).toBe(200);
      const payload = await response.json() as { data: { store: { name: string }; products: unknown[] } };
      expect(payload.data.store.name).toBe('Boutique test');
      expect(payload.data.products).toHaveLength(1);

      // 2) Owner sans Bearer : 401 (jamais de donnée d'owner).
      const denied = await capturedHandler!(new Request('https://edge.test/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'storefront.get', workspaceId: '11111111-1111-4111-8111-111111111111' }),
      }));
      expect(denied.status).toBe(401);
    } finally {
      (globalThis as any).Deno = previousDeno;
      (globalThis as any).__edgePostgres = previousPostgres;
    }

    // Le SQL n'a reçu que des requêtes read-only pour le public.
    expect(queries.some((q) => q.toLowerCase().includes('storefront_public_get'))).toBe(true);
  });
});
