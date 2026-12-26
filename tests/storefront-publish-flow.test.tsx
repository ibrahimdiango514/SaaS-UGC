// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ToastProvider } from '../src/context/ToastContext';
import type { BusinessModuleRecord } from '../src/business/api';

const api = vi.hoisted(() => ({
  listModuleRecords: vi.fn(),
  createModuleRecord: vi.fn(),
  updateModuleRecord: vi.fn(),
  deleteModuleRecord: vi.fn(),
}));

vi.mock('../src/business/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/business/api')>();
  return { ...actual, businessGrowApi: { ...actual.businessGrowApi, ...api } };
});

import StorefrontWorkspace from '../src/business/storefront/StorefrontWorkspace';

function record(id: string, category: string, data: Record<string, unknown>): BusinessModuleRecord {
  return { id, category, data, created_at: '2026-10-01T00:00:00.000Z', updated_at: '2026-11-20T00:00:00.000Z' };
}

const store: Record<string, BusinessModuleRecord[]> = {
  bg_module_storefront_settings: [
    record('set1', 'bg_module_storefront_settings', {
      slug: 'atelier-sorahnex', headline: 'Atelier SORAHNEX', description: 'Savons naturels',
      contactEmail: 'contact@atelier.fr', contactPhone: '+223 76 00 00 00', published: false, visibleProductIds: [],
    }),
  ],
  bg_module_storefront_requests: [],
  bg_module_catalog_products: [
    record('pr1', 'bg_module_catalog_products', { name: 'Savon', kind: 'produit', price: 1_500, active: true, unit: 'pièce' }),
    record('pr2', 'bg_module_catalog_products', { name: 'Conseil', kind: 'service', price: 25_000, active: true }),
  ],
  bg_module_crm_contacts: [],
  bg_module_sales_orders: [],
};

const setSettings = (patch: Record<string, unknown>) => {
  store.bg_module_storefront_settings = store.bg_module_storefront_settings.map((r) => ({ ...r, data: { ...r.data, ...patch } }));
};

const clipboard = { writeText: vi.fn(async (_text: string) => {}) };

function wrap(node: ReactNode) {
  return render(<ToastProvider>{node}</ToastProvider>);
}

beforeEach(() => {
  setSettings({ published: false });
  store.bg_module_storefront_requests = [];
  store.bg_module_catalog_products = [
    record('pr1', 'bg_module_catalog_products', { name: 'Savon', kind: 'produit', price: 1_500, active: true, unit: 'pièce' }),
    record('pr2', 'bg_module_catalog_products', { name: 'Conseil', kind: 'service', price: 25_000, active: true }),
  ];
  api.listModuleRecords.mockImplementation(async (category: string) => ({ records: store[category] ?? [] }));
  api.createModuleRecord.mockResolvedValue({ recordId: 'new-id' });
  api.updateModuleRecord.mockImplementation(async (category: string, id: string, data: Record<string, unknown>) => {
    store[category] = (store[category] ?? []).map((r) => (r.id === id ? { ...r, data: { ...r.data, ...data } } : r));
    return { updated: true };
  });
  api.deleteModuleRecord.mockResolvedValue({ deleted: true });
  Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe('Vitrine — publication et partage public', () => {
  it('refuse de copier un lien avant la publication', async () => {
    wrap(<StorefrontWorkspace workspaceId="w1" workspaceName="Atelier SORAHNEX" onOpenContact={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Copier le lien' }));
    await screen.findByText(/Publiez d’abord/);
    expect(clipboard.writeText).not.toHaveBeenCalled();
  });

  it('publie la vitrine et bascule le bouton', async () => {
    wrap(<StorefrontWorkspace workspaceId="w1" workspaceName="Atelier SORAHNEX" onOpenContact={() => {}} />);
    const publier = await screen.findByRole('button', { name: /Publier/ });
    fireEvent.click(publier);
    await waitFor(() => expect(api.updateModuleRecord).toHaveBeenCalledWith(
      'bg_module_storefront_settings', 'set1', expect.objectContaining({ published: true }), 'w1',
    ));
    await screen.findByRole('button', { name: /Dépublier/ });
  });

  it('copie un lien public réel une fois publiée', async () => {
    wrap(<StorefrontWorkspace workspaceId="w1" workspaceName="Atelier SORAHNEX" onOpenContact={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /Publier/ }));
    await screen.findByRole('button', { name: /Dépublier/ });
    expect(store.bg_module_storefront_settings[0].data.published).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Copier le lien' }));
    await waitFor(() => expect(clipboard.writeText).toHaveBeenCalledTimes(1));
    const lien = clipboard.writeText.mock.calls[0][0];
    expect(lien).toMatch(/^https?:\/\/.*\/boutique\/atelier-sorahnex#/);
    // Le lien ne porte que la vitrine publiée — pas le brouillon des produits masqués.
    const fragment = lien.split('#')[1];
    const binaire = atob(fragment.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((fragment.replace(/-/g, '+').replace(/_/g, '/').length + 3) % 4));
    const charge = JSON.parse(new TextDecoder().decode(Uint8Array.from(binaire, (c) => c.charCodeAt(0))));
    expect(charge.v).toBe(1);
    expect(charge.w).toBe('Atelier SORAHNEX');
  });

  it('refuse de prévisualiser une vitrine non publiée', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    wrap(<StorefrontWorkspace workspaceId="w1" workspaceName="Atelier SORAHNEX" onOpenContact={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Prévisualiser' }));
    await screen.findByText(/Publiez d’abord/);
    expect(open).not.toHaveBeenCalled();
  });

  it('ouvre la prévisualisation une fois publiée', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    wrap(<StorefrontWorkspace workspaceId="w1" workspaceName="Atelier SORAHNEX" onOpenContact={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /Publier/ }));
    await screen.findByRole('button', { name: /Dépublier/ });
    fireEvent.click(screen.getByRole('button', { name: 'Prévisualiser' }));
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    expect(open.mock.calls[0][0]).toContain('/boutique/atelier-sorahnex#');
  });
});
