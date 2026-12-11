// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { CatalogueFile } from '../src/studio/catalogue/types';
import taxonomy from '../src/studio/catalogue/taxonomy.json';

/**
 * Espace de travail du Studio, rendu réellement.
 *
 * On monte le vrai composant avec un petit catalogue : entrer dans le Studio
 * affiche les trois zones, choisir une catégorie expose ses modèles, choisir un
 * modèle reconfigure le centre et la barre basse, la zone média n'existe que
 * pour un modèle qui en déclare une, et un fichier vidéo y est accepté.
 */
const CATEGORIE_VIDEO = taxonomy[0].id;
const CATEGORIE_IMAGE = taxonomy[1].id;

const catalogue: CatalogueFile = {
  models: [
    {
      id: 'modele-texte',
      name: 'Modele Texte Seul',
      description: 'Génère une image à partir d’une description.',
      category: 'Text to Image',
      group: null, domain: null, family: null,
      categories: [CATEGORIE_IMAGE],
      availability: { status: 'public', reason: '' },
      duration: null,
      required: ['prompt'],
      params: [
        { key: 'prompt', label: 'Prompt', type: 'text', required: true },
      ],
      outputs: ['image'],
    },
    {
      id: 'modele-video',
      name: 'Modele Video Reference',
      description: 'Transforme une vidéo de référence.',
      category: 'Video',
      group: null, domain: null, family: null,
      categories: [CATEGORIE_VIDEO],
      availability: { status: 'public', reason: '' },
      duration: { field: 'duration', kind: 'select', label: 'Durée', options: [5, 10], default: 5, required: true, unit: 'secondes' },
      required: ['prompt', 'video_url'],
      params: [
        { key: 'prompt', label: 'Prompt', type: 'text', required: true },
        { key: 'video_url', label: 'Reference Video', type: 'text', required: true, description: 'URL of the input video.' },
        { key: 'aspect_ratio', label: 'Aspect Ratio', type: 'enum', required: false, options: ['16:9', '9:16', '1:1'] },
        { key: 'resolution', label: 'Resolution', type: 'enum', required: false, options: ['720p', '1080p'] },
        { key: 'duration', label: 'Durée', type: 'int', required: true, min: 5, max: 10 },
      ],
      outputs: ['video'],
    },
    {
      id: 'modele-video-seul',
      name: 'Modele Video Seul',
      description: 'Anime une vidéo déjà tournée, sans texte à écrire.',
      category: 'Video',
      group: null, domain: null, family: null,
      categories: [CATEGORIE_VIDEO],
      availability: { status: 'public', reason: '' },
      duration: null,
      required: ['video_url'],
      params: [
        { key: 'video_url', label: 'Video URL', type: 'text', required: true },
        { key: 'aspect_ratio', label: 'Aspect Ratio', type: 'enum', required: false, options: ['16:9', '9:16'] },
      ],
      outputs: ['video'],
    },
  ],
};

const uploaded: string[] = [];

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    workspaceId: '22222222-2222-4222-8222-222222222222',
    user: { id: '11111111-1111-4111-8111-111111111111' },
    profile: { display_name: 'Awa' },
    workspace: { id: '22222222-2222-4222-8222-222222222222' },
  }),
}));

vi.mock('../src/lib/api', () => ({
  // Le sélecteur ne montre que les modèles publiés : on renvoie ceux du
  // catalogue de test, comme le ferait l'Edge `studio-runtime`.
  universalRuntime: async () => ({
    models: [
      { model_id: 'modele-texte', category: 'Text to Image' },
      { model_id: 'modele-video', category: 'Video' },
      { model_id: 'modele-video-seul', category: 'Video' },
    ],
    scanned: 3, plan: 'credits',
  }),
  uploadUniversalInput: async (_workspaceId: string, file: File) => {
    uploaded.push(file.name);
    return 'storage://22222222-2222-4222-8222-222222222222/studio-inputs/99999999-9999-4999-8999-999999999999.mp4';
  },
}));

