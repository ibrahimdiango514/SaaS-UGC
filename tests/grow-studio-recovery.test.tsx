// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  listStudioContentRequests: vi.fn(),
}));

vi.mock('../src/studio/runtime/contentRequests', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/studio/runtime/contentRequests')>();
  return { ...actual, listStudioContentRequests: api.listStudioContentRequests };
});

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { StudioCreationsRecovery } from '../src/business/growth/StudioCreationsRecovery';
import type { StudioContentRequest } from '../src/studio/runtime/contentRequests';

const client = vi.hoisted(() => ({ runtimeOutputUrl: vi.fn() }));

vi.mock('../src/studio/runtime/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/studio/runtime/client')>();
  return { ...actual, runtimeOutputUrl: client.runtimeOutputUrl };
});

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const WS = '11111111-1111-4111-8111-111111111111';

const request = (surcharge: Partial<StudioContentRequest> = {}): StudioContentRequest => ({
  id: 'req-1',
  user_id: 'user-1',
  workspace_id: WS,
  source: 'business_grow',
  brief: { product: 'Savon', hook: 'Accroche', angle: 'Angle', summary: 'Résumé' },
  status: 'submitted',
  linked_job_id: null,
  linked_file_ids: [],
  note: null,
  created_at: '2026-12-24T10:00:00Z',
  updated_at: '2026-12-24T10:00:00Z',
  ...surcharge,
});

const renderPanel = () => render(
  <MemoryRouter>
    <StudioCreationsRecovery />
  </MemoryRouter>,
);

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location-probe">{location.pathname}</div>;
}

function renderPanelWithProbe() {
  return render(
    <MemoryRouter>
      <LocationProbe />
      <StudioCreationsRecovery />
    </MemoryRouter>,
  );
}

describe('Récupération des créations issues de Grow — lecture seule', () => {
  it('affiche un état vide honnête sans demande Grow', async () => {
    api.listStudioContentRequests.mockResolvedValue([]);
    renderPanel();
    const panneau = await screen.findByTestId('studio-creations-recovery');
    await waitFor(() => expect(panneau.textContent).toContain('Aucune création née depuis Grow'));
    expect(screen.queryByTestId('studio-recovery-row')).toBeNull();
  });

  it('ne montre que les demandes issues de Business Grow', async () => {
    api.listStudioContentRequests.mockResolvedValue([
      request({ id: 'grow-1', status: 'in_progress' }),
      request({ id: 'studio-1', source: 'studio', status: 'completed', linked_outputs: [{ kind: 'text', text: 'x' }] }),
    ]);
    renderPanel();
    const lignes = await screen.findAllByTestId('studio-recovery-row');
    await waitFor(() => expect(lignes).toHaveLength(1));
    expect(lignes[0].textContent).toContain('Savon');
    expect(api.listStudioContentRequests).toHaveBeenCalledTimes(1);
  });

  it('résume les sorties d’un brief terminé, avec l’état de la tâche', async () => {
    api.listStudioContentRequests.mockResolvedValue([
      request({
        id: 'grow-done',
        status: 'completed',
        linked_job_id: 'job-1',
        linked_job_status: 'succeeded',
        linked_outputs: [
          { kind: 'file', mime: 'video/mp4', path: 'videos/one.mp4' },
          { kind: 'file', mime: 'image/png', path: 'images/one.png' },
        ],
      }),
    ]);
    renderPanel();
    const ligne = await screen.findByTestId('studio-recovery-row');
    await waitFor(() => expect(ligne.textContent).toContain('Terminée'));
    expect(ligne.textContent).toContain('1 vidéo');
    expect(ligne.textContent).toContain('1 image');
    expect(ligne.textContent).toContain('Tâche Studio : réussie');
    expect(ligne.textContent).toMatch(/Création récupérée/);
    expect(ligne.querySelector('a[href="/app/studio"]')).not.toBeNull();
  });

  it('ne promet jamais le succès d’une demande en cours', async () => {
    api.listStudioContentRequests.mockResolvedValue([
      request({
        id: 'grow-live',
        status: 'in_progress',
        linked_job_id: 'job-2',
        linked_job_status: 'processing',
        linked_outputs: [],
      }),
    ]);
    renderPanel();
    const ligne = await screen.findByTestId('studio-recovery-row');
    await waitFor(() => expect(ligne.textContent).toContain('En cours'));
    expect(ligne.textContent).not.toContain('Création récupérée');
    expect(ligne.textContent).not.toContain('Terminée');
    expect(ligne.textContent).toContain('génération en cours');
  });

  it('signale l’erreur sans débit et permet de réessayer', async () => {
    api.listStudioContentRequests
      .mockRejectedValueOnce(new Error('réseau'))
      .mockResolvedValueOnce([request({ id: 'grow-ok', status: 'submitted' })]);
    renderPanel();
    await waitFor(() => expect(screen.getByText(/Impossible de lire les créations/i)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /réessayer/i }));
    const ligne = await screen.findByTestId('studio-recovery-row');
    await waitFor(() => expect(ligne.textContent).toContain('Soumise'));
    expect(api.listStudioContentRequests).toHaveBeenCalledTimes(2);
  });

  it('ne propose aucune action de génération depuis Grow', async () => {
    api.listStudioContentRequests.mockResolvedValue([
      request({ id: 'grow-1', status: 'completed', linked_job_status: 'succeeded', linked_outputs: [] }),
    ]);
    renderPanel();
    await screen.findByTestId('studio-recovery-row');
    const boutons = screen.getAllByRole('button').map((bouton) => (bouton.textContent ?? '').trim().toLowerCase());
    expect(boutons.some((texte) => /générer|lancer|relancer|rejouer/i.test(texte))).toBe(false);
    expect(boutons.every((texte) => /rafraîchir|réessayer/i.test(texte))).toBe(true);
  });
});


