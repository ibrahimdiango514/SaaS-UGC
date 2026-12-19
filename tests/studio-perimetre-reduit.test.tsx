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
  it('la navigation ne montre que création, catalogue, projets et montage', () => {
    expect(STUDIO_NAV_GROUPS.map((groupe) => groupe.label)).toEqual(['Créer', 'Édition']);
    const libelles = STUDIO_NAV_GROUPS.flatMap((groupe) => groupe.items.map((item) => item.label));
    expect(libelles).toEqual(['Créer une vidéo', 'Catalogue', 'Projets', 'Montage manuel']);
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
    expect(groupes.items.map((item) => item.label)).toEqual(['Montage manuel']);
  });

  it('la barre horizontale du Studio reste dans le périmètre', () => {
    expect(STUDIO_CATEGORIES.map((categorie) => categorie.label)).toEqual(['Créer', 'Projets']);
    for (const categorie of STUDIO_CATEGORIES) {
      expect(categorie.to).toBeTruthy();
    }
    const libelles = STUDIO_CATEGORIES.map((categorie) => categorie.label).join(' ').toLowerCase();
    const destinations = STUDIO_CATEGORIES.map((categorie) => categorie.to ?? '').join(' ');
    expect(libelles).not.toMatch(/assistant|agent|scripts|crédits/);
    expect(destinations).not.toMatch(/\/app\/(?:ai|agent)/);
  });

  it('la barre basse mobile du Studio ne mène plus à l’assistant', () => {
    const texte = STUDIO_MOBILE_NAV.map((item) => `${item.label} ${item.to}`).join(' ').toLowerCase();
    expect(texte).not.toMatch(/assistant|agent/);
    expect(texte).toContain('/app/studio/montage');
  });

  it('la zone d’édition ne garde que le montage manuel', async () => {
    render(<MemoryRouter><ZoneEdition /></MemoryRouter>);
    expect(screen.getByTestId('zone-edition')).toBeTruthy();
    expect(screen.getByTestId('edition-panneau-montage')).toBeTruthy();
    // Plus aucun onglet « Scripts vidéo » : un seul écran, le montage.
    expect(within(screen.getByTestId('zone-edition')).queryAllByRole('tab')).toHaveLength(0);
    expect(screen.queryByTestId('edition-onglet-scripts')).toBeNull();
    expect((document.body.textContent ?? '').toLowerCase()).not.toContain('assistant');
  });
});