beforeEach(() => {
  uploaded.length = 0;
  window.sessionStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async (_input: unknown, init?: RequestInit) => {
    const body = typeof init?.body === 'string' ? init.body : '';
    // Le monteur ne montre que les modèles publiés par le serveur : le harnais
    // répond donc à `catalog_published` avec les modèles du catalogue de test.
    if (body.includes('catalog_published')) {
      return new Response(JSON.stringify({
        models: catalogue.models.map((model) => ({ model_id: model.id, category: '' })),
        scanned: catalogue.models.length, plan: 'credits',
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify(catalogue), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }));
  if (typeof URL.createObjectURL !== 'function') {
    Object.defineProperty(URL, 'createObjectURL', { value: () => 'blob:preview', writable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: () => {}, writable: true });
  }
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

async function monter() {
  const { default: MonteurCreation } = await import('../src/studio/MonteurCreation');
  render(<MemoryRouter><MonteurCreation /></MemoryRouter>);
  await waitFor(() => expect(screen.getAllByTestId('monteur-categorie').length).toBeGreaterThan(0));
}

async function ouvrirModele(nom: string) {
  // Les catégories sont en accordéon : on ouvre celle qui contient le modèle.
  // L'ouverture est exclusive, donc on ouvre chaque catégorie une par une.
  for (const categorie of screen.getAllByTestId('monteur-categorie')) {
    const bouton = categorie.querySelector('button')!;
    if (bouton.getAttribute('aria-expanded') !== 'true') fireEvent.click(bouton);
    if (categorie.querySelector('[data-testid="monteur-liste-modeles"]')?.textContent?.includes(nom)) break;
  }
  const carte = await screen.findByText(nom);
  fireEvent.click(carte);
}

describe('Studio — l’espace de travail est là dès l’entrée', () => {
  it('affiche la colonne gauche, le centre et la barre basse sans étape intermédiaire', async () => {
    await monter();

    const colonne = screen.getByTestId('monteur-selecteur');
    const centre = screen.getByTestId('monteur-apercu');
    const barre = screen.getByTestId('monteur-barre-basse');
    expect(colonne).toBeTruthy();
    expect(centre).toBeTruthy();
    expect(barre).toBeTruthy();

    // Le centre invite à créer, la barre propose de générer.
    expect(within(centre).getByText(/Choisissez un modèle/)).toBeTruthy();
    expect(within(barre).getByTestId('monteur-generer').textContent).toContain('Générer');
    // Le format est proposé dans la colonne gauche.
    expect(within(colonne).getByText('Format')).toBeTruthy();
    expect(within(colonne).getByRole('button', { name: '9:16' })).toBeTruthy();
    // Aucune fiche ne s'ouvre sous la liste.
    expect(screen.queryByTestId('monteur-fiche')).toBeNull();
  });

  it('choisir une catégorie affiche ses modèles dessous', async () => {
    await monter();
    const categories = screen.getAllByTestId('monteur-categorie');
    const ouverte = categories.find((categorie) => categorie.querySelector('[data-testid="monteur-liste-modeles"]'))
      ?? categories[0];
    if (!ouverte.querySelector('[data-testid="monteur-liste-modeles"]')) fireEvent.click(ouverte.querySelector('button')!);
    const liste = ouverte.querySelector('[data-testid="monteur-liste-modeles"]');
    expect(liste).not.toBeNull();
    expect(liste!.textContent).toMatch(/Modele (Texte Seul|Video Reference)/);
  });

  it('choisir un modèle reconfigure le centre et la barre basse', async () => {
    await monter();
    await ouvrirModele('Modele Video Reference');

    const centre = screen.getByTestId('monteur-apercu');
    await waitFor(() => expect(centre.textContent).toContain('Modele Video Reference'));

    const barre = screen.getByTestId('monteur-barre-basse');
    // Le prompt devient saisissable dans la barre basse.
    const prompt = within(barre).getByTestId('monteur-prompt');
    fireEvent.change(prompt, { target: { value: 'Un plan de produit' } });
    expect((prompt as HTMLTextAreaElement).value).toBe('Un plan de produit');
    // Les paramètres essentiels du modèle apparaissent (durée, résolution).
    expect(within(barre).getByTestId('monteur-duration')).toBeTruthy();
    expect(within(barre).getByLabelText('Resolution')).toBeTruthy();
    // Les crédits ne sont qu'une mention, jamais un montant.
    expect(within(barre).getByTestId('monteur-credits').textContent).toMatch(/Crédits/);
  });

  it('la zone média n’existe que pour un modèle qui en déclare une', async () => {
    await monter();
    await ouvrirModele('Modele Texte Seul');
    await waitFor(() => expect(screen.getByTestId('monteur-apercu').textContent).toContain('Modele Texte Seul'));
    expect(screen.queryByTestId('monteur-entree-media')).toBeNull();
    // Le prompt reste saisissable pour ce modèle texte-seul.
    expect(screen.getByTestId('monteur-prompt')).toBeTruthy();
  });

  it('un modèle avec entrée vidéo affiche une zone vidéo et accepte un fichier', async () => {
    await monter();
    await ouvrirModele('Modele Video Reference');
    await waitFor(() => expect(screen.getByTestId('monteur-entree-media')).toBeTruthy());

    const zone = screen.getByTestId('monteur-entree-media');
    const champ = zone.querySelector('[data-testid="studio-file-field"]') as HTMLElement;
    expect(champ).not.toBeNull();
    expect(champ.getAttribute('data-file-kind')).toBe('video');
    // Aucun champ URL, aucun champ texte pour l'URL.
    expect(zone.querySelector('input[type="url"]')).toBeNull();
    expect(zone.textContent).toContain('Aucune URL à saisir');

    const input = champ.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.accept).toContain('video/mp4');
    const fichier = new File([new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d])], 'tournage.mp4', { type: 'video/mp4' });
    fireEvent.change(input, { target: { files: [fichier] } });

    await waitFor(() => expect(uploaded).toEqual(['tournage.mp4']));
    // Le fichier est bien pris en compte par la configuration.
    await waitFor(() => expect(zone.textContent).toContain('tournage.mp4'));
    expect(screen.getByTestId('monteur-video-reference').textContent).toContain('1 fichier(s)');
  });

  it('le format suit les ratios du modèle et le libellé du champ média parle du fichier', async () => {
    await monter();
    await ouvrirModele('Modele Video Reference');
    await waitFor(() => expect(screen.getByTestId('monteur-entree-media')).toBeTruthy());

    // Le format actif est toujours un ratio réellement déclaré par la fiche.
    const colonne = screen.getByTestId('monteur-selecteur');
    const ratios = ['16:9', '9:16'];
    const actifs = ratios.filter((ratio) => within(colonne).getByRole('button', { name: ratio }).getAttribute('aria-pressed') === 'true');
    expect(actifs).toHaveLength(1);
    // Et il se change d’un clic, sans quitter l’écran.
    fireEvent.click(within(colonne).getByRole('button', { name: '16:9' }));
    expect(within(colonne).getByRole('button', { name: '16:9' }).getAttribute('aria-pressed')).toBe('true');

    // Un champ média s'annonce comme un fichier, pas comme une « URL ».
    const zone = screen.getByTestId('monteur-entree-media');
    expect(zone.textContent).toContain('Vidéo — fichier importé');
    expect(zone.textContent).not.toMatch(/Video URL/);
  });

  it('un modèle sans champ de description n’affiche pas de faux prompt', async () => {
    await monter();
    await ouvrirModele('Modele Video Seul');
    await waitFor(() => expect(screen.getByTestId('monteur-apercu').textContent).toContain('Modele Video Seul'));

    // Aucun champ texte n'est transformé en prompt : la barre le dit clairement.
    expect(screen.queryByTestId('monteur-prompt')).toBeNull();
    expect(screen.getByTestId('monteur-barre-basse').textContent).toContain('Ce modèle n’attend pas de prompt');
    // La zone média, elle, est bien là.
    expect(screen.getByTestId('monteur-entree-media')).toBeTruthy();
  });

  it('sur téléphone, le tiroir des catégories s’ouvre et se referme sur l’aperçu', async () => {
    await monter();
    // La colonne est un tiroir fermé par défaut sur petit écran.
    const bascule = screen.getByTestId('monteur-basculer-categories');
    expect(bascule.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(bascule);
    expect(screen.getByTestId('monteur-basculer-categories').getAttribute('aria-expanded')).toBe('true');
    // Un retour explicite ramène à l’aperçu.
    fireEvent.click(screen.getByRole('button', { name: /Aperçu/ }));
    expect(screen.getByTestId('monteur-basculer-categories').getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByTestId('monteur-apercu')).toBeTruthy();
  });

  it('générer sans configuration affiche les manques, jamais un écran vide', async () => {
    await monter();
    await ouvrirModele('Modele Video Reference');
    await waitFor(() => expect(screen.getByTestId('monteur-apercu').textContent).toContain('Modele Video Reference'));

    fireEvent.click(screen.getByTestId('monteur-generer'));
    const erreurs = await screen.findByTestId('monteur-erreurs');
    expect(erreurs.textContent).toMatch(/À compléter/);
    expect(erreurs.textContent).toMatch(/Prompt/);
    expect(screen.getByTestId('monteur-apercu').textContent).toMatch(/Votre vidéo apparaîtra ici/);
  });
});
