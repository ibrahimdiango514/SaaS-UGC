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

/*
 * Client Supabase factice : le vrai client capture le WebSocket global dès
 * son import (avant tout stub posé dans ce fichier) et le canal Realtime du
 * Shell établit alors une vraie connexion en CI — où le réseau répond — ce
 * qui lève une exception non interceptée contre le `Event` jsdom. Ici le
 * canal ne se connecte jamais, comme dans un environnement sans réseau.
 */
vi.mock('../src/lib/supabase', () => ({
  SUPABASE_URL: 'http://localhost:54321',
  SUPABASE_PUBLISHABLE_KEY: 'test-anon-key',
  SITE_URL: 'http://localhost:5173',
  isSupabaseConfigured: false,
  STORAGE_BUCKET: 'ugc-assets',
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    channel: () => {
      const canal = {
        on: () => canal,
        subscribe: () => canal,
      };
      return canal;
    },
    removeChannel: async () => {},
  },
}));

/*
 * Le Shell ouvre un canal Realtime Supabase (WebSocket global). En jsdom, une
 * connexion réelle établie (undici) lève une exception non interceptée contre
 * le `Event` jsdom (« event argument must be an instance of Event ») : les
 * tests passaient mais le run échouait en CI. Aucune connexion ici : le canal
 * reste au repli temporisé, déjà couvert par les autres tests.
 */
class WebSocketStub {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  readonly CONNECTING = 0;
  readonly OPEN = 1;
  readonly CLOSING = 2;
  readonly CLOSED = 3;
  readyState = 0;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: Event) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onclose: ((event: Event) => void) | null = null;
  binaryType: BinaryType = 'blob';
  bufferedAmount = 0;
  extensions = '';
  protocol = '';
  url: string;
  constructor(url: string) { this.url = url; }
  addEventListener() { /* jamais connecté en test */ }
  removeEventListener() { /* jamais connecté en test */ }
  send() { /* jamais connecté en test */ }
  close() { this.readyState = 3; }
  dispatchEvent() { return false; }
}
vi.stubGlobal('WebSocket', WebSocketStub);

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
  it('affiche les trois espaces et les catégories de fonctions', async () => {
    rendre('/app/business');
    expect(await screen.findByText('Agent IA')).toBeTruthy();
    expect(screen.getByText('Centre de pilotage')).toBeTruthy();
    expect(screen.getAllByText('CRM intelligent').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Sentinelle trésorerie').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Caisse sous contrôle').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Rupture zéro').length).toBeGreaterThan(0);
  });

  it('ouvre les dossiers de litige depuis leur carte', async () => {
    rendre('/app/business');
    const cartes = await screen.findAllByText('Dossiers de litige');
    fireEvent.click(cartes[cartes.length - 1]);
    expect(await screen.findByText(/preuves réellement présentes dans vos données/)).toBeTruthy();
    expect(screen.getByText('Ouvrir un dossier de litige')).toBeTruthy();
  });

  it('ouvre la veille concurrentielle depuis sa carte (états vides)', async () => {
    rendre('/app/business');
    const cartes = await screen.findAllByText('Veille concurrentielle');
    fireEvent.click(cartes[cartes.length - 1]);
    expect(await screen.findByText(/Aucune donnée de veille pour le moment/)).toBeTruthy();
    expect(screen.getByText('Comparatif des concurrents')).toBeTruthy();
  });

  it('ouvre les échéances et la conformité depuis sa carte (état vide)', async () => {
    rendre('/app/business');
    const cartes = await screen.findAllByText('Échéances & conformité');
    fireEvent.click(cartes[cartes.length - 1]);
    expect(await screen.findByText(/Aucune échéance calculée/)).toBeTruthy();
    expect(screen.getByText('Profil réglementaire de l’entreprise')).toBeTruthy();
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
