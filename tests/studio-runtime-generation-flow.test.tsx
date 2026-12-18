// @vitest-environment jsdom
/**
 * Parcours de génération SORAHNEX Studio — client simulé, aucun réseau.
 *
 * L'écran est monté tel qu'il est livré : sélection du modèle par l'URL,
 * paramètres dérivés du schéma, import privé, devis, réservation, suivi,
 * restitution, erreurs et expiration du devis.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { UniversalStudioJob, UniversalStudioModel, UniversalStudioPage } from '../src/lib/api';

vi.mock('../src/context/ToastContext', () => ({
  useToast: () => ({ info: vi.fn(), success: vi.fn(), error: vi.fn(), warning: vi.fn() }),
}));

vi.mock('../src/studio/runtime/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/studio/runtime/client')>();
  return {
    ...actual,
    loadRuntimeModels: vi.fn(),
    requestRuntimeQuote: vi.fn(),
    startRuntimeJob: vi.fn(),
    readRuntimeJob: vi.fn(),
    listRuntimeJobs: vi.fn(),
    readRuntimeQuotas: vi.fn(),
    runtimeOutputUrl: vi.fn(),
    uploadRuntimeInput: vi.fn(),
    newRuntimeRequestKey: vi.fn(() => '11111111-1111-4111-8111-111111111111'),
  };
});

import * as client from '../src/studio/runtime/client';
import StudioRuntimeGeneration from '../src/studio/runtime/StudioRuntimeGeneration';

const mocked = vi.mocked(client);
const WORKSPACE = '22222222-2222-4222-8222-222222222222';
const JOB = '33333333-3333-4333-8333-333333333333';

const model: UniversalStudioModel = {
  model_id: 'veo-3-test',
  display_name: 'Modèle de test',
  category: 'Text to Video',
  provider: 'MuAPI',
  schema: {
    schemas: {
      input_data: {
        type: 'object',
        required: ['prompt'],
        'x-order-properties': ['prompt', 'duration', 'aspect_ratio', 'image_url'],
        properties: {
          prompt: { type: 'string' },
          duration: { type: 'integer', minimum: 2, maximum: 10, default: 5 },
          aspect_ratio: { type: 'string', enum: ['9:16', '16:9'], default: '9:16' },
          image_url: { type: 'string', format: 'uri' },
        },
      },
    },
  },
  credits: 10,
  operational: true,
  blockers: [],
  plan_allowed: true,
  technical_blockers: [],
  billing: 'metered',
};

function page(overrides: Partial<UniversalStudioModel> = {}): UniversalStudioPage {
  return {
    total: 1, categories: { 'Text to Video': 1 },
    items: [{ ...model, ...overrides }],
    next_cursor: null, credits: 100, workspace_id: WORKSPACE, plan: 'pro',
  };
}

function job(overrides: Partial<UniversalStudioJob> = {}): UniversalStudioJob {
  return {
    id: JOB, status: 'succeeded', credits: 10, display_name: 'Modèle de test',
    provider_model_id: 'veo-3-test', created_at: new Date().toISOString(),
    error_code: null, outputs: [], ...overrides,
  };
}

async function flush(times = 8) {
  await act(async () => { for (let i = 0; i < times; i += 1) await Promise.resolve(); });
}

function renderScreen() {
  return render(
    <MemoryRouter initialEntries={['/app/studio/generation?model=veo-3-test']}>
      <StudioRuntimeGeneration />
    </MemoryRouter>,
  );
}

async function mountWith(overrides: Partial<UniversalStudioModel> = {}) {
  mocked.loadRuntimeModels.mockResolvedValue(page(overrides));
  mocked.listRuntimeJobs.mockResolvedValue([]);
  mocked.readRuntimeQuotas.mockResolvedValue({ plan: 'pro', period: '2026-12', items: [] });
  const view = renderScreen();
  await flush();
  return view;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('paramètres et devis', () => {
  it('affiche les paramètres du schéma et bloque le devis sans champ obligatoire', async () => {
    await mountWith();
    expect(screen.getByText('Modèle de test')).toBeTruthy();
    expect(screen.getByTestId('runtime-field-prompt')).toBeTruthy();
    expect(screen.getByTestId('runtime-field-aspect_ratio')).toBeTruthy();
    const quoteButton = screen.getByRole('button', { name: /calculer le devis/i }) as HTMLButtonElement;
    expect(quoteButton.disabled).toBe(true);
    expect(screen.getByText(/À renseigner/)).toBeTruthy();
  });

  it('calcule un devis serveur et affiche le coût réel', async () => {
    await mountWith();
    mocked.requestRuntimeQuote.mockResolvedValue({
      quote_id: '44444444-4444-4444-8444-444444444444', credits: 10, balance: 100,
      expires_at: new Date(Date.now() + 300000).toISOString(),
    });
    fireEvent.change(screen.getByTestId('runtime-field-prompt').querySelector('textarea')!, {
      target: { value: 'Un produit posé sur une table' },
    });
    await flush();
    fireEvent.click(screen.getByRole('button', { name: /calculer le devis/i }));
    await flush();
    expect(mocked.requestRuntimeQuote).toHaveBeenCalledWith('veo-3-test', {
      prompt: 'Un produit posé sur une table', duration: 5, aspect_ratio: '9:16',
    }, true);
    expect(screen.getByText('Générer · 10 crédits')).toBeTruthy();
  });

  it('annule le devis quand un paramètre change', async () => {
    await mountWith();
    mocked.requestRuntimeQuote.mockResolvedValue({
      quote_id: '44444444-4444-4444-8444-444444444444', credits: 10, balance: 100,
      expires_at: new Date(Date.now() + 300000).toISOString(),
    });
    fireEvent.change(screen.getByTestId('runtime-field-prompt').querySelector('textarea')!, { target: { value: 'Scène' } });
    await flush();
    fireEvent.click(screen.getByRole('button', { name: /calculer le devis/i }));
    await flush();
    expect(screen.getByText('Générer · 10 crédits')).toBeTruthy();
    fireEvent.change(screen.getByTestId('runtime-field-duration').querySelector('input')!, { target: { value: '8' } });
    await flush();
    expect(screen.queryByText('Générer · 10 crédits')).toBeNull();
  });

  it('n’envoie jamais une URL publique à la place d’une entrée privée', async () => {
    await mountWith();
    mocked.uploadRuntimeInput.mockResolvedValue('storage://ws/studio-inputs/x.png');
    mocked.requestRuntimeQuote.mockResolvedValue({
      quote_id: '44444444-4444-4444-8444-444444444444', credits: 10, balance: 100,
      expires_at: new Date(Date.now() + 300000).toISOString(),
    });
    const fileInput = screen.getByTestId('runtime-field-image_url').querySelector('input[type=file]')!;
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'photo.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [file] } });
    await flush(12);
    fireEvent.change(screen.getByTestId('runtime-field-prompt').querySelector('textarea')!, { target: { value: 'Scène' } });
    await flush();
    fireEvent.click(screen.getByRole('button', { name: /calculer le devis/i }));
    await flush();
    expect(mocked.uploadRuntimeInput).toHaveBeenCalledWith(WORKSPACE, file);
    expect(mocked.requestRuntimeQuote).toHaveBeenCalledWith('veo-3-test', expect.objectContaining({
      image_url: 'storage://ws/studio-inputs/x.png',
    }), true);
  });

  it('normalise un champ fournisseur `int` en champ numérique borné', async () => {
    await mountWith({
      schema: {
        schemas: {
          input_data: {
            type: 'object',
            required: ['prompt'],
            'x-order-properties': ['prompt', 'duration'],
            properties: {
              prompt: { type: 'string' },
              duration: { type: 'int', minValue: 5, maxValue: 8, step: 3, default: 5 },
            },
          },
        },
      },
    });
    const input = screen.getByTestId('runtime-field-duration').querySelector('input') as HTMLInputElement;
    expect(input.type).toBe('number');
    expect(input.value).toBe('5');
    expect(input.min).toBe('5');
    expect(input.max).toBe('8');
    expect(input.step).toBe('3');
    expect(screen.getByText(/min 5 · max 8/)).toBeTruthy();
  });

  it('affiche l’erreur de devis automatique sans job et sans bouton Générer', async () => {
    const { AppError } = await import('../src/lib/errors');
    await mountWith();
    mocked.requestRuntimeQuote.mockRejectedValue(new AppError(
      'La demande n’a pas pu être traitée. Consultez le statut avant de réessayer une génération.',
      'PARAMETER_INVALID',
    ));
    fireEvent.change(screen.getByTestId('runtime-field-prompt').querySelector('textarea')!, { target: { value: 'Scène' } });
    await flush();
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    await flush();
    const alert = screen.getByTestId('runtime-error');
    expect(alert.textContent).toContain('Combinaison de paramètres non prise en charge par ce modèle.');
    expect(screen.queryByRole('button', { name: /générer/i })).toBeNull();
  });

  it('refuse un modèle non opérationnel et affiche les blocages serveur', async () => {
    await mountWith({ operational: false, blockers: ['ACCESS_UNCONFIRMED', 'PAID_VALIDATION_PENDING'] });
    expect(screen.getByText(/n’est pas encore ouvert à la génération/)).toBeTruthy();
    expect(screen.getByTestId('runtime-blockers').textContent).toContain('ACCESS_UNCONFIRMED');
    expect((screen.getByRole('button', { name: /calculer le devis/i }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('réservation, suivi et restitution', () => {
  it('réserve, suit et affiche le résultat vidéo', async () => {
    await mountWith();
    mocked.requestRuntimeQuote.mockResolvedValue({
      quote_id: '44444444-4444-4444-8444-444444444444', credits: 10, balance: 100,
      expires_at: new Date(Date.now() + 300000).toISOString(),
    });
    mocked.startRuntimeJob.mockResolvedValue({ job_id: JOB, status: 'accepted', credits: 0, error_code: null });
    mocked.readRuntimeJob.mockResolvedValue({ job_id: JOB, status: 'succeeded', credits: 10, error_code: null });
    mocked.listRuntimeJobs.mockResolvedValue([job({
      outputs: [{ kind: 'file', path: `${WORKSPACE}/studio-results/${JOB}/0.mp4`, mime: 'video/mp4' }],
    })]);
    mocked.runtimeOutputUrl.mockResolvedValue('https://storage.example/signed.mp4');

    fireEvent.change(screen.getByTestId('runtime-field-prompt').querySelector('textarea')!, { target: { value: 'Scène' } });
    await flush();
    fireEvent.click(screen.getByRole('button', { name: /calculer le devis/i }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: /générer/i }));
    await flush();
    expect(mocked.startRuntimeJob).toHaveBeenCalledWith('44444444-4444-4444-8444-444444444444', '11111111-1111-4111-8111-111111111111');

    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    await flush();
    expect(mocked.readRuntimeJob).toHaveBeenCalledWith(JOB);
    expect(mocked.runtimeOutputUrl).toHaveBeenCalled();
    expect(document.querySelector('video')?.getAttribute('src')).toBe('https://storage.example/signed.mp4');
    expect(screen.getAllByText('Terminé').length).toBeGreaterThan(0);
  });

  it('affiche l’échec et la restitution automatique', async () => {
    await mountWith();
    mocked.requestRuntimeQuote.mockResolvedValue({
      quote_id: '44444444-4444-4444-8444-444444444444', credits: 10, balance: 100,
      expires_at: new Date(Date.now() + 300000).toISOString(),
    });
    mocked.startRuntimeJob.mockResolvedValue({ job_id: JOB, status: 'accepted', credits: 0, error_code: null });
    mocked.readRuntimeJob.mockResolvedValue({ job_id: JOB, status: 'failed', credits: 10, error_code: 'PROVIDER_FAILED' });
    mocked.listRuntimeJobs.mockResolvedValue([job({ status: 'failed', error_code: 'PROVIDER_FAILED' })]);

    fireEvent.change(screen.getByTestId('runtime-field-prompt').querySelector('textarea')!, { target: { value: 'Scène' } });
    await flush();
    fireEvent.click(screen.getByRole('button', { name: /calculer le devis/i }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: /générer/i }));
    await flush();
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    await flush();
    expect(screen.getByText(/La génération a échoué/)).toBeTruthy();
    expect(screen.getByText('Échec')).toBeTruthy();
    expect(document.querySelector('video')).toBeNull();
  });

  it('n’autorise pas la génération avec un devis expiré', async () => {
    await mountWith();
    mocked.requestRuntimeQuote.mockResolvedValue({
      quote_id: '44444444-4444-4444-8444-444444444444', credits: 10, balance: 100,
      expires_at: new Date(Date.now() - 1000).toISOString(),
    });
    fireEvent.change(screen.getByTestId('runtime-field-prompt').querySelector('textarea')!, { target: { value: 'Scène' } });
    await flush();
    fireEvent.click(screen.getByRole('button', { name: /calculer le devis/i }));
    await flush();
    expect(screen.queryByRole('button', { name: /générer/i })).toBeNull();
    expect(screen.getAllByText(/Devis expiré/).length).toBeGreaterThan(0);
  });

  it('n’envoie qu’une seule réservation même sur double clic', async () => {
    await mountWith();
    mocked.requestRuntimeQuote.mockResolvedValue({
      quote_id: '44444444-4444-4444-8444-444444444444', credits: 10, balance: 100,
      expires_at: new Date(Date.now() + 300000).toISOString(),
    });
    let resolveStart: (value: { job_id: string; status: string; credits: number; error_code: null }) => void = () => {};
    mocked.startRuntimeJob.mockImplementation(() => new Promise((resolve) => { resolveStart = resolve; }));
    mocked.readRuntimeJob.mockResolvedValue({ job_id: JOB, status: 'processing', credits: 10, error_code: null });

    fireEvent.change(screen.getByTestId('runtime-field-prompt').querySelector('textarea')!, { target: { value: 'Scène' } });
    await flush();
    fireEvent.click(screen.getByRole('button', { name: /calculer le devis/i }));
    await flush();
    const generate = screen.getByRole('button', { name: /générer/i });
    fireEvent.click(generate);
    fireEvent.click(generate);
    await flush();
    expect(mocked.startRuntimeJob).toHaveBeenCalledTimes(1);
    await act(async () => { resolveStart({ job_id: JOB, status: 'accepted', credits: 0, error_code: null }); });
  });
});
