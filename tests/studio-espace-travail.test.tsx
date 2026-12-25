// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { CatalogueFile, SelectionFile } from '../src/studio/catalogue/types';

/**
 * Espace de travail du Studio, rendu réellement — PHASE 3.2.
 *
 * On monte le vrai composant en mode aperçu avec le catalogue réel et la
 * sélection commerciale réelle (lus par fetch, remplacés ici par le contenu
 * des fichiers publics). Aucun réseau, aucune génération réelle.
 *
 * On vérifie les 14 catégories, leurs effectifs réels, la sélection et le
 * changement de modèle, les paramètres propres à chaque type de création,
 * les champs de prompt et de fichiers de référence, les devis et états des
 * boutons, le manque signalé pour les catégories à faible inventaire, et
 * l'absence de modèle fictif présenté comme opérationnel.
 */
const readJson = <T,>(path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as T;
const catalogue = readJson<CatalogueFile>('../public/catalogue/sorahnex-studio.json');
const selection = readJson<SelectionFile>('../public/catalogue/sorahnex-studio-selection.json');

const uploaded: string[] = [];

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    workspaceId: '22222222-2222-4222-8222-222222222222',
    user: { id: '11111111-1111-4111-8111-111111111111' },
    profile: { display_name: 'Awa' },
    workspace: { id: '22222222-2222-4222-8222-222222222222' },
    quota: { credits: 350 },
    refreshQuota: async () => {},
  }),
}));

vi.mock('../src/lib/api', () => ({
  universalRuntime: async () => ({ models: [], scanned: 0, plan: 'credits' }),
  signedStorageUrl: async () => 'https://exemple.test/signe',
  uploadUniversalInput: async (_workspaceId: string, file: File) => {
    uploaded.push(file.name);
    return `storage://22222222-2222-4222-8222-222222222222/studio-inputs/${file.name}`;
  },
}));

const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
  const url = String(input);
  if (url.includes('sorahnex-studio-selection.json')) {
    return { ok: true, status: 200, json: async () => selection } as Response;
  }
  if (url.includes('sorahnex-studio.json')) {
    return { ok: true, status: 200, json: async () => catalogue } as Response;
  }
  return { ok: false, status: 404, json: async () => ({}) } as Response;
});

beforeEach(() => {
  uploaded.length = 0;
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const CATEGORIES = selection.categories.map((category) => category.key).sort((a, b) => {
  const order = [
    'image-generation', 'image-editing', 'video-generation', 'video-from-image', 'video-editing',
    'audio', 'lipsync-avatar', 'image-to-3d', 'text-to-3d', 'training', 'text-assistant', 'llm',
    'lora', 'other',
  ];
  return order.indexOf(a) - order.indexOf(b);
});

const LIBELLES: Record<string, string> = {
  'image-generation': 'Texte vers Image',
  'image-editing': 'Édition d’image',
  'video-generation': 'Texte vers Vidéo',
  'video-from-image': 'Image vers Vidéo',
  'video-editing': 'Montage vidéo',
  audio: 'Audio et Voix',
  'lipsync-avatar': 'Avatars et Lipsync',
  'image-to-3d': 'Image vers 3D',
  'text-to-3d': 'Texte vers 3D',
  training: 'Entraînement LoRA',
  'text-assistant': 'Génération de texte',
  llm: 'LLM et Assistants IA',
  lora: 'Styles et Visages LoRA',
  other: 'Autres outils IA',
};

const EFFECTIF_ATTENDU: Record<string, number> = {
  'image-generation': 20,
  'image-editing': 20,
  'video-generation': 18,
  'video-from-image': 20,
  'video-editing': 9,
  audio: 20,
  'lipsync-avatar': 16,
  'image-to-3d': 7,
  'text-to-3d': 3,
  training: 11,
  lora: 15,
  'text-assistant': 20,
  llm: 20,
  other: 3,
};

async function monter() {
  const { default: MonteurCreation } = await import('../src/studio/MonteurCreation');
  render(<MemoryRouter><MonteurCreation preview /></MemoryRouter>);
  await waitFor(() => expect(screen.getAllByTestId('studio-category').length).toBe(14));
  await waitFor(() => expect(screen.getByTestId('studio-modele-actif')).toBeTruthy());
  // Laisse le brouillon initial du modèle s'initialiser avant toute saisie.
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function rail() {
  return screen.getByTestId('monteur-selecteur');
}

function boutonCategorie(key: string) {
  return rail().querySelector(`[data-category-key="${key}"]`) as HTMLElement;
}

async function ouvrirCategorie(key: string) {
  fireEvent.click(boutonCategorie(key));
  await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(LIBELLES[key]));
}

function modeles() {
  return screen.getByTestId('studio-modeles');
}

function champFichier(kind?: 'image' | 'video' | 'audio') {
  const zone = screen.getByTestId('monteur-entree-media');
  const selector = kind
    ? `[data-testid="studio-file-field"][data-file-kind="${kind}"]`
    : '[data-testid="studio-file-field"]';
  const champ = zone.querySelector(selector) as HTMLElement;
  expect(champ, `champ fichier attendu${kind ? ` (${kind})` : ''}`).not.toBeNull();
  return { zone, champ };
}

function fichierImage(nom = 'reference.png') {
  return new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], nom, { type: 'image/png' });
}

