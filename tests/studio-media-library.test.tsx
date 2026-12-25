// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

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
import { MemoryRouter, useLocation } from 'react-router-dom';
import { StudioMediaLibrary } from '../src/business/growth/StudioMediaLibrary';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const WS = '11111111-1111-4111-8111-111111111111';

function requestWith(outputs: Array<{ kind: string; mime?: string; path?: string }>, surcharge: Record<string, unknown> = {}) {
  return {
    id: 'req-1', user_id: 'user-1', workspace_id: WS, source: 'business_grow', status: 'completed',
    brief: { product: 'Savon', hook: 'Accroche', angle: 'Angle', summary: 'Résumé' },
    notes: null, linked_job_id: 'job-1', linked_file_ids: [], linked_job_status: 'succeeded',
    linked_outputs: outputs,
    created_at: '2026-12-24T10:00:00Z', updated_at: '2026-12-24T10:00:00Z',
    ...surcharge,
  };
}

const requests = () => [
  requestWith([{ kind: 'file', mime: 'video/mp4', path: 'studio-outputs/job-1/video.mp4' }]),
  requestWith([{ kind: 'file', mime: 'image/png', path: 'studio-outputs/job-1/image.png' }], { id: 'req-2', brief: { product: 'Crème', summary: 'Résumé 2' } }),
];

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location-probe">{location.pathname}</div>;
}

function renderLibrary() {
  return render(
    <MemoryRouter>
      <LocationProbe />
      <StudioMediaLibrary />
    </MemoryRouter>,
  );
}

describe('Bibliothèque de médias — réutilisables sans duplication', () => {
  it('affiche les créations terminées et leurs médias', async () => {
    contentApi.listStudioContentRequests.mockResolvedValue(requests());
    client.runtimeOutputUrl.mockResolvedValue('https://signed.example.test/asset');
    renderLibrary();
    await waitFor(() => expect(screen.getAllByTestId('studio-lib-item')).toHaveLength(2));
    expect(screen.getByText('Savon')).toBeTruthy();
    expect(screen.getByText('Crème')).toBeTruthy();
  });

  it('filtre par type sans dupliquer les fichiers', async () => {
    contentApi.listStudioContentRequests.mockResolvedValue(requests());
    client.runtimeOutputUrl.mockResolvedValue('https://signed.example.test/asset');
    renderLibrary();
    await waitFor(() => expect(screen.getAllByTestId('studio-lib-item')).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: 'Image' }));
    await waitFor(() => expect(screen.getAllByTestId('studio-lib-item')).toHaveLength(1));
    expect(screen.getByText('Crème')).toBeTruthy();
  });

  it('recherche par titre', async () => {
    contentApi.listStudioContentRequests.mockResolvedValue(requests());
    client.runtimeOutputUrl.mockResolvedValue('https://signed.example.test/asset');
    renderLibrary();
    await waitFor(() => expect(screen.getAllByTestId('studio-lib-item')).toHaveLength(2));
    fireEvent.change(screen.getByLabelText('Rechercher une création'), { target: { value: 'crème' } });
    await waitFor(() => expect(screen.getAllByTestId('studio-lib-item')).toHaveLength(1));
  });

  it('propose chaque création dans Marketing ou Messages (navigation + stash)', async () => {
    contentApi.listStudioContentRequests.mockResolvedValue(requests());
    client.runtimeOutputUrl.mockResolvedValue('https://signed.example.test/asset');
    renderLibrary();
    await waitFor(() => expect(screen.getAllByTestId('studio-lib-item')).toHaveLength(2));
    const buttons = screen.getAllByRole('button', { name: /dans Marketing/i });
    fireEvent.click(buttons[0]);
    await waitFor(() => expect(screen.getByTestId('location-probe').textContent).toContain('/app/business/marketing'));
  });

  it('état vide honnête sans création terminée', async () => {
    contentApi.listStudioContentRequests.mockResolvedValue([]);
    renderLibrary();
    await waitFor(() => expect(screen.getByText('Aucune création terminée')).toBeTruthy());
  });

  it('ne signale aucune clé Storage dans le DOM', async () => {
    contentApi.listStudioContentRequests.mockResolvedValue(requests());
    client.runtimeOutputUrl.mockResolvedValue('https://signed.example.test/asset');
    renderLibrary();
    await waitFor(() => expect(screen.getAllByTestId('studio-lib-item')).toHaveLength(2));
    expect(document.body.innerHTML).not.toContain('studio-outputs/job-1/video.mp4');
    expect(document.body.innerHTML).not.toContain('studio-outputs/job-1/image.png');
  });
});
