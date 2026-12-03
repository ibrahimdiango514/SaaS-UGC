// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { UniversalCatalogBrowser } from '../src/pages/admin/UniversalCatalogBrowser';
import { getUniversalAdminModelDetail, getUniversalAdminModels, getUniversalCatalogSummary, type UniversalAdminModel } from '../src/lib/api';
import { ACTION_TEXT, actionKeyOf, explainBlockers, priceLabel, quoteLabel } from '../src/pages/admin/universalAdminActions';

vi.mock('../src/lib/api', () => ({
  universalRuntime: vi.fn(async () => ({ config: null, plans: ['pro'], limits: { enabled: false, daily_usd: 0 }, assessment: { operational: false, blockers: ['PAID_VALIDATION_PENDING'] } })),
  getUniversalAdminModelDetail: vi.fn(),
  getUniversalAdminModels: vi.fn(),
  getUniversalCatalogSummary: vi.fn(),
}));
vi.mock('../src/pages/admin/UniversalIntegrationProgress', () => ({ UniversalIntegrationProgress: () => null }));

const base = {
  provider_key: 'muapi', public_catalog_present: true, account_access: 'unverified',
  integration_status: 'catalog_only', studio_enabled: false, adapter_key: null,
  detail_status: 'ok', detail_http_status: 200,
};

afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe('administration — état d’action par ligne', () => {
  it('suit l’état renvoyé par le serveur, sans inventer de prix', () => {
    expect(actionKeyOf({ cost_usd: 0.4, action_key: 'devis' })).toBe('devis');
    expect(actionKeyOf({ cost_usd: 0.4, quoted_amount_usd: 0.42 })).toBe('real_test');
    expect(actionKeyOf({ cost_usd: 0.4, quoted_amount_usd: 0.42, tested: true })).toBe('activate');
    expect(actionKeyOf({ cost_usd: null })).toBe('price_unpublished');
    expect(actionKeyOf({ cost_usd: 3, coming_soon: true })).toBe('coming_soon');
    expect(actionKeyOf({ cost_usd: 1, action_key: 'inconnu' })).toBe('devis');
  });

  it('affiche « non publié » plutôt qu’un vide ambigu', () => {
    expect(priceLabel(null)).toBe('non publié');
    expect(priceLabel('2.5000')).toBe('2.5000 USD');
    expect(quoteLabel(null)).toBe('aucun devis');
    expect(quoteLabel(0.42)).toBe('0.4200 USD');
  });

  it('traduit les motifs serveur avec ce qu’il faut faire', () => {
    const motifs = explainBlockers(['REAL_TEST_PENDING', 'ENDPOINT_CONFLICT', 'CODE_INCONNU', 42]);
    expect(motifs.map((m) => m.code)).toEqual(['REAL_TEST_PENDING', 'ENDPOINT_CONFLICT', 'CODE_INCONNU']);
    expect(motifs[0].todo).toMatch(/test réel/i);
    expect(motifs[2].todo).toMatch(/à qualifier/i);
    expect(explainBlockers(null)).toEqual([]);
  });

  it('n’affiche aucune ligne sans action ni explication', async () => {
    const items: UniversalAdminModel[] = [
      { ...base, provider_model_id: 'a-prix-non-publie', display_name: 'A', category: 'Text to Image', cost_usd: null, action_key: 'price_unpublished' },
      { ...base, provider_model_id: 'b-devis', display_name: 'B', category: 'Text to Video', cost_usd: 0.6, dynamic_pricing: true, action_key: 'devis', blockers: ['REAL_TEST_PENDING'] },
      { ...base, provider_model_id: 'c-test', display_name: 'C', category: 'Image to Video', cost_usd: 2.5, quoted_amount_usd: 2.6, action_key: 'real_test' },
      { ...base, provider_model_id: 'd-activer', display_name: 'D', category: 'Video to Video', cost_usd: 1, quoted_amount_usd: 1.1, tested: true, action_key: 'activate' },
    ];
    vi.mocked(getUniversalCatalogSummary).mockResolvedValue({ models: 878, details_ok: 878, detail_errors: 0, enabled: 0, last_sync: null, categories: { 'Text to Video': 124 } });
    vi.mocked(getUniversalAdminModels).mockResolvedValue({ total: 878, items, next_cursor: null });
    render(<UniversalCatalogBrowser />);
    await screen.findByText(/tarif dynamique/);
    expect(screen.getAllByText(ACTION_TEXT.price_unpublished.button).length).toBeGreaterThan(0);
    expect(screen.getAllByText(ACTION_TEXT.devis.button).length).toBeGreaterThan(0);
    expect(screen.getAllByText(ACTION_TEXT.real_test.button).length).toBeGreaterThan(0);
    expect(screen.getAllByText(ACTION_TEXT.activate.button).length).toBeGreaterThan(0);
    expect(screen.getByText(/Aucun prix n’est renvoyé par le fournisseur/)).toBeTruthy();
    expect(screen.getByText('1 motif(s)')).toBeTruthy();
    expect(screen.getByText(/Test réel jamais exécuté/)).toBeTruthy();
    expect(vi.mocked(getUniversalAdminModelDetail)).not.toHaveBeenCalled();
  });
});