function fichierAudio(nom = 'voix.mp3') {
  return new File([new Uint8Array([73, 68, 51, 3, 0, 0, 0, 0, 0, 0])], nom, { type: 'audio/mpeg' });
}

async function remplirPrompt(valeur: string) {
  fireEvent.change(screen.getByTestId('monteur-prompt'), { target: { value: valeur } });
}

async function cliquerModele(nom: RegExp) {
  const carte = within(modeles()).getByRole('button', { name: nom });
  fireEvent.click(carte);
  await waitFor(() => expect(screen.getByTestId('studio-modele-actif').textContent).toMatch(nom));
  // Changer de modèle réinitialise le brouillon : attendre le nouveau formulaire.
  await waitFor(() => {
    const champ = screen.queryByTestId('monteur-prompt') as HTMLTextAreaElement | null;
    if (champ) expect(champ.value).toBe('');
  });
  return carte;
}

function generer() {
  return screen.getByTestId('monteur-generer') as HTMLButtonElement;
}

describe('Studio — 14 catégories réelles, aucun modèle fictif', () => {
  it('affiche le rail des 14 catégories, les trois zones et la bannière d’aperçu', async () => {
    await monter();

    expect(fetchMock).toHaveBeenCalledWith('/catalogue/sorahnex-studio.json', expect.anything());
    expect(fetchMock).toHaveBeenCalledWith('/catalogue/sorahnex-studio-selection.json', expect.anything());

    // Les 14 catégories sont présentes, dans l'ordre demandé, avec leur icône et leur compteur.
    const boutons = within(rail()).getAllByTestId('studio-category');
    expect(boutons).toHaveLength(14);
    expect(boutons.map((bouton) => bouton.getAttribute('data-category-key'))).toEqual(CATEGORIES);
    expect(boutons.map((bouton) => bouton.querySelector('span.min-w-0')?.textContent)).toEqual(CATEGORIES.map((key) => LIBELLES[key]));
    for (const bouton of boutons) {
      expect(bouton.querySelector('svg')).not.toBeNull();
      expect(bouton.querySelector('span.min-w-0')?.textContent).not.toBe('');
    }

    // Trois zones et barre mobile, sans étape intermédiaire.
    expect(screen.getByTestId('monteur-selecteur')).toBeTruthy();
    expect(screen.getByTestId('studio-composer')).toBeTruthy();
    expect(screen.getByTestId('monteur-apercu')).toBeTruthy();
    expect(screen.getByTestId('monteur-barre-basse')).toBeTruthy();
    expect(screen.getByTestId('studio-history')).toBeTruthy();
    expect(screen.queryByTestId('monteur-fiche')).toBeNull();

    // La bannière rappelle qu'aucune génération réelle n'a lieu.
    expect(screen.getByText(/Aperçu visuel du Studio/)).toBeTruthy();
    expect(screen.getAllByText(/aucune génération réelle, aucun débit/).length).toBeGreaterThan(0);

    // Première catégorie par défaut : Texte vers Image, avec 20 modèles sélectionnés.
    expect(screen.getByRole('heading', { level: 1, name: 'Texte vers Image' })).toBeTruthy();
    expect(screen.getByTestId('studio-category-count').textContent).toContain('20 modèles sélectionnés');
    expect(screen.getByTestId('studio-category-state').textContent).toBe('Sélection commerciale');

    // Les modèles affichés sont réels : aucun identifiant d'exemple, aucun statut « Disponible ».
    const cartes = within(modeles()).getAllByTestId('monteur-model-card');
    expect(cartes).toHaveLength(6);
    const idsReels = new Set([...catalogue.models, ...(selection.catalogue_complements ?? [])].map((model) => model.id));
    for (const carte of cartes) {
      const id = carte.getAttribute('data-model-id') ?? '';
      expect(id.startsWith('apercu-')).toBe(false);
      expect(idsReels.has(id), id).toBe(true);
      expect(carte.getAttribute('data-model-status')).toBe('verification');
      expect(within(carte).getByTestId('studio-model-status').textContent).toBe('En vérification');
    }
    expect(within(screen.getByTestId('studio-composer')).queryByText('Disponible')).toBeNull();
    expect(screen.getByTestId('studio-modele-actif').textContent).toContain('En vérification');
    expect(within(rail()).getByText('Crédits Studio')).toBeTruthy();
    expect(within(rail()).getByText('350')).toBeTruthy();

    // Les compléments récents (Nano Banana 3) sont bien exposés.
    expect(within(modeles()).getByRole('button', { name: /Nano Banana 3/ })).toBeTruthy();
  });

  it('les 14 catégories gardent le workspace ouvert, leur effectif réel et l’état de préparation', async () => {
    await monter();
    for (const key of CATEGORIES) {
      await ouvrirCategorie(key);
      const attendu = EFFECTIF_ATTENDU[key];
      expect(screen.getByTestId('studio-category-count').textContent).toContain(`${attendu} modèle${attendu > 1 ? 's' : ''} sélectionné${attendu > 1 ? 's' : ''}`);

      if (attendu < 10) {
        expect(screen.getByTestId('studio-category-state').textContent).toBe('Sélection en préparation');
        const alerte = screen.getByTestId('studio-selection-insuffisante');
        expect(alerte.textContent).toContain(`${attendu} modèle${attendu > 1 ? 's' : ''} réel${attendu > 1 ? 's' : ''} sur 10 minimums`);
        expect(alerte.textContent).toContain('Aucun modèle fictif n’est ajouté.');
        expect(boutonCategorie(key).getAttribute('data-category-state')).toBe('preparing');
      } else {
        expect(screen.getByTestId('studio-category-state').textContent).toBe('Sélection commerciale');
        expect(screen.queryByTestId('studio-selection-insuffisante')).toBeNull();
        expect(boutonCategorie(key).getAttribute('data-category-state')).toBe('complete');
      }

      // Le même espace reste ouvert : modèles réels, modèle actif, aperçu et devis présents.
      const cartes = within(modeles()).getAllByTestId('monteur-model-card');
      expect(cartes.length).toBe(Math.min(6, attendu));
      const carteActive = cartes.find((carte) => carte.getAttribute('aria-pressed') === 'true');
      expect(carteActive, `${key} : modèle actif`).toBeTruthy();
      const idActif = carteActive!.getAttribute('data-model-id') ?? '';
      expect(selection.models.some((model) => model.id === idActif && model.category === key), idActif).toBe(true);
      if (key === 'video-editing') {
        // Les modèles Extend sont hors navigation, accessibles depuis un résultat vidéo.
        expect(within(modeles()).queryByText(/Video Extend/)).toBeNull();
      }
      expect(idActif.startsWith('apercu-')).toBe(false);
      expect(screen.getByTestId('studio-modele-actif').textContent).toContain('En vérification');
      expect(screen.getByTestId('monteur-apercu')).toBeTruthy();
      expect(screen.getByTestId('studio-composer')).toBeTruthy();
      expect(screen.queryByTestId('monteur-fiche')).toBeNull();
      // Aucun champ URL : les références sont des fichiers.
      expect(screen.getByTestId('monteur-selecteur').querySelectorAll('input[type="url"]').length).toBe(0);
      expect(screen.getByTestId('studio-composer').querySelectorAll('input[type="url"]').length).toBe(0);
    }
  });
});

