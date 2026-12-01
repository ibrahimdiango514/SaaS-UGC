// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STUDIO_MOBILE_NAV, STUDIO_NAV_GROUPS } from '../src/navigation/config';
import ZoneEdition from '../src/studio/ZoneEdition';
import { STUDIO_CATEGORIES } from '../src/studio/components/StudioTopBar';
import { WorkspaceNav } from '../src/navigation/WorkspaceNav';

/**
 * Périmètre du Studio après réduction.
 *
 * Ce qui est vérifié ici est ce que l'utilisateur voit : le Studio ne propose
 * que le monteur de création, les projets et la zone d'édition ; l'agent IA n'y
 * a plus aucun accès, ni dans la barre latérale, ni dans la barre basse.
 */

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', email: 'awa@example.test' },
    profile: { display_name: 'Awa', user_id: 'u1' },
    workspace: { id: '22222222-2222-4222-8222-222222222222', name: 'Atelier' },
    workspaceId: '22222222-2222-4222-8222-222222222222',
    quota: null,
    isAdmin: false,
    loading: false,
    refreshQuota: async () => {},
    logout: async () => {},
  }),
}));

vi.mock('../src/context/ToastContext', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }),
}));

vi.mock('../src/lib/api', () => ({
  listProjects: async () => [],
  listPrompts: async () => [],
  listScripts: async () => [],
  generateHooks: async () => ({ hooks: [] }),
  generateScript: async () => ({}),
  saveScript: async () => 'script-1',
  saveScenes: async () => {},
  updateScript: async () => {},
  deleteScript: async () => {},
  uploadUniversalInput: async () => 'storage://ref',
}));

vi.mock('../src/studio/VideoEditor', () => ({
  default: () => <div data-testid="editeur-montage">Montage</div>,
}));

afterEach(() => cleanup());

describe('Studio — périmètre réduit', () => {
  it('la navigation ne montre que création, édition et compte', () => {
    expect(STUDIO_NAV_GROUPS.map((groupe) => groupe.label)).toEqual(['Créer', 'Édition', 'Compte']);
    const libelles = STUDIO_NAV_GROUPS.flatMap((groupe) => groupe.items.map((item) => item.label));
    expect(libelles).toEqual([
      'Créer une vidéo', 'Projets',
      'Montage manuel', 'Scripts vidéo',
      'Crédits Studio', 'Paramètres',
    ]);
  });

  it('la barre latérale du Studio n’affiche aucun accès à l’assistant IA', async () => {
    render(<MemoryRouter initialEntries={['/app/studio']}><WorkspaceNav scope="studio" /></MemoryRouter>);
    await waitFor(() => expect(screen.getAllByText('Créer une vidéo').length).toBeGreaterThan(0));
    // Aucune trace de l'assistant, ni dans les libellés, ni dans une destination.
    const nav = document.body.textContent ?? '';
    expect(nav).not.toMatch(/assistant/i);
    expect(nav).not.toMatch(/agent/i);
    expect(document.querySelectorAll('a[href^="/app/ai"], a[href^="/app/agent"]')).toHaveLength(0);
    // Les entrées utiles sont présentes : projets, puis le groupe d'édition.
    expect(nav).toContain('Projets');
    expect(nav).toContain('Édition');
    const groupes = STUDIO_NAV_GROUPS.find((groupe) => groupe.id === 'edition')!;
    expect(groupes.items.map((item) => item.label)).toEqual(['Montage manuel', 'Scripts vidéo']);
  });

  it('la barre horizontale du Studio reste dans le périmètre', () => {
    // La barre du haut ne duplique plus l'édition (elle a ses propres onglets).
    expect(STUDIO_CATEGORIES.map((categorie) => categorie.label)).toEqual(['Créer', 'Projets', 'Crédits']);
    for (const categorie of STUDIO_CATEGORIES) {
      expect(categorie.to).toBeTruthy();
    }
    // Aucune entrée de type assistant/agent : on juge les libellés et les
    // destinations, pas le texte des infobulles (qui nomme « montage manuel »).
    const libelles = STUDIO_CATEGORIES.map((categorie) => categorie.label).join(' ').toLowerCase();
    const destinations = STUDIO_CATEGORIES.map((categorie) => categorie.to ?? '').join(' ');
    expect(libelles).not.toMatch(/assistant|agent/);
    expect(destinations).not.toMatch(/\/app\/(?:ai|agent)/);
  });

  it('la barre basse mobile du Studio ne mène plus à l’assistant', () => {
    const texte = STUDIO_MOBILE_NAV.map((item) => `${item.label} ${item.to}`).join(' ').toLowerCase();
    expect(texte).not.toMatch(/assistant|agent/);
    expect(texte).toContain('/app/studio/montage');
  });

  it('la zone d’édition réunit le montage manuel et les scripts vidéo', async () => {
    render(<MemoryRouter><ZoneEdition /></MemoryRouter>);
    expect(screen.getByTestId('zone-edition')).toBeTruthy();
    // Montage manuel ouvert par défaut, scripts à un clic.
    expect(screen.getByTestId('edition-panneau-montage')).toBeTruthy();
    expect(screen.getByTestId('edition-onglet-scripts').getAttribute('aria-selected')).toBe('false');
    screen.getByTestId('edition-onglet-scripts').click();
    await waitFor(() => expect(screen.getByTestId('edition-panneau-scripts')).toBeTruthy());
    expect(within(screen.getByTestId('zone-edition')).getAllByRole('tab')).toHaveLength(2);
    // Aucun assistant IA dans la zone d'édition.
    expect((document.body.textContent ?? '').toLowerCase()).not.toContain('assistant');
  });
});
