// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ToastProvider } from '../src/context/ToastContext';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  saveIdentity: vi.fn(),
  setPublished: vi.fn(),
  saveProduct: vi.fn(),
  deleteProduct: vi.fn(),
  listOrders: vi.fn(),
  getOrder: vi.fn(),
  setOrderStatus: vi.fn(),
}));

vi.mock('../src/business/storefront/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/business/storefront/api')>();
  return {
    ...actual,
    storefrontOwner: {
      get: api.get,
      saveIdentity: api.saveIdentity,
      setPublished: api.setPublished,
      saveProduct: api.saveProduct,
      deleteProduct: api.deleteProduct,
      listOrders: api.listOrders,
      getOrder: api.getOrder,
      setOrderStatus: api.setOrderStatus,
    },
  };
});

import StorefrontWorkspace from '../src/business/storefront/StorefrontWorkspace';

const WS = '11111111-1111-4111-8111-111111111111';

const STORE = {
  id: 'store-1',
  slug: 'atelier-sorahnex',
  name: 'Atelier SORAHNEX',
  headline: 'Atelier SORAHNEX',
  description: 'Savons naturels',
  logoPath: null,
  bannerPath: null,
  contactEmail: 'contact@atelier-sorahnex.fr',
  contactPhone: '+223 76 00 00 00',
  colors: { primary: '#8b2bff' },
  presentation: { currency: 'XOF' },
  published: false,
  publishedAt: null,
};

const ORDER = {
  id: 'order-1',
  number: 'CMD-2026-000001',
  status: 'nouvelle',
  customerName: 'Fatou Diarra',
  customerEmail: '',
  customerPhone: '+223 76 55 44 33',
  customerAddress: '',
  customerNote: '',
  total: 3_000,
  currency: 'XOF',
  items: [{ productId: 'pr-1', name: 'Savon', quantity: 2, unitPrice: 1_500, subtotal: 3_000 }],
  lineCount: 1,
  createdVia: 'public_checkout',
  createdAt: '2026-12-25T08:00:00.000Z',
  updatedAt: '2026-12-25T08:00:00.000Z',
};

function wrap(node: ReactNode) {
  return render(<ToastProvider>{node}</ToastProvider>);
}

function seed(published = false) {
  api.get.mockResolvedValue({
    storefront: { ...STORE, published, publishedAt: published ? '2026-12-01T00:00:00.000Z' : null },
    products: [],
    orderCount: 1,
    newOrders: published ? 1 : 0,
  });
  api.listOrders.mockResolvedValue({ orders: [{ ...ORDER }] });
  api.getOrder.mockResolvedValue({ order: { ...ORDER }, history: [{ id: 'h-1', status: 'nouvelle', note: null, createdAt: '2026-12-25T08:00:00.000Z' }] });
  api.setPublished.mockImplementation(async (_workspaceId: string, published: boolean) => ({ published, publishedAt: published ? '2026-12-25T09:00:00.000Z' : STORE.publishedAt }));
  api.setOrderStatus.mockImplementation(async (_ws: string, orderId: string, status: string, _note: string | null) => ({
    order: { ...ORDER, id: orderId, status, updatedAt: '2026-12-25T10:00:00.000Z' },
  }));
  api.saveIdentity.mockImplementation(async (_ws: string, data: Record<string, unknown>) => ({
    storefront: { ...STORE, ...(data as object), published: false } as typeof STORE,
  }));
  api.saveProduct.mockImplementation(async () => ({ product: { id: 'pr-new', name: 'Nouveau produit', description: '', price: null, category: '', images: [], status: 'visible', availability: 'available' } }));
  api.deleteProduct.mockResolvedValue({ deleted: true });
}

