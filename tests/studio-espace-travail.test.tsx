// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

/**
 * Espace de travail du Studio, rendu réellement.
 *
 * On monte le vrai composant en mode aperçu : données d'exemple, aucun réseau,
 * aucune génération réelle. On vérifie que l'écran affiche dès l'entrée le rail
 * de catégories, la colonne de configuration, la scène d'aperçu, la barre mobile
 * et l'historique, que changer de catégorie reste dans l'espace de création,
 * que chaque modèle n'expose que ses options réelles, et que le devis d'exemple
 * suit les paramètres saisis.
 */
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

beforeEach(() => {
  uploaded.length = 0;
});

afterEach(() => { cleanup(); });

async function monter() {
  const { default: MonteurCreation } = await import('../src/studio/MonteurCreation');
  render(<MemoryRouter><MonteurCreation preview /></MemoryRouter>);
  await waitFor(() => expect(screen.getAllByTestId('studio-category').length).toBeGreaterThan(0));
}

function rail() {
  return screen.getByTestId('monteur-selecteur');
}

async function choisirCategorie(nom: RegExp) {
  fireEvent.click(within(rail()).getByRole('button', { name: nom }));
}

describe('Studio — espace de création unifié (aperçu)', () => {
  it('affiche le rail, la configuration, l’aperçu et la barre mobile sans étape intermédiaire', async () => {
    await monter();

    expect(screen.getByTestId('monteur-selecteur')).toBeTruthy();
    expect(screen.getByTestId('studio-composer')).toBeTruthy();
    expect(screen.getByTestId('monteur-apercu')).toBeTruthy();
    expect(screen.getByTestId('monteur-barre-basse')).toBeTruthy();
    expect(screen.getByTestId('studio-history')).toBeTruthy();
    expect(screen.queryByTestId('monteur-fiche')).toBeNull();

    // La bannière rappelle qu'aucune génération réelle n'a lieu.
    expect(screen.getByText(/Aperçu visuel du Studio/)).toBeTruthy();
    expect(screen.getAllByText(/aucune génération réelle, aucun débit/).length).toBeGreaterThan(0);

    // L'en-tête reste dans la catégorie active, l'aperçu invite à créer.
    expect(screen.getByRole('heading', { level: 1, name: 'Texte → Vidéo' })).toBeTruthy();
    expect(within(screen.getByTestId('monteur-apercu')).getByText(/Votre vidéo apparaîtra ici/)).toBeTruthy();
    expect(within(rail()).getByText('Crédits Studio')).toBeTruthy();
    expect(within(rail()).getByText('350')).toBeTruthy();
  });

  it('liste les catégories publiées et les quatre fonctions réelles de l’espace vidéo', async () => {
    await monter();
    const colonne = rail();
    for (const label of ['Texte → Vidéo', 'Image → Vidéo', 'Montage vidéo', 'Prolonger', 'Texte → Image', 'Audio & Voix', 'Lipsync & Avatars']) {
      expect(within(colonne).getByRole('button', { name: new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) })).toBeTruthy();
    }
    expect(screen.getAllByTestId('studio-category')).toHaveLength(7);
    // La catégorie active est marquée pour les lecteurs d'écran.
    const actives = screen.getAllByTestId('studio-category').filter((item) => item.getAttribute('aria-current') === 'true');
    expect(actives).toHaveLength(1);
    expect(actives[0].textContent).toContain('Texte → Vidéo');
  });

  it('choisir un modèle met à jour la carte active, la scène et le devis d’exemple', async () => {
    await monter();

    const modeles = screen.getByTestId('studio-modeles');
    const cinema = within(modeles).getByRole('button', { name: /Cinéma 1080p/ });
    const mouvement = within(modeles).getByRole('button', { name: /Mouvement fluide/ });
    expect(cinema.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(mouvement);
    await waitFor(() => expect(mouvement.getAttribute('aria-pressed')).toBe('true'));
    expect(cinema.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('monteur-apercu').textContent).toContain('Mouvement fluide');

    // Sans description, aucun devis : le bouton reste bloqué et le manque est dit.
    expect((screen.getByTestId('monteur-generer') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('studio-issue').textContent).toMatch(/Décrivez votre création/);

    // Avec une description, le devis d'exemple suit la durée réelle du modèle (5 s → 8 crédits).
    fireEvent.change(screen.getByTestId('monteur-prompt'), { target: { value: 'Un plan produit en lumière naturelle' } });
    await waitFor(() => expect(screen.getByTestId('monteur-generer').textContent).toContain('Générer · 8 crédits'));
    expect((screen.getByTestId('monteur-generer') as HTMLButtonElement).disabled).toBe(false);
    const devis = screen.getByTestId('studio-quote');
    expect(devis.textContent).toContain('Exemple');
    expect(within(devis).getByTestId('monteur-credits').textContent).toContain('8 crédits');
    expect(devis.textContent).toContain('342 crédits');
  });

  it('générer en aperçu montre la progression puis un résultat d’exemple et l’ajoute à l’historique', async () => {
    await monter();
    fireEvent.change(screen.getByTestId('monteur-prompt'), { target: { value: 'Un plan produit en lumière naturelle' } });
    await waitFor(() => expect(screen.getByTestId('monteur-generer').textContent).toContain('Générer · 10 crédits'));

    fireEvent.click(screen.getByTestId('monteur-generer'));
    await waitFor(() => expect(screen.getByTestId('monteur-apercu').textContent).toContain('Aperçu de la génération'));

    await screen.findByText('Résultat d’exemple', {}, { timeout: 5000 });
    const historique = screen.getByTestId('studio-history');
    expect(within(historique).getByText('Cinéma 1080p — Texte → Vidéo')).toBeTruthy();
  });

  it('Image → Vidéo : la référence se choisit par fichier et le devis d’exemple suit', async () => {
    await monter();
    await choisirCategorie(/Image → Vidéo/);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Image → Vidéo' })).toBeTruthy());

    const modeles = screen.getByTestId('studio-modeles');
    expect(within(modeles).getByRole('button', { name: /Portrait animé/ }).getAttribute('aria-pressed')).toBe('true');
    expect(within(modeles).getByRole('button', { name: /Début et fin/ })).toBeTruthy();

    const zone = screen.getByTestId('monteur-entree-media');
    const champ = zone.querySelector('[data-testid="studio-file-field"]') as HTMLElement;
    expect(champ).not.toBeNull();
    expect(champ.getAttribute('data-file-kind')).toBe('image');
    expect(zone.querySelector('input[type="url"]')).toBeNull();
    expect(zone.textContent).toContain('Aucune URL à saisir');

    const input = champ.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.accept).toContain('image/png');
    const fichier = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'portrait.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [fichier] } });

    await waitFor(() => expect(uploaded).toEqual(['portrait.png']));
    await waitFor(() => expect(zone.textContent).toContain('portrait.png'));
    // Durée réelle du modèle : 5 s → 8 crédits pour l'exemple.
    await waitFor(() => expect(screen.getByTestId('monteur-generer').textContent).toContain('Générer · 8 crédits'));
  });

  it('Prolonger : seulement les durées réelles du modèle et un fichier vidéo requis', async () => {
    await monter();
    await choisirCategorie(/Prolonger/);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Prolonger' })).toBeTruthy());

    const modeles = screen.getByTestId('studio-modeles');
    expect(within(modeles).getByRole('button', { name: /Prolongement vidéo/ }).getAttribute('aria-pressed')).toBe('true');

    const duree = screen.getByTestId('monteur-duration');
    expect(within(duree).getByRole('button', { name: '4 s' })).toBeTruthy();
    expect(within(duree).getByRole('button', { name: '8 s' })).toBeTruthy();
    expect(within(duree).queryByRole('button', { name: '5 s' })).toBeNull();
    expect(within(duree).queryByRole('button', { name: '10 s' })).toBeNull();

    const zone = screen.getByTestId('monteur-entree-media');
    const champ = zone.querySelector('[data-testid="studio-file-field"]') as HTMLElement;
    expect(champ.getAttribute('data-file-kind')).toBe('video');
    expect((champ.querySelector('input[type="file"]') as HTMLInputElement).accept).toContain('video/mp4');

    // Sans vidéo source, le devis n'est pas calculé et le manque est nommé.
    expect((screen.getByTestId('monteur-generer') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('studio-issue').textContent).toMatch(/Vidéo source/);
    expect(screen.getByTestId('monteur-apercu').textContent).toContain('Votre vidéo apparaîtra ici');
  });

  it('Montage vidéo : les réglages et le devis suivent uniquement ce que chaque modèle déclare', async () => {
    await monter();
    await choisirCategorie(/Montage vidéo/);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Montage vidéo' })).toBeTruthy());

    const modeles = screen.getByTestId('studio-modeles');
    expect(within(modeles).getByRole('button', { name: /Nettoyage vidéo/ }).getAttribute('aria-pressed')).toBe('true');
    expect(within(modeles).getByRole('button', { name: /Restyle vidéo/ })).toBeTruthy();
    // Nettoyage vidéo : pas de durée déclarée, mais une option son.
    expect(within(modeles).getByRole('button', { name: /Restyle vidéo/ })).toBeTruthy();
    expect(screen.queryByTestId('monteur-duration')).toBeNull();
    expect(screen.getByTestId('monteur-param-generate_audio')).toBeTruthy();
    expect(screen.queryByTestId('monteur-param-strength')).toBeNull();

    // Restyle vidéo : intensité de style, pas d'option son.
    fireEvent.click(within(modeles).getByRole('button', { name: /Restyle vidéo/ }));
    await waitFor(() => expect(screen.getByTestId('monteur-param-strength')).toBeTruthy());
    expect(screen.queryByTestId('monteur-param-generate_audio')).toBeNull();
    expect(screen.queryByTestId('monteur-duration')).toBeNull();

    // Vidéo source obligatoire et description obligatoire pour le devis.
    const zone = screen.getByTestId('monteur-entree-media');
    const champ = zone.querySelector('[data-testid="studio-file-field"]') as HTMLElement;
    expect(champ.getAttribute('data-file-kind')).toBe('video');
    expect((screen.getByTestId('monteur-generer') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('studio-issue').textContent).toMatch(/Décrivez votre création/);
  });

  it('les réglages changent de modèle en modèle, sans option inventée', async () => {
    await monter();
    const modeles = screen.getByTestId('studio-modeles');
    // Cinéma 1080p : durée au curseur (4–12 s), résolutions 720p et 1080p seulement.
    expect(within(screen.getByTestId('monteur-duration')).queryByRole('button', { name: '5 s' })).toBeNull();
    expect(within(screen.getByTestId('monteur-duration')).getByRole('slider')).toBeTruthy();
    const cinemaResolution = screen.getByTestId('studio-resolution');
    expect(within(cinemaResolution).getByRole('button', { name: '720p' })).toBeTruthy();
    expect(within(cinemaResolution).getByRole('button', { name: '1080p' })).toBeTruthy();
    expect(within(cinemaResolution).queryByRole('button', { name: '480p' })).toBeNull();

    // Mouvement fluide : durées proposées 5 / 10 / 15 s et 480p en plus.
    fireEvent.click(within(modeles).getByRole('button', { name: /Mouvement fluide/ }));
    await waitFor(() => expect(screen.getByTestId('studio-modele-actif').textContent).toContain('Mouvement fluide'));
    const duree = screen.getByTestId('monteur-duration');
    for (const option of ['5 s', '10 s', '15 s']) {
      expect(within(duree).getByRole('button', { name: option })).toBeTruthy();
    }
    expect(within(duree).queryByRole('button', { name: '4 s' })).toBeNull();
    expect(within(screen.getByTestId('studio-resolution')).getByRole('button', { name: '480p' })).toBeTruthy();
  });

  it('les exemples de prompts insèrent une description dans la zone centrale', async () => {
    await monter();
    const zone = screen.getByTestId('studio-prompt');
    expect(zone.textContent).toContain('Exemples de prompts');
    const exemple = within(zone).getByRole('button', { name: /Beauté/ });
    fireEvent.click(exemple);
    await waitFor(() => expect((screen.getByTestId('monteur-prompt') as HTMLTextAreaElement).value).toContain('sérum cosmétique'));
    await waitFor(() => expect(screen.getByTestId('monteur-generer').textContent).toContain('Générer · 10 crédits'));
  });

  it('Image → Vidéo : le fichier de référence peut être remplacé puis retiré', async () => {
    await monter();
    await choisirCategorie(/Image → Vidéo/);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Image → Vidéo' })).toBeTruthy());
    const zone = screen.getByTestId('monteur-entree-media');
    const champ = zone.querySelector('[data-testid="studio-file-field"]') as HTMLElement;
    const input = champ.querySelector('input[type="file"]') as HTMLInputElement;
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    fireEvent.change(input, { target: { files: [new File([png], 'portrait.png', { type: 'image/png' })] } });
    await waitFor(() => expect(zone.textContent).toContain('portrait.png'));

    const remplacer = champ.querySelector('input[aria-label="Remplacer le fichier Image de départ"]') as HTMLInputElement;
    expect(remplacer).not.toBeNull();
    fireEvent.change(remplacer, { target: { files: [new File([png], 'portrait-2.png', { type: 'image/png' })] } });
    await waitFor(() => expect(zone.textContent).toContain('portrait-2.png'));

    fireEvent.click(within(champ).getByRole('button', { name: /Retirer le fichier Image de départ/ }));
    await waitFor(() => expect(zone.textContent).toContain('Ajouter un fichier image'));
  });

  it('sur téléphone, le tiroir des catégories s’ouvre, garde l’espace de création et se referme', async () => {
    await monter();
    const bascule = screen.getByTestId('monteur-basculer-categories');
    expect(bascule.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('studio-rail-mobile')).toBeNull();

    fireEvent.click(bascule);
    await waitFor(() => expect(screen.getByTestId('monteur-basculer-categories').getAttribute('aria-expanded')).toBe('true'));
    const tiroir = screen.getByTestId('studio-rail-mobile');
    fireEvent.click(within(tiroir).getByRole('button', { name: /Audio & Voix/ }));

    await waitFor(() => expect(screen.queryByTestId('studio-rail-mobile')).toBeNull());
    expect(screen.getByTestId('monteur-basculer-categories').getAttribute('aria-expanded')).toBe('false');
    // On reste dans l'espace : l'en-tête, les modèles et l'aperçu suivent la catégorie.
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Audio & Voix' })).toBeTruthy());
    expect(screen.getByTestId('studio-composer').textContent).toContain('Voix off');
    expect(screen.getByTestId('monteur-apercu').textContent).toContain('Voix off');
  });
});
