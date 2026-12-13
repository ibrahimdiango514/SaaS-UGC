// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import LandingPublic from '../src/pages/LandingPublic';
import Landing from '../src/pages/Landing';

/**
 * Accueil public (route /) — plus aucune scène 3D.
 *
 * Le propriétaire a validé : pas de 3D dans la landing. Ces garde-fous
 * échouent si une scène WebGL revient sur la route /, et vérifient que le hero
 * affiche bien l'image de repli et le titre réel.
 */
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
/** Le code seul : un commentaire qui parle de 3D ne charge aucun module. */
const sansCommentaires = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const app = read('../src/App.tsx');
const routePage = read('../src/pages/LandingPublic.tsx');
const ancienneLanding = read('../src/pages/Landing.tsx');

/** Tout ce qui signalerait un chargement de la scène 3D sur la page. */
const INTERDITS = ['react-three/fiber', '@react-three/drei', "from 'three'", 'HeroScene', 'Canvas', 'lazy('];

const renderer = (page: 'route' | 'ancienne') =>
  render(
    <MemoryRouter initialEntries={['/']}>
      {page === 'route' ? <LandingPublic /> : <Landing />}
    </MemoryRouter>,
  );

describe('accueil / — aucune scène 3D chargée', () => {
  it('la route / rend la landing publique', () => {
    expect(app).toContain("import Landing from './pages/LandingPublic'");
    expect(app).toMatch(/<Route path="\/" element=\{<Landing \/>\}/);
  });

  it('la page de la route / n’importe ni HeroScene, ni three, ni react-three/fiber', () => {
    const source = sansCommentaires(routePage).toLowerCase();
    for (const interdit of INTERDITS) expect(source).not.toContain(interdit.toLowerCase());
  });

  it('l’ancienne landing au hero 3D ne référence plus aucune scène 3D', () => {
    const source = sansCommentaires(ancienneLanding).toLowerCase();
    for (const interdit of INTERDITS) expect(source).not.toContain(interdit.toLowerCase());
  });

  it('le hero ne monte aucun canvas, ni sur la route / ni sur l’ancienne landing', () => {
    for (const page of ['route', 'ancienne'] as const) {
      renderer(page);
      expect(document.querySelector('canvas')).toBeNull();
      cleanup();
    }
  });
});

describe('accueil / — hero : image de repli et H1 réel', () => {
  afterEach(cleanup);

  it('affiche l’image de hero (illustration d’ambiance) de la landing publique', () => {
    renderer('route');
    const image = screen.getByAltText(/Deux personnes installant un appareil photo sur trépied/);
    expect(image.getAttribute('src')).toBe('/landing/visuels/equipe-tournage.webp');
    expect(image.getAttribute('loading')).toBe('eager');
  });

  it('affiche le H1 réel de la landing publique', () => {
    renderer('route');
    const titre = screen.getByRole('heading', { level: 1 });
    expect(titre.textContent).toContain('Vos vidéos publicitaires.');
    expect(titre.textContent).toContain('Votre croissance.');
    expect(titre.textContent).toContain('Un seul endroit.');
  });

  it('l’ancienne landing garde son image statique et son H1', () => {
    renderer('ancienne');
    const image = screen.getByAltText('Direction artistique SORAHNEX : lumière, matière et profondeur');
    expect(image.getAttribute('src')).toBe('/brand/sorahnex-hero.jpg');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Vos idées prennent forme.');
  });
});