beforeEach(() => {
  [api.get, api.saveIdentity, api.setPublished, api.saveProduct, api.deleteProduct, api.listOrders, api.getOrder, api.setOrderStatus].forEach((fn) => fn.mockReset());
  seed(false);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async () => {}) }, configurable: true });
});

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('Vitrine owner — publication', () => {
  it('refuse de copier le lien tant que la vitrine n’est pas publiée', async () => {
    wrap(<StorefrontWorkspace workspaceId={WS} workspaceName="Atelier SORAHNEX" onOpenContact={() => {}} />);
    await screen.findByTestId('storefront-workspace');

    // Le bouton est désactivé tant que la vitrine n’est pas publiée.
    const boutonCopier = screen.getByRole('button', { name: 'Copier le lien' });
    expect(boutonCopier).toHaveProperty('disabled', true);
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
  });

  it('publie puis copie le lien public stable', async () => {
    wrap(<StorefrontWorkspace workspaceId={WS} workspaceName="Atelier SORAHNEX" onOpenContact={() => {}} />);
    await screen.findByTestId('storefront-workspace');

    fireEvent.click(screen.getByRole('button', { name: /Publier/ }));
    await waitFor(() => expect(api.setPublished).toHaveBeenCalledWith(WS, true));
    await screen.findByRole('button', { name: /Dépublier/ });

    // Le lien copié est celui de la vitrine publique, sans fragment.
    fireEvent.click(screen.getByRole('button', { name: 'Copier le lien' }));
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1));
    const lien = (navigator.clipboard.writeText as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(lien).toMatch(/\/boutique\/atelier-sorahnex$/);
    expect(lien).not.toContain('#');
  });

  it('désactive la prévisualisation tant que la vitrine est en brouillon', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    wrap(<StorefrontWorkspace workspaceId={WS} workspaceName="Atelier SORAHNEX" onOpenContact={() => {}} />);
    await screen.findByTestId('storefront-workspace');
    // Le bouton est désactivé tant que la vitrine n’est pas publiée.
    const boutonPrev = screen.getByRole('button', { name: 'Prévisualiser' });
    expect(boutonPrev).toHaveProperty('disabled', true);
    fireEvent.click(boutonPrev);
    expect(open).not.toHaveBeenCalled();
  });

  it('la dépublication coupe le lien publié', async () => {
    seed(true);
    wrap(<StorefrontWorkspace workspaceId={WS} workspaceName="Atelier SORAHNEX" onOpenContact={() => {}} />);
    await screen.findByRole('button', { name: /Dépublier/ });

    fireEvent.click(screen.getByRole('button', { name: /Dépublier/ }));
    await waitFor(() => expect(api.setPublished).toHaveBeenCalledWith(WS, false));
    await screen.findByRole('button', { name: /^Publier$/ });
  });
});

describe('Vitrine owner — commandes', () => {
  it('liste les commandes et en montre le détail', async () => {
    wrap(<StorefrontWorkspace workspaceId={WS} workspaceName="Atelier SORAHNEX" onOpenContact={() => {}} />);
    await screen.findByTestId('storefront-workspace');

    fireEvent.click(screen.getByRole('button', { name: /Commandes/ }));
    expect(await screen.findByText('#CMD-2026-000001')).toBeTruthy();

    fireEvent.click(screen.getByText('#CMD-2026-000001'));
    await screen.findByText('Fatou Diarra');
    expect(api.getOrder).toHaveBeenCalledWith(WS, 'order-1');
  });

  it('avance le statut d’une commande et rafraîchit la liste', async () => {
    wrap(<StorefrontWorkspace workspaceId={WS} workspaceName="Atelier SORAHNEX" onOpenContact={() => {}} />);
    await screen.findByTestId('storefront-workspace');

    fireEvent.click(screen.getByRole('button', { name: /Commandes/ }));
    fireEvent.click(await screen.findByText('#CMD-2026-000001'));
    await screen.findByText('Fatou Diarra');

    fireEvent.click(await screen.findByRole('button', { name: /Passer à « Confirmée »/ }));
    await waitFor(() => expect(api.setOrderStatus).toHaveBeenCalledWith(WS, 'order-1', 'confirmee', null));
    await waitFor(() => expect(screen.getByTestId('storefront-orders')).toBeTruthy());
  });
});

describe('Vitrine owner — devise invalide refusée avant envoi', () => {
  it('refuse une devise hors de l’énumération et ne contacte pas la base', async () => {
    wrap(<StorefrontWorkspace workspaceId={WS} workspaceName="Atelier SORAHNEX" onOpenContact={() => {}} />);
    await screen.findByTestId('storefront-workspace');

    fireEvent.click(screen.getByRole('button', { name: /Modifier l’identité/ }));
    const devise = await screen.findByLabelText(/Devise/);
    fireEvent.change(devise, { target: { value: 'FRF' } });
    fireEvent.click(screen.getByRole('button', { name: /Enregistrer/ }));

    await screen.findByText(/Devise non supportée/);
    expect(api.saveIdentity).not.toHaveBeenCalled();
  });
});

describe('Vitrine owner — catalogue vide', () => {
  it('propose de créer la boutique quand aucune identité n’existe', async () => {
    api.get.mockResolvedValue({ storefront: null, products: [], orderCount: 0, newOrders: 0 });
    api.listOrders.mockResolvedValue({ orders: [] });
    wrap(<StorefrontWorkspace workspaceId={WS} workspaceName="Atelier SORAHNEX" onOpenContact={() => {}} />);
    expect(await screen.findByText('Créer la boutique')).toBeTruthy();
  });
});
