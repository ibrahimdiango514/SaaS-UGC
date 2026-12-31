// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import CommercialCatalog from '../src/pages/admin/CommercialCatalog';
import {
  adminCatalogBulk, adminCatalogList,
  type AdminCatalogItem, type AdminCatalogResponse,
} from '../src/lib/api';

/**
 * Administration — catalogue commercial Studio (parcours reproductible).
 *
 * Rend le vrai composant avec une réponse d'API figée couvrant les quatre
 * états réels du catalogue au 30 déc. 2026 : opérationnel vérifié, prêt
 * techniquement en attente de validation réelle, bloqué avec motif, et non
 * tarifé. Aucun réseau, aucune génération : le composant doit présenter le
 * statut précis sans jamais déclarer « opérationnel » un modèle non vérifié.
 */
vi.mock('../src/lib/api', () => ({
  adminCatalogList: vi.fn(),
  adminCatalogSave: vi.fn(async () => ({ saved: true })),
  adminCatalogBulk: vi.fn(async () => ({ saved: 0, skipped: 0 })),
  adminCatalogHistory: vi.fn(async () => ({ history: [] })),
  adminRefreshCatalog: vi.fn(async () => ({})),
  adminRefreshDetails: vi.fn(async () => ({})),
  adminRefreshIntegrations: vi.fn(async () => ({})),
  adminRefreshRuntime: vi.fn(async () => ({})),
  adminCatalogAutoselect: vi.fn(async () => ({})),
}));
vi.mock('../src/context/ToastContext', () => ({
  useToast: () => ({ success: () => {}, error: () => {}, warning: () => {} }),
}));

const base: AdminCatalogItem = {
  provider_model_id: 'modele-x', display_name: 'Modèle X', provider_name: 'MuAPI',
  provider_category: 'Text to Video', category_key: 'video-generation', tier: 'standard',
  visibility: 'draft', description: null, priced: true, verified: false, enabled: true,
  integration_prepared: true, api_available: true, technical_available: true,
  pricing_available: true, configured: true, operational: false, ready_runtime: true,
  availability_state: 'configured', generation_tested: false,
  integration_status: 'integration_prepared',
  integration_blockers: ['CONSTRAINT_REVIEW_REQUIRED', 'REAL_TEST_PENDING'],
  capabilities: {
    image_input: false, video_input: false, audio_input: false, text_input: true,
    durations: [5, 10], resolutions: ['480p', '720p'], parameters: 4,
    required_parameters: ['prompt'],
  },
  credits: 1, credits_from: 9, extendable: false,
  output_kind: 'video', billing: 'metered', max_cost_usd: 0.72, margin_target: 0.5,
};

