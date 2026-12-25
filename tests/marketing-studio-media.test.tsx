// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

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

const contentApi = vi.hoisted(() => ({ listStudioContentRequests: vi.fn() }));

const client = vi.hoisted(() => ({ runtimeOutputUrl: vi.fn() }));

vi.mock('../src/studio/runtime/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/studio/runtime/client')>();
  return { ...actual, runtimeOutputUrl: client.runtimeOutputUrl };
});

vi.mock('../src/studio/runtime/contentRequests', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/studio/runtime/contentRequests')>();
  return { ...actual, listStudioContentRequests: contentApi.listStudioContentRequests };
});

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../src/context/ToastContext';
import MarketingWorkspace from '../src/business/marketing/MarketingWorkspace';
import { stashReuseStudioMedia } from '../src/business/growth/pendingReuse';
import type { StudioMediaItem } from '../src/business/growth/studioMedia';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const WS = '11111111-1111-4111-8111-111111111111';

const studioMedia: StudioMediaItem = {
  requestId: 'req-1',
  createdAt: '2026-12-24T10:00:00Z',
  title: 'Savon',
  kind: 'video',
  mime: 'video/mp4',
  path: 'studio-outputs/job-1/video.mp4',
  linkedJobStatus: 'succeeded',
  note: null,
};

