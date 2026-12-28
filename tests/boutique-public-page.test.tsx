// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  createOrder: vi.fn(),
}));

vi.mock('../src/business/storefront/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/business/storefront/api')>();
  return {
    ...actual,
    storefrontPublic: {
      get: api.get,
      createOrder: api.createOrder,
    },
  };
});

import BoutiquePublic from '../src/pages/BoutiquePublic';

const VIEW = {
  store: {
    name: 'Atelier SORAHNEX',
    headline: 'Savonnerie artisanale',
    description: 'Découvrez notre gamme de produits naturels.',
    logoPath: null,
    bannerPath: null,
    contactEmail: 'contact@atelier-sorahnex.fr',
    contactPhone: '+223 76 12 34 56',
    colors: { primary: '#8b2bff' },
    presentation: { currency: 'XOF' },
    publishedAt: '2026-12-01T00:00:00.000Z',
    categories: ['Savons'],
    productCount: 2,
  },
  products: [
    { id: 'pr-1', name: 'Savon karité', description: 'Savon artisanal', price: 1_500, category: 'Savons', images: [], availability: 'available' },
    { id: 'pr-2', name: 'Service privé', description: 'Sur demande', price: null, category: 'Services', images: [], availability: 'available' },
    { id: 'pr-3', name: 'Crème bobo', description: 'En rupture', price: 4_000, category: 'Savons', images: [], availability: 'unavailable' },
  ],
};

function renderBoutique() {
  return render(
    <MemoryRouter initialEntries={['/boutique/atelier-sorahnex']}>
      <Routes>
        <Route path="/boutique/:slug" element={<BoutiquePublic />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  api.get.mockReset();
  api.createOrder.mockReset();
  api.get.mockResolvedValue(structuredClone(VIEW));
  api.createOrder.mockResolvedValue({ number: 'CMD-2026-000001', total: 3_000, currency: 'XOF', status: 'nouvelle', createdAt: '2026-12-25T00:00:00.000Z' });
});

afterEach(() => cleanup());

describe('Page publique de la boutique', () => {
  it('affiche l’identité publique et les produits, sans rien d’autre', async () => {
    renderBoutique();
    expect(await screen.findByText('Savonnerie artisanale')).toBeTruthy();
    expect(screen.getByText('Atelier SORAHNEX')).toBeTruthy();
    expect(screen.getByText('Savon karité')).toBeTruthy();
    expect(screen.getByText('Service privé')).toBeTruthy();
    expect(screen.getByText('Crème bobo')).toBeTruthy();
    // L’email et le téléphone de la boutique, pas le numéro interne.
    expect(screen.getByRole('link', { name: /contact@atelier-sorahnex\.fr/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /\+223 76 12 34 56/ })).toBeTruthy();
    // Les produits non commandables n’ont pas de bouton « Ajouter ».
    expect(screen.getAllByRole('button', { name: /Ajouter/ })).toHaveLength(1);
  });

  it('définit le titre de la page', async () => {
    renderBoutique();
    await screen.findByText('Savonnerie artisanale');
    await waitFor(() => expect(document.title).toContain('Savonnerie artisanale'));
  });

  it('affiche « Boutique introuvable » pour une boutique absente ou dépubliée', async () => {
    api.get.mockRejectedValue(Object.assign(new Error('not found'), { code: 'NOT_FOUND' }));
    renderBoutique();
    expect(await screen.findByText(/Boutique introuvable/i)).toBeTruthy();
  });

  it('affiche un état « indisponible » pour une panne, distinct du 404', async () => {
    api.get.mockRejectedValue(Object.assign(new Error('unreachable'), { code: 'STOREFRONT_UNREACHABLE' }));
    renderBoutique();
    expect(await screen.findByText(/Boutique indisponible/i)).toBeTruthy();
  });

  it('transmet la commande avec produit + quantité, sans aucun prix client', async () => {
    renderBoutique();
    await screen.findByText('Savon karité');

    // Ajouter un produit → ouvrir la commande → augmenter → remplir le nom.
    fireEvent.click(screen.getByRole('button', { name: /Ajouter/ }));
    fireEvent.click(screen.getByRole('button', { name: /1 article/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Augmenter' }));
    const nom = await screen.findByLabelText('Nom complet');
    fireEvent.change(nom, { target: { value: 'Awa Traoré' } });
    fireEvent.click(screen.getByRole('button', { name: /Envoyer la commande/ }));

    await waitFor(() => expect(api.createOrder).toHaveBeenCalledTimes(1));
    const [, , lines, idempotencyKey] = api.createOrder.mock.calls[0];
    expect(lines).toEqual([{ productId: 'pr-1', quantity: 2 }]);
    // Le prix n’est JAMAIS envoyé par le client.
    expect(lines[0]).not.toHaveProperty('price');
    expect(lines[0]).not.toHaveProperty('total');
    // Clé d’idempotence transmise : l’identifiant est réutilisé pour les
    // rejeux du même panier (déduplication serveur).
    expect(idempotencyKey).toMatch(/^[A-Za-z0-9-]{8,64}$/);

    // Confirmation avec le numéro renvoyé par le serveur.
    await screen.findByText('CMD-2026-000001');
  });

  it('refuse de transmettre une commande sans nom', async () => {
    renderBoutique();
    await screen.findByText('Savon karité');
    fireEvent.click(screen.getByRole('button', { name: /Ajouter/ }));
    fireEvent.click(screen.getByRole('button', { name: /1 article/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Envoyer la commande/ }));
    await screen.findByText(/Indiquez votre nom/);
    expect(api.createOrder).not.toHaveBeenCalled();
  });

  it('affiche l’erreur serveur sans masquer le formulaire', async () => {
    renderBoutique();
    await screen.findByText('Savon karité');
    fireEvent.click(screen.getByRole('button', { name: /Ajouter/ }));
    fireEvent.click(screen.getByRole('button', { name: /1 article/ }));
    const nom = await screen.findByLabelText('Nom complet');
    fireEvent.change(nom, { target: { value: 'Fatou Diaby' } });
    api.createOrder.mockRejectedValue(Object.assign(new Error('Produit indisponible (rupture).'), { code: 'PRODUCT_UNAVAILABLE' }));
    fireEvent.click(screen.getByRole('button', { name: /Envoyer la commande/ }));
    await screen.findByText(/Produit indisponible/);
    expect(screen.queryByText('CMD-2026-000001')).toBeNull();
  });
});
