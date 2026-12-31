// @vitest-environment jsdom
// Vitrine SORAHNEX (B3) — homepage premium avec hero 3D, sélecteur 2 cartes
// (SORAHNEX Grow / Studio UGC) et AUCUNE offre fictive : le système commercial
// (formules, crédits, SASPAY) vit dans les espaces authentifiés
// (/app/abonnement, /app/credits, /app/business/abonnement), jamais sur la
// page publique.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';

import App from '../src/App';

beforeEach(() => { window.history.pushState({}, '', '/'); });
afterEach(() => { cleanup(); });

describe('vitrine SORAHNEX (B3)', () => {
  it('présente le hero et un lien d’évitement accessible au clavier', async () => {
    render(<App />);
    const h1 = await screen.findByRole('heading', { level: 1 });
    /*
     * Refonte immersive : le titre du hero change, l'exigence ne change pas.
     * Le `h1` reste un vrai titre présent dans le HTML au premier rendu — c'est
     * ce que protège ce test, et c'est ce dont dépend le LCP.
     */
    expect(h1.textContent).toContain('Vos vidéos');
    expect(h1.textContent).toContain('Votre croissance');
    const skip = screen.getByRole('link', { name: /Aller au contenu/i });
    expect(skip.getAttribute('href')).toBe('#contenu');
  });

  it('présente les deux univers et leurs appels à l’action', async () => {
    render(<App />);
    await screen.findByRole('heading', { level: 1 });
    // Chaque espace est nommé dans la vitrine, et chaque carte porte le CTA
    // unique qui mène à la création de compte.
    expect(screen.getAllByText('Studio').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Grow').length).toBeGreaterThan(0);
    const ctas = screen.getAllByRole('link', { name: /Créer ma première vidéo/i });
    expect(ctas.length).toBeGreaterThanOrEqual(2);
    expect(ctas.every((lien) => lien.getAttribute('href') === '/inscription')).toBe(true);
  });

  it('expose les sections réelles de la vitrine', async () => {
    render(<App />);
    await screen.findByRole('heading', { level: 1 });
    /*
     * Refonte immersive (2026-12-31) : la narration tient en six temps —
     * hero plein écran, Studio, Grow, complémentarité, bénéfices, puis
     * questions fréquentes et appel à l'action final. Chaque section est
     * réellement rendue, avec son visuel et son entrée vers l'inscription.
     */
    expect(document.getElementById('contenu')).toBeTruthy();
    for (const id of ['studio', 'business', 'ensemble', 'benefices', 'faq', 'contact']) {
      expect(document.getElementById(id), `section #${id} absente`).toBeTruthy();
    }
    expect(screen.getByRole('heading', { name: /De votre produit à sa publicité/ })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Votre entreprise, pilotée chaque jour/ })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Studio crée\. Grow pilote/ })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Vérifiable dès le premier usage/ })).toBeTruthy();
    // Les six visuels de la landing sont rendus, avec un alt descriptif.
    for (const src of ['hero-immersif', 'studio-tournage', 'produit-publicite', 'grow-pilotage', 'grow-agent', 'vision-afrique']) {
      const img = document.querySelector(`img[src$="/landing/visuels/${src}.webp"]`);
      expect(img, `${src} absent de la vitrine`).toBeTruthy();
      expect((img?.getAttribute('alt') ?? '').length).toBeGreaterThan(40);
    }
    // Chaque espace porte son entrée vers la création de compte.
    for (const id of ['studio', 'business', 'ensemble']) {
      const section = document.getElementById(id);
      const entrees = [...(section?.querySelectorAll('a') ?? [])]
        .filter((a) => a.getAttribute('href') === '/inscription');
      expect(entrees.length, `#${id} sans entrée vers l’inscription`).toBeGreaterThanOrEqual(1);
    }
  });

  it('n’affiche aucune offre fictive (pas de Tarifs, formule, prix ni mois)', async () => {
    render(<App />);
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByText('Tarifs')).toBeNull();
    expect(screen.queryByText('Découverte')).toBeNull();
    expect(screen.queryByText('9 crédits offerts')).toBeNull();
    expect(screen.queryByText(/mois/)).toBeNull();
  });

  it('garde un appel à l’action unique jusqu’au bas de la page', async () => {
    render(<App />);
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByRole('heading', { name: /Passez de l’idée à l’action/ })).toBeTruthy();
    const ctas = screen.getAllByRole('link', { name: /Créer ma première vidéo/i });
    expect(ctas.length).toBeGreaterThanOrEqual(3);
    expect(ctas.every((lien) => lien.getAttribute('href') === '/inscription')).toBe(true);
  });

  it('garde les actions de connexion visibles sur la barre de navigation', async () => {
    render(<App />);
    await screen.findByRole('heading', { level: 1 });
    const connexions = screen.getAllByRole('link', { name: /Connexion/i });
    expect(connexions.length).toBeGreaterThanOrEqual(1);
    /*
     * L'action principale de la barre n'est plus « Commencer » mais le CTA
     * unique de la mission. Ce qui compte, et qui est vérifié ici : une action
     * mène à la création de compte, et elle est accessible par son nom.
     */
    const creer = within(document.body).getAllByRole('link', { name: /Créer ma première vidéo/i });
    expect(creer.length).toBeGreaterThanOrEqual(1);
    expect(creer.some((lien) => lien.getAttribute('href') === '/inscription')).toBe(true);
  });
});