describe('Marketing — réutilisation d’une création Studio', () => {
  it('ouvre la fiche « Nouvelle campagne » présélectionnée avec le média et le message suggéré', async () => {
    api.listModuleRecords.mockResolvedValue({ records: [] });
    contentApi.listStudioContentRequests.mockResolvedValue([{
      id: 'req-1', user_id: 'user-1', workspace_id: WS, source: 'business_grow', status: 'completed',
      brief: { product: 'Savon', hook: 'Accroche', angle: 'Angle', summary: 'Résumé' },
      notes: null, linked_job_id: 'job-1', linked_file_ids: [], linked_job_status: 'succeeded',
      linked_outputs: [{ kind: 'file', mime: 'video/mp4', path: 'studio-outputs/job-1/video.mp4' }],
      created_at: '2026-12-24T10:00:00Z', updated_at: '2026-12-24T10:00:00Z',
    }]);

    stashReuseStudioMedia(studioMedia);
    render(
      <MemoryRouter initialEntries={['/app/business/marketing']}>
        <ToastProvider>
          <MarketingWorkspace workspaceId={WS} onOpenContact={() => {}} />
        </ToastProvider>
      </MemoryRouter>,
    );

    // La fiche s'ouvre toute seule avec les métadonnées suggérées.
    await waitFor(() => expect(screen.getByText('Création Studio rattachée')).toBeTruthy());
    const inputNom = screen.getByLabelText('Nom') as HTMLInputElement;
    expect(inputNom.value).toContain('Savon');
    // L'attachment est rattaché, avec son libellé.
    expect(screen.getByText('Savon')).toBeTruthy();
    expect(screen.getByText('video')).toBeTruthy();
    // Le message suggéré vient du module pur, sans chiffre inventé.
    const message = screen.getByLabelText(/^Message/) as HTMLTextAreaElement;
    expect(message.value).toContain('Savon');
    expect(message.value).toContain('{{contact}}');
  });

  it('enregistre la campagne avec la métadonnée studioMedia rattachée', async () => {
    api.listModuleRecords.mockResolvedValue({ records: [] });
    api.createModuleRecord.mockResolvedValue({ recordId: 'camp-1' });
    contentApi.listStudioContentRequests.mockResolvedValue([{
      id: 'req-1', user_id: 'user-1', workspace_id: WS, source: 'business_grow', status: 'completed',
      brief: { product: 'Savon', hook: 'Accroche', angle: 'Angle', summary: 'Résumé' },
      notes: null, linked_job_id: 'job-1', linked_file_ids: [], linked_job_status: 'succeeded',
      linked_outputs: [{ kind: 'file', mime: 'video/mp4', path: 'studio-outputs/job-1/video.mp4' }],
      created_at: '2026-12-24T10:00:00Z', updated_at: '2026-12-24T10:00:00Z',
    }]);

    stashReuseStudioMedia(studioMedia);
    render(
      <MemoryRouter initialEntries={['/app/business/marketing']}>
        <ToastProvider>
          <MarketingWorkspace workspaceId={WS} onOpenContact={() => {}} />
        </ToastProvider>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Création Studio rattachée')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /créer la campagne/i }));

    await waitFor(() => expect(api.createModuleRecord).toHaveBeenCalledTimes(1));
    const [, data] = api.createModuleRecord.mock.calls[0];
    expect(data.studioMedia).toMatchObject({ source: 'studio', requestId: 'req-1', kind: 'video', label: 'Savon' });
    expect(api.createModuleRecord.mock.calls[0][1].studioMedia).not.toHaveProperty('path');
  });

  it('permet de retirer le rattachement avant l’envoi', async () => {
    api.listModuleRecords.mockResolvedValue({ records: [] });
    contentApi.listStudioContentRequests.mockResolvedValue([{
      id: 'req-1', user_id: 'user-1', workspace_id: WS, source: 'business_grow', status: 'completed',
      brief: { product: 'Savon', hook: 'Accroche', angle: 'Angle', summary: 'Résumé' },
      notes: null, linked_job_id: 'job-1', linked_file_ids: [], linked_job_status: 'succeeded',
      linked_outputs: [{ kind: 'file', mime: 'video/mp4', path: 'studio-outputs/job-1/video.mp4' }],
      created_at: '2026-12-24T10:00:00Z', updated_at: '2026-12-24T10:00:00Z',
    }]);

    stashReuseStudioMedia(studioMedia);
    render(
      <MemoryRouter initialEntries={['/app/business/marketing']}>
        <ToastProvider>
          <MarketingWorkspace workspaceId={WS} onOpenContact={() => {}} />
        </ToastProvider>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Retirer')).toBeTruthy());
    fireEvent.click(screen.getByText('Retirer'));
    await waitFor(() => expect(screen.queryByText('Retirer')).toBeNull());
  });
});


describe('Marketing — prévisualisation depuis la fiche campagne', () => {
  function campaignRecord() {
    return {
      id: 'camp-1', category: 'bg_module_marketing_campaigns',
      data: {
        name: 'Campagne médias', objective: '', segmentId: '', channel: 'email', status: 'brouillon',
        plannedAt: '', templateId: '', message: 'Bonjour', notes: '',
        studioMedia: { source: 'studio', requestId: 'req-1', kind: 'video', label: 'Savon', mime: 'video/mp4' },
      },
      created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z',
    };
  }

  it('affiche l’aperçu sécurisé et permet d’enlever le média', async () => {
    api.listModuleRecords.mockImplementation((category: string) =>
      category === 'bg_module_marketing_campaigns'
        ? Promise.resolve({ records: [campaignRecord()] })
        : Promise.resolve({ records: [] }));
    api.updateModuleRecord.mockResolvedValue({ recordId: 'camp-1' });
    contentApi.listStudioContentRequests.mockResolvedValue([{
      id: 'req-1', user_id: 'user-1', workspace_id: WS, source: 'business_grow', status: 'completed',
      brief: { product: 'Savon', hook: 'H', angle: 'A', summary: 'Résumé' },
      notes: null, linked_job_id: 'job-1', linked_file_ids: [], linked_job_status: 'succeeded',
      linked_outputs: [{ kind: 'file', mime: 'video/mp4', path: 'studio-outputs/job-1/video.mp4' }],
      created_at: '2026-12-24T10:00:00Z', updated_at: '2026-12-24T10:00:00Z',
    }]);
    client.runtimeOutputUrl.mockResolvedValue('https://signed.example.test/video.mp4');

    render(
      <MemoryRouter initialEntries={['/app/business/marketing']}>
        <ToastProvider>
          <MarketingWorkspace workspaceId={WS} onOpenContact={() => {}} />
        </ToastProvider>
      </MemoryRouter>,
    );

    // Ouvre la fiche campagne.
    await waitFor(() => expect(screen.getByText('Campagne médias')).toBeTruthy());
    fireEvent.click(screen.getByText('Campagne médias'));

    // L'aperçu est chargé à la demande — jamais la clé Storage.
    await waitFor(() => expect(client.runtimeOutputUrl).toHaveBeenCalledWith('studio-outputs/job-1/video.mp4'));
    await waitFor(() => expect(document.querySelector('video')).toBeTruthy());
    expect(document.body.innerHTML).not.toContain('studio-outputs/job-1/video.mp4');

    // Retirer le média : la campagne est mise à jour, le média original n'est pas touché.
    fireEvent.click(screen.getByText('Retirer le média'));
    await waitFor(() => expect(api.updateModuleRecord).toHaveBeenCalledTimes(1));
    const data = api.updateModuleRecord.mock.calls[0]?.[2] as Record<string, unknown>;
    expect(data.studioMedia).toBeNull();
  });

  it('signale honnêtement un média indisponible (demande Studio introuvable)', async () => {
    api.listModuleRecords.mockImplementation((category: string) =>
      category === 'bg_module_marketing_campaigns'
        ? Promise.resolve({ records: [campaignRecord()] })
        : Promise.resolve({ records: [] }));
    contentApi.listStudioContentRequests.mockResolvedValue([]); // demande introuvable

    render(
      <MemoryRouter initialEntries={['/app/business/marketing']}>
        <ToastProvider>
          <MarketingWorkspace workspaceId={WS} onOpenContact={() => {}} />
        </ToastProvider>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Campagne médias')).toBeTruthy());
    fireEvent.click(screen.getByText('Campagne médias'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('indisponible'));
  });

  it('bloque les médias par SMS et vide le rattachement incompatible à la bascule de canal', async () => {
    api.listModuleRecords.mockResolvedValue({ records: [] });
    api.createModuleRecord.mockResolvedValue({ recordId: 'camp-1' });
    contentApi.listStudioContentRequests.mockResolvedValue([{
      id: 'req-1', user_id: 'user-1', workspace_id: WS, source: 'business_grow', status: 'completed',
      brief: { product: 'Savon', hook: 'H', angle: 'A', summary: 'Résumé' },
      notes: null, linked_job_id: 'job-1', linked_file_ids: [], linked_job_status: 'succeeded',
      linked_outputs: [{ kind: 'file', mime: 'video/mp4', path: 'studio-outputs/job-1/video.mp4' }],
      created_at: '2026-12-24T10:00:00Z', updated_at: '2026-12-24T10:00:00Z',
    }]);

    stashReuseStudioMedia({ requestId: 'req-1', createdAt: '2026-12-24T10:00:00Z', title: 'Savon', kind: 'video', mime: 'video/mp4', path: 'studio-outputs/job-1/video.mp4', linkedJobStatus: 'succeeded', note: null });

    render(
      <MemoryRouter initialEntries={['/app/business/marketing']}>
        <ToastProvider>
          <MarketingWorkspace workspaceId={WS} onOpenContact={() => {}} />
        </ToastProvider>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Création Studio rattachée')).toBeTruthy());

    // Basculer le canal sur SMS : un média rattaché n'est pas compatible, il est retiré.
    fireEvent.change(screen.getByLabelText('Canal'), { target: { value: 'sms' } });
    await waitFor(() => expect(screen.getByText(/SMS n’accepte que du texte/)).toBeTruthy());
    expect(screen.queryByRole('button', { name: /Retirer/ })).toBeNull();
  });
});
