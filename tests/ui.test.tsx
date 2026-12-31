// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Plan } from '../src/lib/types';

const plans: Plan[] = [
  {
    plan_key: 'free', display_name: 'Découverte', tagline: 'Pour découvrir SORAHNEX Studio',
    monthly_price_minor: 0, currency: 'XOF', monthly_credits: 9, max_projects: 2,
    max_scripts_per_month: 5, max_prompts_per_month: 5, max_videos_per_month: 1,
    max_avatars: 1, features: ['9 crédits offerts', '1 vidéo / mois'], active: true, sort_order: 0,
  },
  {
    plan_key: 'studio', display_name: 'Studio', tagline: 'Pour les créateurs réguliers',
    monthly_price_minor: 150000000, currency: 'XOF', monthly_credits: 120, max_projects: 15,
    max_scripts_per_month: 80, max_prompts_per_month: 60, max_videos_per_month: 20,
    max_avatars: 5, features: ['120 crédits / mois', '20 vidéos / mois'], active: true, sort_order: 1,
  },
];

// Only the plan catalog is replaced: every other API export stays real, so the
// production wiring (AuthProvider, Router, ErrorBoundary) is exercised as-is.
vi.mock('../src/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/api')>();
  return { ...actual, listPlans: async () => plans };
});

import App from '../src/App';

beforeEach(() => { window.history.pushState({}, '', '/'); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('parcours public', () => {
  it('affiche la page d’accueil en français, sans abonnements non commercialisés', async () => {
    render(<App />);
    // Refonte immersive : le titre change, l'exigence reste « un vrai h1 en
    // français, présent au premier rendu ».
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Vos vidéos');
    // Refonte immersive (2026-12-31) : la section « problème » a disparu au
    // profit d'une narration directe — Studio, Grow, ensemble, bénéfices.
    expect(screen.getByText('Bénéfices concrets')).toBeTruthy();
    // Les deux espaces sont présentés clairement. Le nom de chaque espace
    // apparaît à plusieurs endroits de la vitrine (aperçu, cartes, pastilles) :
    // on exige sa présence, pas une occurrence unique.
    expect(screen.getAllByText('Studio').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Grow').length).toBeGreaterThan(0);
    // Le parcours produit de Studio, raconté dès la section dédiée
    // (titre animé mot à mot : on cherche le titre complet par son rôle).
    expect(screen.getByRole('heading', { name: /De votre produit à sa publicité/ })).toBeTruthy();
    // Aucune offre fictive : le système commercial d’abonnements n’est pas
    // encore lancé → pas de section Tarifs, pas de cartes de formules, pas de
    // prix ni de bouton d’achat sur la page d’accueil.
    expect(screen.queryByText('Tarifs')).toBeNull();
    expect(screen.queryByText('Découverte')).toBeNull();
    expect(screen.queryByText(/mois/)).toBeNull();
  });

  it('navigue vers l’inscription et affiche le formulaire complet', async () => {
    render(<App />);
    /*
     * L'action de la vitrine est désormais le CTA unique de la mission. Ce qui
     * est vérifié ici ne change pas : un lien visible mène au formulaire
     * d'inscription, et ce formulaire fonctionne.
     */
    fireEvent.click(screen.getAllByRole('link', { name: /Créer ma première vidéo/ })[0]);
    await waitFor(() => expect(window.location.pathname).toBe('/inscription'));
    await waitFor(
      () => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Un seul compte. Deux espaces distincts.'),
      { timeout: 5000 },
    );
    // Formulaire unique : identité, accès sécurisé et confirmation sur un écran.
    expect(screen.getByLabelText('Nom complet')).toBeTruthy();
    expect(screen.getByLabelText('Adresse e-mail')).toBeTruthy();
    expect(screen.getByLabelText('Mot de passe')).toBeTruthy();
    expect(screen.getByLabelText('Confirmer le mot de passe')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Créer mon compte/i })).toBeTruthy();
  });

  it('valide les champs obligatoires de la connexion', async () => {
    window.history.pushState({}, '', '/connexion');
    render(<App />);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Reprenez là où vous vous êtes arrêté.'));
    fireEvent.click(screen.getByRole('button', { name: /Se connecter/i }));
    await waitFor(() => expect(screen.getByText(/Renseignez votre e-mail/)).toBeTruthy());
  });

  it('protège l’espace /app et redirige vers la connexion', async () => {
    window.history.pushState({}, '', '/app');
    render(<App />);
    await waitFor(() => expect(window.location.pathname).toBe('/connexion'));
  });

  it('affiche une page 404 pour une route inconnue', async () => {
    window.history.pushState({}, '', '/route-inexistante');
    render(<App />);
    expect(screen.getByText('Page introuvable')).toBeTruthy();
  });

  it('affiche la politique de confidentialité', async () => {
    window.history.pushState({}, '', '/confidentialite');
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Politique de confidentialité');
    expect(screen.getByText('Données collectées')).toBeTruthy();
  });
});
