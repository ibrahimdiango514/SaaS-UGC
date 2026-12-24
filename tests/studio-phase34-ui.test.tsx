// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExtendPanel } from '../src/studio/workspace/ExtendPanel';
import type { RuntimeExtensionModel, RuntimeExtensionQuote } from '../src/studio/runtime/client';

/**
 * Phase 3.4 — panneau Extend réel (contrat frontend simulé).
 *
 * Le client réseau est remplacé par des mocks : aucun appel Supabase/MuAPI réel,
 * aucun débit. On vérifie l’association automatique de la source, le filtrage
 * des modèles incompatibles, l’absence de source et le blocage d’un devis expiré.
 */

const listRuntimeExtensionModels = vi.fn();
const quoteRuntimeExtension = vi.fn();
const startRuntimeExtension = vi.fn();
const readRuntimeJob = vi.fn();
const newRuntimeRequestKey = vi.fn(() => 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');

vi.mock('../src/studio/runtime/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/studio/runtime/client')>();
  return {
    ...actual,
    listRuntimeExtensionModels: (...args: unknown[]) => listRuntimeExtensionModels(...args),
    quoteRuntimeExtension: (...args: unknown[]) => quoteRuntimeExtension(...args),
    startRuntimeExtension: (...args: unknown[]) => startRuntimeExtension(...args),
    readRuntimeJob: (...args: unknown[]) => readRuntimeJob(...args),
    newRuntimeRequestKey: () => newRuntimeRequestKey(),
  };
});

const MODEL: RuntimeExtensionModel = {
  model_id: '44444444-4444-4444-8444-444444444444',
  provider_model_id: 'seedance-2.5-intl-video-extend',
  display_name: 'Seedance 2.5 Intl Video Extend',
  category: 'Video to Video',
  extension_kind: 'continuation',
  video_fields: ['video_url'],
  prompt_field: 'prompt',
  duration_field: 'duration',
  request_field: null,
  last_frame_fields: [],
  credits: null,
  enabled: true,
  access_confirmed: true,
  source_ready: true,
  min_extension_seconds: 4,
  max_extension_seconds: 30,
  observed_at: '2026-12-23T00:00:00Z',
  schema: {
    schemas: {
      input_data: {
        type: 'object',
        required: ['prompt', 'video_url'],
        properties: {
          prompt: { type: 'string' },
          duration: { type: 'integer', minimum: 4, maximum: 30, default: 5 },
          video_url: { type: 'string', format: 'uri' },
        },
      },
    },
  },
};

const QUOTE: RuntimeExtensionQuote = {
  quote_id: '66666666-6666-4666-8666-666666666666',
  credits: 9,
  expires_at: new Date(Date.now() - 60_000).toISOString(),
  balance: 100,
  pricing: {
    cost_usd: 0.65, cost_xof: 403, credits: 9, price_xof: 900, margin_target: 0.5,
    margin: { before_fees: 0.55, after_fees: null, fee_rate: null },
    scenarios: [], scenario_label: 'hypothese_non_confirmee', fee_source: 'unconfirmed', target_met: true,
  },
  extension: {
    source_file_id: 'file-source-1', extension_kind: 'continuation',
    extension_seconds: 5, max_extension_seconds: 30,
  },
} as RuntimeExtensionQuote;

beforeEach(() => {
  listRuntimeExtensionModels.mockReset();
  quoteRuntimeExtension.mockReset();
  startRuntimeExtension.mockReset();
  readRuntimeJob.mockReset();
});

afterEach(() => {
  cleanup();
});

describe('Phase 3.4 — panneau Extend, source et devis expiré (frontend simulé)', () => {
  it('signale l’absence de fichier source sans appeler le serveur', async () => {
    render(
      <ExtendPanel
        source={{ preview: false, title: 'Vidéo sans identifiant' }}
        previewModels={[]}
        previewBalance={100}
        onClose={() => {}}
        onDone={() => {}}
        onPreviewDone={() => {}}
      />,
    );
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('La vidéo source n’est pas encore disponible'));
    expect(listRuntimeExtensionModels).not.toHaveBeenCalled();
  });

  it('associe la source, masque les modèles incompatibles et bloque un devis expiré', async () => {
    listRuntimeExtensionModels.mockResolvedValue([
      MODEL,
      { ...MODEL, model_id: '77777777-7777-4777-8777-777777777777', display_name: 'Modèle incompatible', source_ready: false },
    ]);
    quoteRuntimeExtension.mockResolvedValue(QUOTE);
    render(
      <ExtendPanel
        source={{ preview: false, fileId: 'file-source-1', title: 'Vidéo source test' }}
        previewModels={[]}
        previewBalance={100}
        onClose={() => {}}
        onDone={() => {}}
        onPreviewDone={() => {}}
      />,
    );
    const panel = await screen.findByTestId('studio-extend-panel');
    await waitFor(() => expect(within(panel).getAllByTestId('studio-extend-model')).toHaveLength(1));
    expect(listRuntimeExtensionModels).toHaveBeenCalledWith('file-source-1');
    expect(panel.textContent).toContain('Source associée : Vidéo source test');
    expect(panel.textContent).toContain('1 modèle non compatible');
    expect(within(panel).queryByText('Modèle incompatible')).toBeNull();

    fireEvent.change(within(panel).getByTestId('studio-extend-prompt'), {
      target: { value: 'La caméra continue de reculer.' },
    });
    await waitFor(() => expect(quoteRuntimeExtension).toHaveBeenCalled(), { timeout: 3000 });
    const args = quoteRuntimeExtension.mock.calls[0][0] as Record<string, unknown>;
    expect(args).toMatchObject({
      sourceFileId: 'file-source-1',
      modelId: MODEL.model_id,
      extensionSeconds: 5,
      params: { prompt: 'La caméra continue de reculer.' },
    });
    // Le devis daté dans le passé est affiché comme expiré et le lancement est bloqué.
    await waitFor(() => expect(panel.textContent).toContain('Devis expiré'));
    const launch = within(panel).getByTestId('studio-extend-launch') as HTMLButtonElement;
    expect(launch.disabled).toBe(true);
    expect(startRuntimeExtension).not.toHaveBeenCalled();
  });
});
