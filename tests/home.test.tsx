// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Home from '../src/pages/Home';
import { ESPACES } from '../src/components/spaces/CartesEspaces';

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1', email: 'awa.traore@example.com' },
    profile: { display_name: 'Awa Traoré' },
    workspace: { id: 'ws-1', name: 'Maison SORAHNEX' },
  }),
}));

afterEach(() => cleanup());

/** Nombre de phrases d'un texte (une seule attendue dans la phrase d'espace). */
function paragraphCount(texte: string): number {
  return texte.split(/[.!?]+/).filter((phrase) => phrase.trim().length > 0).length;
}

describe('Accueil personnalisé après connexion', () => {
  it('salue le prénom du profil authentifié', () => {
    render(<MemoryRouter><Home /></MemoryRouter>);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Choisissez votre espace');
    expect(screen.getByText(/Bienvenue, Awa/)).toBeTruthy();
  });

  it('présente deux espaces indépendants vers les vraies destinations', () => {
    render(<MemoryRouter><Home /></MemoryRouter>);
    const studio = screen.getByRole('link', { name: /Entrer dans Studio/ });
    const business = screen.getByRole('link', { name: /Entrer dans Grow/ });
    expect(studio.getAttribute('href')).toBe('/app/studio');
    expect(business.getAttribute('href')).toBe('/app/business');
    expect(screen.getByRole('heading', { name: 'Studio' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Grow' })).toBeTruthy();
  });

  it('un seul titre par espace, une phrase d’une ligne, un seul bouton', () => {
    render(<MemoryRouter><Home /></MemoryRouter>);
    for (const id of ['studio', 'grow']) {
      const carte = screen.getByTestId(`espace-${id}`);
      // Un seul titre dans le bloc.
      expect(carte.querySelectorAll('h2, h3')).toHaveLength(1);
      // Une seule phrase, courte.
      const paragraphes = [...carte.querySelectorAll('p')];
      expect(paragraphes).toHaveLength(1);
      expect(paragraphCount(paragraphes[0].textContent ?? '')).toBe(1);
      expect((paragraphes[0].textContent ?? '').length).toBeLessThanOrEqual(80);
      // Un seul bouton d'entrée.
      expect(carte.querySelectorAll('a')).toHaveLength(1);
      // Aucune liste de puces.
      expect(carte.querySelector('ul, ol')).toBeNull();
      // Un visuel réel, décrit.
      const image = carte.querySelector('img');
      expect(image).toBeTruthy();
      expect((image?.getAttribute('alt') ?? '').length).toBeGreaterThan(30);
    }
  });

  it('n’affiche que deux espaces et rappelle leur séparation', () => {
    render(<MemoryRouter><Home /></MemoryRouter>);
    expect(screen.queryByRole('heading', { name: /Agent/ })).toBeNull();
    expect(screen.getByText('Crédits Studio séparés')).toBeTruthy();
    expect(screen.getByText('Données métier isolées')).toBeTruthy();
    expect(screen.getByText(/Accès réservé à votre compte/)).toBeTruthy();
  });

  it('décrit chaque espace par son ambiance, pas par une liste de fonctions', () => {
    // Le contenu vient d'une source unique, partagée avec la landing.
    expect(ESPACES.map((espace) => espace.id)).toEqual(['studio', 'grow']);
    for (const espace of ESPACES) {
      expect(espace.titre.length).toBeGreaterThan(2);
      expect(espace.phrase.length).toBeLessThanOrEqual(80);
      expect(espace.phrase).not.toMatch(/[·•]/);
      expect(espace.image.src).toBe(`/landing/visuels/${espace.id === 'studio' ? 'espace-studio' : 'grow-commercant'}.webp`);
      // Ambiances distinctes : accent et fond propres à chaque espace.
    }
    expect(ESPACES[0].halo).not.toBe(ESPACES[1].halo);
    expect(ESPACES[0].bouton).not.toBe(ESPACES[1].bouton);
  });

  it('occupe deux sections plein écran, sans puces ni chiffres inventés', () => {
    render(<MemoryRouter><Home /></MemoryRouter>);
    const studio = screen.getByTestId('espace-studio');
    const grow = screen.getByTestId('espace-grow');
    expect(studio.getAttribute('data-testid')).toBe('espace-studio');
    expect(grow).toBeTruthy();
    // Deux blocs d'espace, pas trois, et aucun autre conteneur « espace-… ».
    expect(document.querySelectorAll('[data-testid^="espace-"]')).toHaveLength(2);
    // Sur téléphone, le visuel et le texte se suivent : pas de hauteur imposée
    // qui ferait déborder le bloc.
    expect(studio.className).toContain('overflow-hidden');
    // Aucun chiffre, pourcentage ou faux résultat dans la page.
    expect(document.body.textContent ?? '').not.toMatch(/\d+\s?%|\d+\s?(?:clients|ventes|vidéos générées)/i);
    // Aucune puce : la présentation ne liste plus de fonctionnalités.
    expect(document.querySelectorAll('[data-testid^="espace-"] ul')).toHaveLength(0);
  });
});
