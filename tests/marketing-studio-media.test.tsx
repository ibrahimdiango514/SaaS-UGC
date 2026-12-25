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
