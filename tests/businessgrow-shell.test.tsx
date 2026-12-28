// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';

vi.mock('../src/business/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/business/api')>();
  return {
    ...actual,
    businessGrowApi: {
      ...actual.businessGrowApi,
      listModuleRecords: async () => ({ records: [] }),
      listConversations: async () => ({ conversations: [] }),
    },
  };
});

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ workspaceId: 'ws-test', user: { id: 'u1' }, session: null, workspace: null }),
}));

import { BusinessGrowShell } from '../src/businessgrow/Shell';

afterEach(() => cleanup());

/** Sonde de chemin courant : vérifie que les clics naviguent sous `/app/business`. */
function SondeChemin() {
  const { pathname } = useLocation();
  return <div data-testid="chemin-courant">{pathname}</div>;
}

function rendre(chemin: string) {
  return render(
    <MemoryRouter initialEntries={[chemin]}>
      <BusinessGrowShell />
      <SondeChemin />
    </MemoryRouter>,
  );
}

describe('Business Grow 2 — coquille trois espaces', () => {
  it('affiche les trois espaces et les catégories avec les 18 fonctions', async () => {
    rendre('/app/business');
    expect(await screen.findByText('Agent IA')).toBeTruthy();
    expect(screen.getByText('Centre de pilotage')).toBeTruthy();
    expect(screen.getAllByText('CRM intelligent').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Sentinelle trésorerie').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Caisse sous contrôle').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Rupture zéro').length).toBeGreaterThan(0);
  });

  it('ouvre le CRM depuis sa carte', async () => {
    rendre('/app/business');
    const cartes = await screen.findAllByText('CRM intelligent');
    fireEvent.click(cartes[cartes.length - 1]);
    expect(await screen.findByText('Pipeline commercial')).toBeTruthy();
  });

  it('ouvre l\'espace Agent IA', async () => {
    rendre('/app/business/agent');
    expect(await screen.findByText(/Que puis-je faire pour votre entreprise/)).toBeTruthy();
  });

  it('navigue vers /app/business/crm depuis la carte CRM (pas /business)', async () => {
    rendre('/app/business');
    const cartes = await screen.findAllByText('CRM intelligent');
    fireEvent.click(cartes[cartes.length - 1]);
    await waitFor(() => expect(screen.getByTestId('chemin-courant').textContent).toBe('/app/business/crm'));
  });

  it('navigue vers /app/business/agent depuis la barre latérale', async () => {
    rendre('/app/business');
    const boutons = await screen.findAllByText('Agent IA');
    fireEvent.click(boutons[0]);
    await waitFor(() => expect(screen.getByTestId('chemin-courant').textContent).toBe('/app/business/agent'));
  });

  it('navigue vers /app/business/briefing depuis Centre de pilotage', async () => {
    rendre('/app/business');
    fireEvent.click(await screen.findByText('Centre de pilotage'));
    await waitFor(() => expect(screen.getByTestId('chemin-courant').textContent).toBe('/app/business/briefing'));
  });

  it('revient à /app/business via Toutes les fonctionnalités', async () => {
    rendre('/app/business/crm');
    fireEvent.click(await screen.findByText('Toutes les fonctionnalités'));
    await waitFor(() => expect(screen.getByTestId('chemin-courant').textContent).toBe('/app/business'));
  });
});