describe('Studio — paramètres, prompt, fichiers, devis et bouton par catégorie', () => {
  it('Texte vers Image : prompt, résolution, ni durée ni URL, devis 4 crédits, changement de modèle', async () => {
    await monter();
    expect(screen.getByTestId('studio-prompt').textContent).toContain('Décrivez votre image');
    expect(screen.queryByTestId('monteur-duration')).toBeNull();
    expect(screen.queryByTestId('monteur-entree-media')).toBeNull();
    expect(within(screen.getByTestId('studio-resolution')).getByRole('button', { name: '1K' })).toBeTruthy();
    expect(within(screen.getByTestId('studio-resolution')).getByRole('button', { name: '4K' })).toBeTruthy();
    expect(screen.getByTestId('studio-composer').querySelectorAll('input[type="url"]').length).toBe(0);

    expect(generer().disabled).toBe(true);
    expect(screen.getByTestId('studio-issue').textContent).toMatch(/Décrivez votre création/);

    await remplirPrompt('Portrait studio lumineux, fond neutre');
    await waitFor(() => expect(generer().disabled).toBe(false));
    expect(generer().textContent).toContain('Générer · 4 crédits');
    const devis = screen.getByTestId('studio-quote');
    expect(devis.textContent).toContain('Exemple');
    expect(within(devis).getByTestId('monteur-credits').textContent).toContain('4 crédits');

    // Nano Banana 3 (complément réel) : 8K disponible, toujours sans URL.
    // Changer de modèle réinitialise le brouillon : la description redevient requise.
    await cliquerModele(/Nano Banana 3/);
    expect(within(screen.getByTestId('studio-resolution')).getByRole('button', { name: '8K' })).toBeTruthy();
    expect(screen.getByTestId('studio-composer').querySelectorAll('input[type="url"]').length).toBe(0);
    expect(generer().disabled).toBe(true);
    await remplirPrompt('Portrait studio lumineux, fond neutre');
    await new Promise((r) => setTimeout(r, 100));
        await waitFor(() => expect(generer().disabled).toBe(false));
    expect(generer().textContent).toContain('Générer · 4 crédits');
  });

  it('Édition d’image : fichier image de référence obligatoire, prompt et devis', async () => {
    await monter();
    await ouvrirCategorie('image-editing');
    expect(screen.getByTestId('studio-prompt').textContent).toContain('Décrivez votre image');
    expect(screen.queryByTestId('monteur-duration')).toBeNull();

    const { zone, champ } = champFichier();
    expect(champ.getAttribute('data-file-kind')).toBe('image');
    expect((champ.querySelector('input[type="file"]') as HTMLInputElement).accept).toContain('image/png');
    expect(zone.querySelector('input[type="url"]')).toBeNull();
    expect(zone.textContent).toContain('Aucune URL à saisir');

    await remplirPrompt('Remplacer le fond par un décor clair');
    await waitFor(() => expect(screen.getByTestId('studio-issue').textContent).toMatch(/Images de référence/));
    expect(generer().disabled).toBe(true);

    fireEvent.change(champ.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [fichierImage('fond.png')] },
    });
    await waitFor(() => expect(uploaded).toEqual(['fond.png']));
    await waitFor(() => expect(zone.textContent).toContain('fond.png'));
    await waitFor(() => expect(generer().disabled).toBe(false));
    expect(generer().textContent).toContain('Générer · 4 crédits');
  });

  it('Texte vers Vidéo : durée, format, résolution, options réelles, exemples et devis qui suit la durée', async () => {
    await monter();
    await ouvrirCategorie('video-generation');
    expect(screen.getByTestId('studio-prompt').textContent).toContain('Décrivez votre vidéo');
    expect(screen.getByTestId('studio-prompt').textContent).toContain('Exemples de prompts');

    const slider = within(screen.getByTestId('monteur-duration')).getByRole('slider') as HTMLInputElement;
    expect(slider.min).toBe('1');
    expect(slider.max).toBe('15');
    expect(slider.value).toBe('5');
    expect(within(screen.getByTestId('studio-resolution')).getByRole('button', { name: '720p' })).toBeTruthy();
    expect(within(screen.getByTestId('studio-resolution')).getByRole('button', { name: '1080p' })).toBeTruthy();
    expect(within(screen.getByTestId('studio-format')).getByRole('button', { name: '16:9' })).toBeTruthy();
    expect(screen.getByTestId('monteur-param-seed')).toBeTruthy();

    // Pixverse V6 T2v ne déclare pas de graine : le réglage disparaît.
    await cliquerModele(/Pixverse V6 T2v/);
    expect(screen.queryByTestId('monteur-param-seed')).toBeNull();
    expect(within(screen.getByTestId('studio-resolution')).getByRole('button', { name: '360p' })).toBeTruthy();

    expect(generer().disabled).toBe(true);
    await remplirPrompt('Un plan produit en lumière naturelle');
    await waitFor(() => expect(generer().textContent).toContain('Générer · 8 crédits'));
    expect(generer().disabled).toBe(false);

    // Le devis d'exemple suit la durée réelle choisie (10 s → 16 crédits).
    fireEvent.change(within(screen.getByTestId('monteur-duration')).getByRole('slider'), { target: { value: '10' } });
    await waitFor(() => expect(generer().textContent).toContain('Générer · 16 crédits'));
    expect(within(screen.getByTestId('studio-quote')).getByTestId('monteur-credits').textContent).toContain('16 crédits');
    expect(screen.getByTestId('studio-quote').textContent).toContain('334 crédits');
  });

  it('Image vers Vidéo : image de départ par fichier, prompt, devis et retrait du fichier', async () => {
    await monter();
    await ouvrirCategorie('video-from-image');
    await cliquerModele(/Pixverse V6 Transition/);
    expect(screen.getByTestId('studio-prompt').textContent).toContain('Décrivez le mouvement');

    const { zone, champ } = champFichier();
    expect(champ.getAttribute('data-file-kind')).toBe('image');
    expect(champ.querySelector('input[type="url"]')).toBeNull();
    expect(generer().disabled).toBe(true);
    expect(screen.getByTestId('studio-issue').textContent).toMatch(/Décrivez votre création/);

    fireEvent.change(champ.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [fichierImage('portrait.png')] },
    });
    await waitFor(() => expect(zone.textContent).toContain('portrait.png'));
    await waitFor(() => expect(uploaded).toContain('portrait.png'));
    // Fichier seul : la description reste obligatoire.
    expect(generer().disabled).toBe(true);
    expect(screen.getByTestId('studio-issue').textContent).toMatch(/Décrivez votre création/);

    await remplirPrompt('Le personnage tourne doucement la tête, caméra fixe');
    await waitFor(() => expect(generer().disabled).toBe(false));
    expect(generer().textContent).toContain('Générer · 8 crédits');
    expect(within(screen.getByTestId('studio-quote')).getByTestId('monteur-credits').textContent).toContain('8 crédits');

    fireEvent.click(within(champ).getByRole('button', { name: /Retirer le fichier Image de départ/ }));
    await waitFor(() => expect(generer().disabled).toBe(true));
    expect(screen.getByTestId('studio-issue').textContent).toMatch(/Image de départ/);
  });

  it('Montage vidéo : uniquement le montage dans la navigation, sans modèle Extend', async () => {
    await monter();
    await ouvrirCategorie('video-editing');

    // 1er modèle de montage : Seedance 2 Motion Control, durée réelle 4–15 s, vidéo requise.
    expect(screen.getByTestId('studio-prompt').textContent).toContain('Décrivez la modification');
    let { champ } = champFichier();
    expect(champ.getAttribute('data-file-kind')).toBe('video');
    expect((champ.querySelector('input[type="file"]') as HTMLInputElement).accept).toContain('video/mp4');
    const slider = within(screen.getByTestId('monteur-duration')).getByRole('slider') as HTMLInputElement;
    expect(slider.min).toBe('4');
    expect(slider.max).toBe('15');
    expect(screen.getByTestId('studio-issue').textContent).toMatch(/Vidéo source/);
    expect(generer().disabled).toBe(true);
    // Aucun modèle Extend dans la catégorie : il est proposé depuis un résultat vidéo.
    expect(within(modeles()).queryByText(/Extend/)).toBeNull();
    expect(screen.queryByTestId('studio-extend-action')).toBeNull();

    // Filtre puis Seedance 2.5 Video Edit : description obligatoire + vidéo source.
    fireEvent.change(within(modeles()).getByLabelText('Filtrer les modèles'), { target: { value: 'Video Edit' } });
    await waitFor(() => expect(
      within(modeles()).getAllByTestId('monteur-model-card').some((carte) => carte.getAttribute('data-model-id') === 'seedance-2.5-video-edit'),
    ).toBe(true));
    await cliquerModele(/Seedance 2\.5 Video Edit/);
    expect(screen.getByTestId('studio-prompt').textContent).toContain('Décrivez la modification');
    const label = screen.getByTestId('studio-prompt').querySelector('label') as HTMLElement;
    expect(label.textContent).toContain('*');
    ({ champ } = champFichier());
    expect(champ.getAttribute('data-file-kind')).toBe('video');
    await remplirPrompt('Retire l’élément au centre et stabilise l’image');
    await waitFor(() => expect(screen.getByTestId('studio-issue').textContent).toMatch(/Vidéo source/));
    expect(generer().disabled).toBe(true);
  });

  it('Audio et Voix : prompt, voix déclarée, ni durée ni fichier requis, devis 3 crédits', async () => {
    await monter();
    await ouvrirCategorie('audio');
    await cliquerModele(/Elevenlabs V4 Turbo/);
    expect(screen.getByTestId('studio-prompt').textContent).toContain('Texte ou consigne audio');
    expect(screen.queryByTestId('monteur-duration')).toBeNull();
    expect(screen.queryByTestId('monteur-entree-media')).toBeNull();
    expect(generer().disabled).toBe(true);

    // Voix déclarée par la fiche : options réelles, dépliées dans « Options avancées ».
    fireEvent.click(within(screen.getByTestId('studio-reglages')).getByRole('button', { name: /Options avancées/ }));
    await waitFor(() => expect(screen.getByTestId('monteur-param-voice_id')).toBeTruthy());

    await remplirPrompt('Voix posée et chaleureuse pour une publicité de 10 secondes');
    await waitFor(() => expect(generer().disabled).toBe(false));
    expect(generer().textContent).toContain('Générer · 3 crédits');
    expect(within(screen.getByTestId('studio-quote')).getByTestId('monteur-credits').textContent).toContain('3 crédits');
  });

  it('Avatars et Lipsync : audio puis image selon le modèle, aucun champ URL, devis 3 crédits', async () => {
    await monter();
    await ouvrirCategorie('lipsync-avatar');
    expect(screen.getByTestId('studio-prompt').textContent).toContain('Texte ou consigne audio');
    // 1er modèle : LTX 2 19b Lipsync → pas de durée, prompt optionnel, audio seul obligatoire.
    expect(screen.queryByTestId('monteur-duration')).toBeNull();
    expect(screen.getByTestId('studio-prompt').querySelector('label')?.textContent).toBe('Texte ou consigne audio');
    expect(within(screen.getByTestId('studio-resolution')).getByRole('button', { name: '1080p' })).toBeTruthy();
    let { zone, champ } = champFichier('audio');
    expect(champ.getAttribute('data-file-kind')).toBe('audio');
    expect(zone.querySelector('input[type="url"]')).toBeNull();
    expect(screen.getByTestId('studio-issue').textContent).toMatch(/Audio source/);
    expect(generer().disabled).toBe(true);

    fireEvent.change(champ.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [fichierAudio('voix.mp3')] },
    });
    await waitFor(() => expect(zone.textContent).toContain('voix.mp3'));
    await waitFor(() => expect(generer().disabled).toBe(false));
    expect(generer().textContent).toContain('Générer · 3 crédits');

    // Wan2.2 Speech To Video : audio ET image requis, résolutions 480p/720p seulement.
    await cliquerModele(/Wan2\.2 Speech To Video/);
    expect(screen.queryByTestId('monteur-duration')).toBeNull();
    expect(within(screen.getByTestId('studio-resolution')).getByRole('button', { name: '480p' })).toBeTruthy();
    expect(within(screen.getByTestId('studio-resolution')).queryByRole('button', { name: '1080p' })).toBeNull();
    const image = champFichier('image');
    expect(image.champ.getAttribute('data-file-kind')).toBe('image');
    expect(screen.getByTestId('studio-issue').textContent).toMatch(/Audio source/);
    expect(generer().disabled).toBe(true);

    fireEvent.change(image.champ.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [fichierImage('visage.png')] },
    });
    await waitFor(() => expect(image.zone.textContent).toContain('visage.png'));
    const audio = champFichier('audio');
    fireEvent.change(audio.champ.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [fichierAudio('voix-2.mp3')] },
    });
    await waitFor(() => expect(audio.zone.textContent).toContain('voix-2.mp3'));
    await waitFor(() => expect(generer().disabled).toBe(false));
    expect(generer().textContent).toContain('Générer · 3 crédits');
  });

  it('Image vers 3D : sélection insuffisante signalée (7/10), images de référence obligatoires, devis 3 crédits', async () => {
    await monter();
    await ouvrirCategorie('image-to-3d');
    const alerte = screen.getByTestId('studio-selection-insuffisante');
    expect(alerte.textContent).toContain('7 modèles réels sur 10 minimums');
    expect(alerte.textContent).toContain('Aucun modèle fictif n’est ajouté.');
    // Tripo3d H31 Multiview To 3d : pas de prompt, images_list obligatoire.
    expect(screen.queryByTestId('studio-prompt')).toBeNull();
    expect(screen.queryByTestId('monteur-duration')).toBeNull();
    expect(screen.getByTestId('studio-issue').textContent).toMatch(/Images de référence/);

    const { zone, champ } = champFichier();
    expect(champ.getAttribute('data-file-kind')).toBe('image');
    expect(zone.querySelector('input[type="url"]')).toBeNull();
    fireEvent.change(champ.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [fichierImage('objet.png')] },
    });
    await waitFor(() => expect(zone.textContent).toContain('objet.png'));
    await waitFor(() => expect(generer().disabled).toBe(false));
    expect(generer().textContent).toContain('Générer · 3 crédits');
    expect(within(screen.getByTestId('studio-quote')).getByTestId('monteur-credits').textContent).toContain('3 crédits');
    // Plus de 6 options : les réglages non essentiels sont repliés, pas inventés.
    expect(within(screen.getByTestId('studio-reglages')).getByRole('button', { name: /Options avancées/ })).toBeTruthy();
  });

  it('Texte vers 3D : sélection insuffisante signalée (3/10), prompt seul obligatoire, devis 3 crédits', async () => {
    await monter();
    await ouvrirCategorie('text-to-3d');
    expect(screen.getByTestId('studio-selection-insuffisante').textContent).toContain('3 modèles réels sur 10 minimums');
    expect(within(modeles()).getAllByTestId('monteur-model-card')).toHaveLength(3);
    await cliquerModele(/Meshy 6 Text To 3d/);
    expect(screen.getByTestId('studio-prompt').textContent).toContain('Décrivez votre objet 3D');
    expect(screen.queryByTestId('monteur-duration')).toBeNull();
    expect(screen.queryByTestId('monteur-entree-media')).toBeNull();
    expect(generer().disabled).toBe(true);

    await remplirPrompt('Une lampe design en métal brossé, socle rond');
    await waitFor(() => expect(generer().disabled).toBe(false));
    expect(generer().textContent).toContain('Générer · 3 crédits');
  });

  it('Entraînement LoRA : prompt, image d’entraînement et durée déclarée', async () => {
    await monter();
    await ouvrirCategorie('training');
    expect(screen.getByTestId('studio-prompt').textContent).toContain('Décrivez le style ou le visage à entraîner');
    // Wan2.1 Lora I2v : prompt + image_url requis, durée 5–10 s (pas de 5).
    const slider = within(screen.getByTestId('monteur-duration')).getByRole('slider') as HTMLInputElement;
    expect(slider.min).toBe('5');
    expect(slider.max).toBe('10');
    const { zone, champ } = champFichier();
    expect(champ.getAttribute('data-file-kind')).toBe('image');
    expect(screen.getByTestId('studio-issue').textContent).toMatch(/Décrivez votre création/);

    await remplirPrompt('Style aquarelle douce, portraits lumineux');
    await waitFor(() => expect(screen.getByTestId('studio-issue').textContent).toMatch(/Image de départ/));
    fireEvent.change(champ.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [fichierImage('modele.png')] },
    });
    await waitFor(() => expect(zone.textContent).toContain('modele.png'));
    await waitFor(() => expect(generer().disabled).toBe(false));
    expect(generer().textContent).toMatch(/Générer · \d+ crédits?/);
  });

  it('LoRA Trainer : champ URL ZIP HTTPS public, validation et déblocage du devis', async () => {
    await monter();
    await ouvrirCategorie('training');
    await cliquerModele(/Flux 1 Dev Style Lora Trainer/);
    const champ = screen.getByTestId('monteur-public-link-dataset');
    const input = champ.querySelector('input') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.getAttribute('inputmode')).toBe('url');
    expect(input.closest('label')?.textContent?.includes('*')).toBe(true);
    expect(screen.queryByTestId('studio-prompt')).toBeNull();
    expect(generer().disabled).toBe(true);

    fireEvent.change(input, { target: { value: 'http://cdn.example.com/train.zip' } });
    await waitFor(() => expect(champ.textContent).toContain('Lien HTTPS public requis'));
    expect(generer().disabled).toBe(true);

    fireEvent.change(input, { target: { value: 'https://cdn.example.com/train.zip' } });
    await waitFor(() => expect(generer().disabled).toBe(false));
    expect(generer().textContent).toMatch(/Générer · \d+ crédits?/);
  });

  it('Styles et Visages LoRA : prompt, durée 3–15 s et LoRA déclaré dans les options avancées', async () => {
    await monter();
    await ouvrirCategorie('lora');
    expect(screen.getByTestId('studio-prompt').textContent).toContain('Décrivez la création avec votre style');
    const slider = within(screen.getByTestId('monteur-duration')).getByRole('slider') as HTMLInputElement;
    expect(slider.min).toBe('3');
    expect(slider.max).toBe('15');
    fireEvent.click(within(screen.getByTestId('studio-reglages')).getByRole('button', { name: /Options avancées/ }));
    await waitFor(() => expect(screen.getByTestId('monteur-param-loras')).toBeTruthy());
    // Références facultatives déclarées par la fiche : fichiers uniquement, jamais d'URL.
    expect(screen.getByTestId('monteur-entree-media').querySelector('input[type="url"]')).toBeNull();

    expect(generer().disabled).toBe(true);
    await remplirPrompt('Portrait d’un personnage dans une rue enneigée, style aquarelle');
    await waitFor(() => expect(generer().disabled).toBe(false));
    expect(generer().textContent).toMatch(/Générer · \d+ crédits?/);
  });

  it('Génération de texte : vidéo source par fichier pour le captioner, prompt et options pour le modèle texte', async () => {
    await monter();
    await ouvrirCategorie('text-assistant');
    // Molmo2 Video Captioner : vidéo requise, pas de prompt écrit.
    expect(screen.getByTestId('studio-modele-actif').textContent).toContain('Molmo2 Video Captioner');
    expect(screen.queryByTestId('studio-prompt')).toBeNull();
    let { zone, champ } = champFichier();
    expect(champ.getAttribute('data-file-kind')).toBe('video');
    expect(zone.querySelector('input[type="url"]')).toBeNull();
    expect(screen.getByTestId('studio-issue').textContent).toMatch(/Vidéo source/);

    // Neuraldaredevil 8b Abliterated : prompt requis, système et tokens déclarés.
    await cliquerModele(/Neuraldaredevil 8b Abliterated/);
    expect(screen.getByTestId('studio-prompt').textContent).toContain('Rédigez votre demande');
    expect(screen.queryByTestId('monteur-entree-media')).toBeNull();
    expect(screen.queryByTestId('monteur-duration')).toBeNull();
    expect(screen.getByTestId('monteur-param-max_tokens')).toBeTruthy();
    expect(generer().disabled).toBe(true);

    await remplirPrompt('Rédige une fiche produit claire pour un sérum naturel');
    await waitFor(() => expect(generer().disabled).toBe(false));
    expect(generer().textContent).toContain('Générer · 1 crédit');
  });

  it('LLM et Assistants IA : prompt, image facultative par fichier, devis 1 crédit', async () => {
    await monter();
    await ouvrirCategorie('llm');
    expect(screen.getByTestId('studio-prompt').textContent).toContain('Posez votre question ou donnez une consigne');
    expect(screen.queryByTestId('monteur-duration')).toBeNull();
    const { champ } = champFichier();
    expect(champ.getAttribute('data-file-kind')).toBe('image');
    expect(screen.getByTestId('studio-composer').querySelectorAll('input[type="url"]').length).toBe(0);

    expect(generer().disabled).toBe(true);
    await remplirPrompt('Explique simplement le fonctionnement d’un devis en crédits');
    await waitFor(() => expect(generer().disabled).toBe(false));
    expect(generer().textContent).toContain('Générer · 1 crédit');
    expect(within(screen.getByTestId('studio-quote')).getByTestId('monteur-credits').textContent).toContain('1 crédit');
  });

  it('Autres outils IA : sélection élargie (3/10), audio source obligatoire, devis d’exemple', async () => {
    await monter();
    await ouvrirCategorie('other');
    expect(screen.getByTestId('studio-selection-insuffisante').textContent).toContain('3 modèles réels sur 10 minimums');
    expect(screen.getByTestId('studio-selection-insuffisante').textContent).toContain('Inventaire réel : 17 modèles.');
    const cartesOther = within(modeles()).getAllByTestId('monteur-model-card');
    expect(cartesOther).toHaveLength(3);
    expect(cartesOther.some((carte) => carte.getAttribute('data-model-id') === 'ocr-recognize-text')).toBe(true);
    expect(cartesOther.some((carte) => carte.getAttribute('data-model-id') === 'moderate-video')).toBe(true);
    expect(screen.getByTestId('studio-modele-actif').textContent).toContain('Openai Whisper');
    expect(screen.queryByTestId('monteur-duration')).toBeNull();

    const { zone, champ } = champFichier();
    expect(champ.getAttribute('data-file-kind')).toBe('audio');
    expect(screen.getByTestId('studio-issue').textContent).toMatch(/Audio source/);
    expect(generer().disabled).toBe(true);

    fireEvent.change(champ.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [fichierAudio('entretien.mp3')] },
    });
    await waitFor(() => expect(zone.textContent).toContain('entretien.mp3'));
    await waitFor(() => expect(generer().disabled).toBe(false));
    // Devis d'exemple fondé sur la catégorie canonique audio de la fiche.
    expect(generer().textContent).toContain('Générer · 3 crédits');
  });
});