describe('Médias des créations terminées — consultation et réutilisation', () => {
  const completedGrow = () => request({
    id: 'grow-1',
    status: 'completed',
    linked_job_id: 'job-1',
    linked_job_status: 'succeeded',
    linked_outputs: [
      { kind: 'file', mime: 'video/mp4', path: 'studio-outputs/job-1/video.mp4' },
      { kind: 'text', text: 'caption' },
    ],
  });

  it('affiche le média et ses actions Consulter / Réutiliser', async () => {
    api.listStudioContentRequests.mockResolvedValue([completedGrow()]);
    renderPanel();
    const item = await screen.findByTestId('studio-media-item');
    await waitFor(() => expect(item.textContent).toContain('Vidéo'));
    expect(screen.getByRole('button', { name: /consulter/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /réutiliser/i })).toBeTruthy();
  });

  it('consulte le média via le lien signé à la demande (jamais à l’ouverture)', async () => {
    client.runtimeOutputUrl.mockResolvedValue('https://signed.example.test/video.mp4');
    window.open = vi.fn();
    api.listStudioContentRequests.mockResolvedValue([completedGrow()]);
    renderPanel();
    await screen.findByTestId('studio-media-item');
    expect(client.runtimeOutputUrl).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /consulter/i }));
    await waitFor(() => expect(client.runtimeOutputUrl).toHaveBeenCalledWith('studio-outputs/job-1/video.mp4'));
    await waitFor(() => expect((window.open as ReturnType<typeof vi.fn>)).toHaveBeenCalledWith('https://signed.example.test/video.mp4', '_blank', 'noopener,noreferrer'));
  });

  it('réutilise le média vers Marketing (navigation, sans débit ni conversion)', async () => {
    api.listStudioContentRequests.mockResolvedValue([completedGrow()]);
    renderPanelWithProbe();
    await screen.findByTestId('studio-media-item');
    fireEvent.click(screen.getByRole('button', { name: /réutiliser/i }));
    await waitFor(() => expect(screen.getByTestId('location-probe').textContent).toContain('/app/business/marketing'));
    // Le média n'est pas sérialisé dans le state : il transite via le singleton.
    expect(screen.getByTestId('location-probe').textContent).not.toContain('requestId');
  });

  it('ne montre aucune actions média pour une demande non terminée', async () => {
    api.listStudioContentRequests.mockResolvedValue([request({ id: 'grow-live', status: 'in_progress', linked_job_status: 'processing' })]);
    renderPanel();
    await screen.findByTestId('studio-recovery-row');
    expect(screen.queryByTestId('studio-media-item')).toBeNull();
    expect(screen.queryByRole('button', { name: /réutiliser/i })).toBeNull();
  });
});
