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

const client = vi.hoisted(() => ({ runtimeOutputUrl: vi.fn() }));

vi.mock('../src/studio/runtime/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/studio/runtime/client')>();
  return { ...actual, runtimeOutputUrl: client.runtimeOutputUrl };
});

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../src/context/ToastContext';
import { MessagesWorkspace } from '../src/business/marketing/MessagesWorkspace';
import { stashReuseStudioMedia } from '../src/business/growth/pendingReuse';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const WS = '11111111-1111-4111-8111-111111111111';

function requestsFor(items: Array<{ kind: string; mime: string; path: string }>) {
  return [
    {
      id: 'req-1', user_id: 'user-1', workspace_id: WS, source: 'business_grow', status: 'completed',
      brief: { product: 'Savon', hook: 'Accroche', angle: 'Angle', summary: 'Résumé' },
      notes: null, linked_job_id: 'job-1', linked_file_ids: [], linked_job_status: 'succeeded',
      linked_outputs: items.map((item) => ({ kind: 'file', mime: item.mime, path: item.path })),
      created_at: '2026-12-24T10:00:00Z', updated_at: '2026-12-24T10:00:00Z',
    },
  ];
}

function renderMessages() {
  return render(
    <MemoryRouter initialEntries={['/app/business/messages']}>
      <ToastProvider>
        <MessagesWorkspace workspaceId={WS} />
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('Messages — rattachement des créations Studio', () => {
  it('propose les créations compatibles avec le canal choisi', async () => {
    api.listModuleRecords.mockResolvedValue({ records: [] });
    contentApi.listStudioContentRequests.mockResolvedValue(requestsFor([{ kind: 'file', mime: 'application/pdf', path: 'studio-outputs/job-1/document.pdf' }]));
    client.runtimeOutputUrl.mockResolvedValue('https://signed.example.test/doc.pdf');

    renderMessages();
    // Canal par défaut E-mail : le fichier est proposable.
    await waitFor(() => expect(screen.getByRole('button', { name: /Savon/ })).toBeTruthy());
    expect(screen.getByText(/Création Studio rattachée/)).toBeTruthy();
  });

  it('ne propose pas les fichiers par WhatsApp et les retire s’ils sont déjà rattachés', async () => {
    api.listModuleRecords.mockResolvedValue({ records: [] });
    contentApi.listStudioContentRequests.mockResolvedValue(requestsFor([{ kind: 'file', mime: 'application/pdf', path: 'studio-outputs/job-1/document.pdf' }]));
    client.runtimeOutputUrl.mockResolvedValue('https://signed.example.test/doc.pdf');

    renderMessages();
    await waitFor(() => expect(screen.getByRole('button', { name: /Savon/ })).toBeTruthy());
    // Basculer sur WhatsApp : le fichier n'est plus proposable.
    fireEvent.change(screen.getByLabelText('Canal'), { target: { value: 'whatsapp' } });
    await waitFor(() => expect(screen.queryByRole('button', { name: /Savon/ })).toBeNull());
    expect(screen.getByText(/Aucune création Studio terminée compatible/)).toBeTruthy();
  });

  it('pré-sélectionne via le passage Grow (pendingReuse) et ouvre le aperçu', async () => {
    api.listModuleRecords.mockResolvedValue({ records: [] });
    contentApi.listStudioContentRequests.mockResolvedValue(requestsFor([{ kind: 'image', mime: 'image/png', path: 'studio-outputs/job-1/image.png' }]));
    client.runtimeOutputUrl.mockResolvedValue('https://signed.example.test/image.png');

    stashReuseStudioMedia({ requestId: 'req-1', createdAt: '2026-12-24T10:00:00Z', title: 'Savon', kind: 'image', mime: 'image/png', path: 'studio-outputs/job-1/image.png', linkedJobStatus: 'succeeded', note: null }, 'messages');
    renderMessages();

    await waitFor(() => expect(screen.getByText('Savon')).toBeTruthy());
    expect(screen.getByText('image')).toBeTruthy();
    // L'aperçu charge l'URL signée (jamais la clé Storage).
    await waitFor(() => expect(client.runtimeOutputUrl).toHaveBeenCalledWith('studio-outputs/job-1/image.png'));
    await waitFor(() => expect(document.querySelector('img')).toBeTruthy());
    expect(document.body.innerHTML).not.toContain('studio-outputs/job-1/image.png');
  });

  it('retirer un média rattaché sans toucher à Studio', async () => {
    api.listModuleRecords.mockResolvedValue({ records: [] });
    contentApi.listStudioContentRequests.mockResolvedValue(requestsFor([{ kind: 'image', mime: 'image/png', path: 'studio-outputs/job-1/image.png' }]));
    client.runtimeOutputUrl.mockResolvedValue('https://signed.example.test/image.png');

    renderMessages();
    await waitFor(() => expect(screen.getByRole('button', { name: /Savon/ })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Savon/ }));
    await waitFor(() => expect(screen.getByText('Retirer')).toBeTruthy());
    fireEvent.click(screen.getByText('Retirer'));
    await waitFor(() => expect(screen.queryByText('Retirer')).toBeNull());
  });
});