const response: AdminCatalogResponse = {
  items: [
    { ...base, provider_model_id: 'pret-technique', display_name: 'Seedance Rapide' },
    {
      ...base, provider_model_id: 'operationnel-verifie', display_name: 'Modèle Validé',
      operational: true, verified: true, generation_tested: true, visibility: 'published',
      integration_blockers: [],
      capabilities: { ...base.capabilities!, image_input: true, durations: [4], resolutions: null },
    },
    {
      ...base, provider_model_id: 'bloque-contrat', display_name: 'Modèle Bloqué',
      operational: false, ready_runtime: false, integration_prepared: false,
      technical_available: false, pricing_available: false, configured: false,
      integration_status: 'blocked',
      integration_blockers: ['RESPONSE_CONTRACT_UNSUPPORTED', 'CONSTRAINT_REVIEW_REQUIRED', 'REAL_TEST_PENDING'],
      capabilities: null, credits_from: null,
    },
    {
      ...base, provider_model_id: 'non-tarife', display_name: 'Watermark Sans Prix',
      operational: false, ready_runtime: false, priced: false, pricing_available: false,
      configured: false, credits: null, credits_from: null, max_cost_usd: null,
      category_key: 'image-generation', provider_category: 'Image to Image',
      capabilities: { image_input: true, video_input: false, audio_input: false, text_input: false, durations: null, resolutions: null, parameters: 2, required_parameters: ['image'] },
    },
  ],
  counts: {
    draft: 4, listed: 0, published: 1, hidden: 0, operational: 1, priced: 3, total: 999,
    technical_ready: 943, pricing_available: 940, available: 999, configured: 940,
    discovered: 0, unavailable: 0, pricing_unavailable: 3, configuration_error: 0,
    generation_tested: 1,
  },
  pricing: { margin_target: 0.5, usd_to_xof: 620, credit_value_xof: 100, processing_cost_usd: 0, updated_at: '2026-12-30T00:00:00Z' },
  categories: [
    { category_key: 'video-generation', label: 'Vidéos IA', open: true },
    { category_key: 'image-generation', label: 'Images IA', open: true },
  ],
  category_counts: [
    { category_key: 'video-generation', label: 'Vidéos IA', open: true, total: 128, prepared: 126, ready_runtime: 126, operational: 0 },
    { category_key: 'image-generation', label: 'Images IA', open: true, total: 89, prepared: 86, ready_runtime: 86, operational: 0 },
    { category_key: '3d', label: '3D', open: false, total: 0, prepared: 0, ready_runtime: 0, operational: 0 },
  ],
};

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('administration — catalogue commercial : statuts précis et capacités déclarées', () => {
  it('affiche les trois statuts sans jamais déclarer opérationnel un modèle non vérifié', async () => {
    vi.mocked(adminCatalogList).mockResolvedValue(response);
    render(<CommercialCatalog />);
    expect(await screen.findByText('Prêt techniquement · validation réelle en attente')).toBeTruthy();
    expect(screen.getByText('Opérationnel')).toBeTruthy();
    expect(screen.getAllByText('Bloqué').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/contrat de sortie non déclaré par le fournisseur/)).toBeTruthy();
    expect(screen.getAllByText('Opérationnel')).toHaveLength(1);
    expect(screen.getAllByText('Non vérifié').length).toBeGreaterThanOrEqual(3);
  });

  it('expose fournisseur, type de génération, capacités déclarées et crédits estimés', async () => {
    vi.mocked(adminCatalogList).mockResolvedValue(response);
    render(<CommercialCatalog />);
    await screen.findByText('Seedance Rapide');
    expect(screen.getAllByText(/MuAPI · Text to Video/).length).toBeGreaterThan(0);
    expect(screen.getByText('Durées déclarées : 5, 10 s')).toBeTruthy();
    expect(screen.getByText('Résolutions déclarées : 480p, 720p')).toBeTruthy();
    expect(screen.getAllByText(/Paramètres déclarés : 4 \(requis : prompt\)/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/dès 1 cr\. · plafond 9 cr\./).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Non tarifé').length).toBeGreaterThan(0);
    expect(screen.getByText('Capacités non résolues (fiche illisible)')).toBeTruthy();
  });

  it('résume les catégories ouvertes et fermée avec leurs compteurs de prêts techniques', async () => {
    vi.mocked(adminCatalogList).mockResolvedValue(response);
    render(<CommercialCatalog />);
    expect(await screen.findByText('126/128 prêts techniquement')).toBeTruthy();
    expect(screen.getByText('86/89 prêts techniquement')).toBeTruthy();
    expect(screen.getByText(/fermée/)).toBeTruthy();
  });

  it('interdit la publication d’un modèle non vérifié sélectionné', async () => {
    vi.mocked(adminCatalogList).mockResolvedValue(response);
    render(<CommercialCatalog />);
    await screen.findByText('Modèle Bloqué');
    const checkbox = screen.getAllByRole('checkbox')[2];
    fireEvent.click(checkbox);
    await waitFor(() => expect(screen.getByText(/publication impossible/)).toBeTruthy());
    const publish = screen.getByRole('button', { name: /Publier \(génération\)/ });
    expect((publish as HTMLButtonElement).disabled).toBe(true);
    expect(vi.mocked(adminCatalogBulk)).not.toHaveBeenCalled();
  });
});
