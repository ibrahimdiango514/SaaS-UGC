import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { visualAssets } from '../src/lib/landingAssets';

/**
 * Visuels de la landing — LOT A validé.
 *
 * Trois photos d'ambiance réalistes remplacent les emplacements provisoires :
 * cuisinière qui filme, commerçant qui tient ses comptes, équipe de tournage.
 * Exigences tenues ici : fichiers présents en WebP sous 250 Ko, alt descriptif,
 * mention « illustration générée » puisque des personnes sont représentées, et
 * aucun crédit ni prix affiché à côté des visuels.
 */
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const landing = read('../src/pages/LandingPublic.tsx');
const assets = read('../src/lib/landingAssets.ts');
const composant = read('../src/components/spaces/CartesEspaces.tsx');

const ATTENDUS = [
  { fichier: 'creation-cuisine.webp', dossier: 'studio' },
  { fichier: 'grow-commercant.webp', dossier: 'grow' },
  { fichier: 'studio-telephone.webp', dossier: 'studio' },
  { fichier: 'equipe-tournage.webp', dossier: 'hero' },
  { fichier: 'espace-studio.webp', dossier: 'studio' },
] as const;

describe('Visuels — fichiers WebP légers', () => {
  for (const { fichier } of ATTENDUS) {
    it(`${fichier} est un WebP sous 250 Ko`, () => {
      const chemin = new URL(`../public/landing/visuels/${fichier}`, import.meta.url);
      const taille = statSync(chemin).size;
      expect(taille).toBeGreaterThan(10_000);
      expect(taille).toBeLessThan(250 * 1024);
      const entete = readFileSync(chemin).subarray(0, 12).toString('latin1');
      expect(entete.startsWith('RIFF')).toBe(true);
      expect(entete).toContain('WEBP');
    });
  }

  it('le catalogue de visuels pointe vers ces fichiers', () => {
    expect(assets).toContain('/landing/visuels/espace-studio.webp');
    expect(assets).toContain('/landing/visuels/creation-cuisine.webp');
    expect(assets).toContain('/landing/visuels/grow-commercant.webp');
    expect(assets).toContain('/landing/visuels/studio-telephone.webp');
    expect(assets).toContain('/landing/visuels/equipe-tournage.webp');
    const dossiers = ATTENDUS.map(({ dossier }) => dossier);
    for (const dossier of dossiers) expect(assets).toContain(`dossier: '${dossier}'`);
    // Les codes de licence restent ceux de la vitrine, sans prix.
    expect(assets).not.toMatch(/€|\$\s?\d|prix|crédit/i);
  });

  it('chaque visuel utilisé a un alt descriptif et sa mention d’illustration', () => {
    // Le hero est écrit directement dans la landing ; les blocs d'espace
    // passent par le composant partagé, vérifié ci-dessous.
    const illustrations = landing.match(/<img[\s\S]*?\/>/g) ?? [];
    expect(illustrations.length).toBe(2);
    for (const image of illustrations) {
      const alt = /alt="([^"]+)"/.exec(image)?.[1] ?? '';
      expect(alt.length).toBeGreaterThan(40);
      expect(alt).not.toMatch(/^(image|photo|visuel)\b/i);
      expect(image).toContain('width={1280}');
      expect(image).toContain('decoding="async"');
    }
    expect(landing.match(/Illustration générée/g)?.length).toBe(2);
    // Les blocs d'espace portent leur visuel et son alt descriptif.
    const cartes = landing.slice(landing.indexOf('landing-espaces'));
    expect(cartes).toContain('<LandingCarteEspace');
    expect(composant).toContain('<img');
    expect(composant).toMatch(/alt: '[^']{30,}'/);
    expect(landing).toContain('/landing/visuels/equipe-tournage.webp');
    expect(landing).toContain('/landing/visuels/creation-cuisine.webp');
    expect(composant).toContain('/landing/visuels/espace-studio.webp');
    expect(composant).toContain('/landing/visuels/grow-commercant.webp');
    // Le visuel du téléphone illustre la démonstration, pas le hero.
    expect(landing).toContain('/landing/visuels/studio-telephone.webp');
  });

  it('aucun crédit, aucun prix, aucun nom technique à côté des visuels', () => {
    expect(landing).not.toMatch(/\d+\s?crédits?\b/i);
    expect(landing).not.toMatch(/€|\$\s?\d|FCFA|USD|EUR/);
    expect(landing).not.toMatch(/supabase|muapi|netlify|three\.?js/i);
  });

  it('les anciens emplacements provisoires du hero et des cartes ont disparu', () => {
    expect(landing).not.toContain('Emplacement de l’illustration');
    expect(landing).not.toContain('En attente du visuel validé');
    expect(landing).not.toContain('data-visuel-attendu="espace-studio"');
  });
});

describe('catalogue de visuels — source unique et lisible', () => {
  it('expose les visuels déclarés avec dossier, alt et mention', () => {
    expect(visualAssets.length).toBe(5);
    for (const visuel of visualAssets) {
      expect(visuel.src.startsWith('/landing/visuels/')).toBe(true);
      expect(visuel.alt.length).toBeGreaterThan(40);
      expect(visuel.mention).toBe('Illustration générée');
    }
  });
});
