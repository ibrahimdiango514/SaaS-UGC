// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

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

describe('Business Grow 2 — coquille trois espaces', () => {
  it('affiche les trois espaces et les catégories avec les 18 fonctions', async () => {
    render(
      <MemoryRouter initialEntries={['/business']}>
        <BusinessGrowShell />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Agent IA')).toBeTruthy();
    expect(screen.getByText('Centre de pilotage')).toBeTruthy();
    expect(screen.getAllByText('CRM intelligent').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Sentinelle trésorerie').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Caisse sous contrôle').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Rupture zéro').length).toBeGreaterThan(0);
  });

  it('ouvre le CRM depuis sa carte', async () => {
    render(
      <MemoryRouter initialEntries={['/business']}>
        <BusinessGrowShell />
      </MemoryRouter>,
    );
    const cartes = await screen.findAllByText('CRM intelligent');
    fireEvent.click(cartes[cartes.length - 1]);
    expect(await screen.findByText('Pipeline commercial')).toBeTruthy();
  });

  it('ouvre l\'espace Agent IA', async () => {
    render(
      <MemoryRouter initialEntries={['/business/agent']}>
        <BusinessGrowShell />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/Que puis-je faire pour votre entreprise/)).toBeTruthy();
  });
});
