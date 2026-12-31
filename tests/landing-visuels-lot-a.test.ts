import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { visualAssets, visuelsLanding } from '../src/lib/landingAssets';

/**
 * Visuels de la landing — refonte immersive validée (2026-12-31).
 *
 * Exactement six illustrations générées pour la page publique : hero
 * immersif, tournage UGC et produit mis en publicité (Studio), pilotage
 * d'entreprise et assistant IA (Grow), vision collective (final). Les deux
 * visuels de l'accueil connecté restent au catalogue (`usage: 'accueil'`).
 *
 * Exigences tenues ici : fichiers présents en WebP sous 250 Ko, alt
 * descriptif de la scène réellement représentée, mention « illustration
 * générée » portée par le catalogue source unique, et aucun crédit ni prix
 * affiché à côté des visuels.
 */
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const landing = read('../src/pages/LandingPublic.tsx');
const assets = read('../src/lib/landingAssets.ts');
const composant = read('../src/components/spaces/CartesEspaces.tsx');

const ATTENDUS_LANDING = [
  { fichier: 'hero-immersif.webp', dossier: 'hero' },
  { fichier: 'studio-tournage.webp', dossier: 'studio' },
  { fichier: 'produit-publicite.webp', dossier: 'studio' },
  { fichier: 'grow-pilotage.webp', dossier: 'grow' },
  { fichier: 'grow-agent.webp', dossier: 'grow' },
  { fichier: 'vision-afrique.webp', dossier: 'ensemble' },
] as const;

const ATTENDUS_ACCUEIL = [
  { fichier: 'espace-studio.webp', dossier: 'studio' },
  { fichier: 'grow-commercant.webp', dossier: 'grow' },
] as const;

describe('Visuels — fichiers WebP légers', () => {
  for (const { fichier } of [...ATTENDUS_LANDING, ...ATTENDUS_ACCUEIL]) {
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
    for (const { fichier } of [...ATTENDUS_LANDING, ...ATTENDUS_ACCUEIL]) {
      expect(assets).toContain(`/landing/visuels/${fichier}`);
    }
    const dossiers = [...ATTENDUS_LANDING, ...ATTENDUS_ACCUEIL].map(({ dossier }) => dossier);
    for (const dossier of dossiers) expect(assets).toContain(`dossier: '${dossier}'`);
    // Les mentions restent celles de la vitrine, sans prix.
    expect(assets).not.toMatch(/€|\$\s?\d|prix|crédit/i);
  });

  it('chaque visuel de la landing est référencé par la page, avec sa mention', () => {
    for (const visuel of visuelsLanding()) {
      expect(landing).toContain(`visuelParId('${visuel.id}')`);
      expect(visuel.mention).toBe('Illustration générée');
      expect(visuel.alt.length).toBeGreaterThan(40);
      expect(visuel.alt).not.toMatch(/^(image|photo|visuel)\b/i);
    }
    expect(visuelsLanding()).toHaveLength(6);
    // Les images directes portent leurs dimensions et un décodage asynchrone.
    const imagesDirectes = landing.match(/<img[\s\S]*?\/>/g) ?? [];
    expect(imagesDirectes.length).toBeGreaterThanOrEqual(4);
    for (const image of imagesDirectes) {
      expect(image).toContain('width=');
      expect(image).toContain('height=');
      expect(image).toContain('decoding="async"');
      expect(image).toContain('alt={');
    }
    // L'accueil connecté garde ses deux visuels via le composant partagé.
    expect(composant).toContain('<img');
    expect(composant).toMatch(/alt: '[^']{30,}'/);
    expect(composant).toContain('/landing/visuels/espace-studio.webp');
    expect(composant).toContain('/landing/visuels/grow-commercant.webp');
  });

  it('aucun crédit, aucun prix, aucun nom technique à côté des visuels', () => {
    expect(landing).not.toMatch(/\d+\s?crédits?\b/i);
    expect(landing).not.toMatch(/€|\$\s?\d|FCFA|USD|EUR/);
    expect(landing).not.toMatch(/supabase|muapi|netlify|three\.?js/i);
  });

  it('les anciens visuels et emplacements provisoires ont disparu', () => {
    for (const ancien of ['equipe-tournage', 'studio-telephone', 'creation-cuisine']) {
      expect(landing).not.toContain(ancien);
      expect(assets).not.toContain(ancien);
    }
    expect(landing).not.toContain('Emplacement de l’illustration');
    expect(landing).not.toContain('En attente du visuel validé');
    expect(landing).not.toContain('data-visuel-attendu="espace-studio"');
  });
});

describe('catalogue de visuels — source unique et lisible', () => {
  it('expose les visuels déclarés avec dossier, alt et mention', () => {
    expect(visualAssets.length).toBe(8);
    expect(visuelsLanding().length).toBe(6);
    for (const visuel of visualAssets) {
      expect(visuel.src.startsWith('/landing/visuels/')).toBe(true);
      expect(visuel.alt.length).toBeGreaterThan(40);
      expect(visuel.mention).toBe('Illustration générée');
    }
  });
});