describe('Studio — aperçu, historique et mobile', () => {
  it('générer en aperçu montre la progression puis un résultat étiqueté et l’ajoute à l’historique', async () => {
    await monter();
    await ouvrirCategorie('video-generation');
    await remplirPrompt('Un plan produit en lumière naturelle');
    await waitFor(() => expect(generer().textContent).toContain('Générer · 8 crédits'));
    expect(generer().disabled).toBe(false);

    fireEvent.click(generer());
    await waitFor(() => expect(screen.getByTestId('monteur-apercu').textContent).toContain('Aperçu de la génération'));
    await screen.findByText('Résultat d’exemple', {}, { timeout: 5000 });

    const historique = screen.getByTestId('studio-history');
    expect(within(historique).getByText('Pixverse V6 Max Text To Video — Texte vers Vidéo')).toBeTruthy();
  });

  it('Extend contextuel : action sur un résultat vidéo, panneau compatible, devis exemple et historique', async () => {
    await monter();
    expect(screen.queryByTestId('studio-extend-action')).toBeNull();
    await ouvrirCategorie('video-generation');
    await remplirPrompt('Un plan produit en lumière naturelle');
    await waitFor(() => expect(generer().disabled).toBe(false));
    fireEvent.click(generer());
    await screen.findByText('Résultat d’exemple', {}, { timeout: 5000 });

    const action = screen.getByTestId('studio-extend-action');
    expect(action.textContent).toContain('Étendre la vidéo');
    fireEvent.click(action);
    const panneau = await screen.findByTestId('studio-extend-panel');
    expect(panneau.textContent).toContain('Source associée');
    // Seuls les modèles Extend réels sont proposés, aucun modèle non Extend.
    const modelesExtend = within(panneau).getAllByTestId('studio-extend-model');
    expect(modelesExtend).toHaveLength(9);
    expect(modelesExtend.every((bouton) => /extend/i.test(bouton.getAttribute('data-model-id') ?? ''))).toBe(true);

    const lancer = within(panneau).getByTestId('studio-extend-launch') as HTMLButtonElement;
    expect(lancer.disabled).toBe(true);
    // La durée du modèle est affichée et le prompt de suite est demandé.
    expect(panneau.textContent).toContain('Durées prises en charge par ce modèle');
    fireEvent.change(within(panneau).getByTestId('studio-extend-prompt'), {
      target: { value: 'Le personnage continue de marcher vers la rue éclairée.' },
    });
    await waitFor(() => expect(within(panneau).getByTestId('studio-extend-credits').textContent).toMatch(/crédit/));
    expect(panneau.textContent).toContain('Exemple');
    await waitFor(() => expect(lancer.disabled).toBe(false));

    // Changer de modèle réinitialise le prompt et met à jour durées et devis.
    fireEvent.click(modelesExtend[1]);
    expect(within(panneau).getByTestId('studio-extend-prompt')).toBeTruthy();
    expect((within(panneau).getByTestId('studio-extend-prompt') as HTMLTextAreaElement).value).toBe('');
    fireEvent.change(within(panneau).getByTestId('studio-extend-prompt'), {
      target: { value: 'La caméra recule doucement dans la rue.' },
    });
    await waitFor(() => expect(within(panneau).getByTestId('studio-extend-credits').textContent).toMatch(/crédit/));

    fireEvent.click(within(panneau).getByTestId('studio-extend-launch'));
    await waitFor(() => expect(screen.queryByTestId('studio-extend-panel')).toBeNull(), { timeout: 2500 });
    const historique = screen.getByTestId('studio-history');
    await waitFor(() => expect(within(historique).getByText(/extension de/)).toBeTruthy());
    // Le nouveau résultat vidéo permet encore d’étendre la vidéo.
    expect(screen.getByTestId('studio-extend-action')).toBeTruthy();
  });

  it('un résultat image n’affiche pas l’action Étendre la vidéo', async () => {
    await monter();
    await ouvrirCategorie('image-generation');
    await remplirPrompt('Un flacon de sérum sur fond clair');
    await waitFor(() => expect(generer().disabled).toBe(false));
    fireEvent.click(generer());
    await screen.findByText('Résultat d’exemple', {}, { timeout: 5000 });
    expect(screen.queryByTestId('studio-extend-action')).toBeNull();
  });

  it('les cartes de modèles affichent le devis d’exemple en aperçu', async () => {
    await monter();
    await ouvrirCategorie('text-assistant');
    const devis = within(modeles()).getAllByTestId('studio-model-quote');
    expect(devis.length).toBeGreaterThan(0);
    expect(devis.some((element) => element.textContent?.startsWith('Exemple · '))).toBe(true);
    expect(devis.every((element) => ['idle', 'ready', 'loading', 'unavailable'].includes(element.getAttribute('data-quote-state') ?? ''))).toBe(true);
  });

  it('les exemples de prompts n’apparaissent que dans les catégories vidéo', async () => {
    await monter();
    expect(screen.queryByText('Exemples de prompts')).toBeNull();
    await ouvrirCategorie('video-generation');
    expect(screen.getByText('Exemples de prompts')).toBeTruthy();
    const zone = screen.getByTestId('studio-prompt');
    fireEvent.click(within(zone).getByRole('button', { name: /Beauté/ }));
    await waitFor(() => expect((screen.getByTestId('monteur-prompt') as HTMLTextAreaElement).value).toContain('sérum cosmétique'));
  });

  it('sur téléphone, le tiroir des catégories garde les 14 entrées et l’espace de création', async () => {
    await monter();
    const bascule = screen.getByTestId('monteur-basculer-categories');
    expect(bascule.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('studio-rail-mobile')).toBeNull();

    fireEvent.click(bascule);
    await waitFor(() => expect(screen.getByTestId('monteur-basculer-categories').getAttribute('aria-expanded')).toBe('true'));
    const tiroir = screen.getByTestId('studio-rail-mobile');
    expect(within(tiroir).getAllByTestId('studio-category')).toHaveLength(14);
    fireEvent.click(tiroir.querySelector('[data-category-key="audio"]') as HTMLElement);

    await waitFor(() => expect(screen.queryByTestId('studio-rail-mobile')).toBeNull());
    expect(screen.getByTestId('monteur-basculer-categories').getAttribute('aria-expanded')).toBe('false');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Audio et Voix' })).toBeTruthy());
    expect(screen.getByTestId('studio-composer').textContent).toContain('Suno Create Music');
    expect(screen.getByTestId('monteur-apercu').textContent).toContain('Suno Create Music');
  });
});
