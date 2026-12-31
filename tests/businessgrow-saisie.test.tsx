// @vitest-environment jsdom
/**
 * Saisie Business Grow — zones de texte et pièces jointes.
 *
 * Verrouille le contrat de la mission « saisie » :
 *  - les longs textes (plusieurs paragraphes, accents, caractères spéciaux)
 *    sont intégralement visibles et jamais tronqués par le composant ;
 *  - la zone grandit avec le contenu et défile au-delà de la hauteur max ;
 *  - les pièces jointes acceptent plusieurs fichiers à la fois et le
 *    glisser-déposer, affichent une vignette pour les images, et refusent
 *    proprement au-delà du plafond de 20 pièces de la fiche.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ZoneTexte } from '../src/businessgrow/ui';
import { PiecesJointes } from '../src/businessgrow/pieces-jointes';
import { clotureFromRecord, demandeFromRecord } from '../src/businessgrow/model';

const mocks = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  validate: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  signedUrl: vi.fn(),
}));

vi.mock('../src/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          in: async () => ({ data: mocks.rows, error: null }),
        }),
      }),
    }),
  },
}));

vi.mock('../src/files/api', () => ({
  validate: mocks.validate,
  upload: mocks.upload,
  remove: mocks.remove,
  signedUrl: mocks.signedUrl,
}));

beforeAll(() => {
  // jsdom ne calcule pas la mise en page : hauteur simulée selon les lignes.
  Object.defineProperty(HTMLTextAreaElement.prototype, 'scrollHeight', {
    configurable: true,
    get(this: HTMLTextAreaElement) {
      return Math.max(20, this.value.split('\n').length * 20);
    },
  });
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rows = [];
  mocks.validate.mockImplementation(async (file: File) => ({ file }));
  mocks.upload.mockImplementation(async (_ws: string, valide: { file: File }, opts?: { onProgress?: (pct: number) => void }) => {
    opts?.onProgress?.(100);
    return { id: `id-${valide.file.name}` };
  });
  mocks.remove.mockResolvedValue(undefined);
  mocks.signedUrl.mockImplementation(async (fichier: { id: string }) => `https://signed.test/${fichier.id}.jpg`);
});

afterEach(cleanup);

const LONG_TEXTE = [
  'Première ligne avec des accents : café,levée, façade — et des caractères spéciaux <tag> & « guillemets ».',
  '',
  'Deuxième paragraphe, beaucoup plus long, qui décrit en détail la situation du client,',
  'ses besoins, les montants convenus (12 500 F) et les délais annoncés au téléphone.',
  'Troisième paragraphe pour vérifier que rien n’est tronqué, ni au début ni à la fin.',
].join('\n');

describe('ZoneTexte — longs textes intégraux', () => {
  it('affiche intégralement un long texte multiligne, sans troncature', () => {
    render(<ZoneTexte value={LONG_TEXTE} onChange={() => undefined} minRows={3} aria-label="Note" />);
    const zone = screen.getByLabelText('Note') as HTMLTextAreaElement;
    expect(zone.value).toBe(LONG_TEXTE);
    expect(zone.value).toContain('Troisième paragraphe');
    expect(zone.value).toContain('« guillemets »');
  });

  it('grandit avec le contenu puis défile au-delà de maxRows', () => {
    const { rerender } = render(<ZoneTexte value={'un\ndeux\ntrois'} onChange={() => undefined} minRows={2} maxRows={5} aria-label="Note" />);
    const zone = screen.getByLabelText('Note') as HTMLTextAreaElement;
    // 3 lignes simulées × 20 px = 60 px (sous le plafond de 5 lignes × 24 px).
    expect(zone.style.height).toBe('60px');
    expect(zone.style.overflowY).toBe('hidden');

    const long = Array.from({ length: 30 }, (_, i) => `ligne ${i + 1}`).join('\n');
    rerender(<ZoneTexte value={long} onChange={() => undefined} minRows={2} maxRows={5} aria-label="Note" />);
    // Plafonné à 5 lignes (24 px par défaut du calcul) avec défilement interne.
    expect(zone.style.height).toBe('120px');
    expect(zone.style.overflowY).toBe('auto');
    expect(zone.value).toBe(long);
  });

  it('propage la saisie complète à chaque frappe', () => {
    let recue = '';
    const onChange = vi.fn((e: { target: HTMLTextAreaElement }) => { recue = e.target.value; });
    render(<ZoneTexte value="" onChange={onChange} aria-label="Message" />);
    const zone = screen.getByLabelText('Message');
    fireEvent.change(zone, { target: { value: LONG_TEXTE } });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(recue).toBe(LONG_TEXTE);
  });

  it('fonctionne en lecture seule, sans onChange', () => {
    render(<ZoneTexte value={LONG_TEXTE} readOnly minRows={6} aria-label="Document" />);
    const zone = screen.getByLabelText('Document') as HTMLTextAreaElement;
    expect(zone.value).toBe(LONG_TEXTE);
    expect(zone.readOnly).toBe(true);
  });
});

describe('PiecesJointes — fichiers multiples, dépôt et vignettes', () => {
  const fichier = (nom: string) => new File([nom], nom, { type: 'image/jpeg' });

  it('ajoute plusieurs fichiers sélectionnés en une seule fois', async () => {
    const onChange = vi.fn();
    const { container } = render(<PiecesJointes workspaceId="ws-1" ids={[]} onChange={onChange} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.multiple).toBe(true);
    fireEvent.change(input, { target: { files: [fichier('a.jpg'), fichier('b.jpg')] } });
    await waitFor(() => expect(mocks.upload).toHaveBeenCalledTimes(2));
    expect(onChange).toHaveBeenLastCalledWith(['id-a.jpg', 'id-b.jpg']);
  });

  it('accepte le glisser-déposer de fichiers', async () => {
    const onChange = vi.fn();
    const { container } = render(<PiecesJointes workspaceId="ws-1" ids={[]} onChange={onChange} />);
    const zone = container.firstElementChild as HTMLElement;
    fireEvent.drop(zone, { dataTransfer: { files: [fichier('depose.jpg')] } });
    await waitFor(() => expect(mocks.upload).toHaveBeenCalledTimes(1));
    expect(onChange).toHaveBeenLastCalledWith(['id-depose.jpg']);
  });

  it('affiche une vignette pour une image jointe', async () => {
    mocks.rows = [{
      id: 'img1', kind: 'image', original_name: 'recette.jpg', extension: 'jpg',
      size_bytes: 2048, created_at: '2026-12-20T10:00:00Z',
    }];
    render(<PiecesJointes workspaceId="ws-1" ids={['img1']} onChange={() => undefined} />);
    const img = await screen.findByAltText('');
    expect(img.getAttribute('src')).toBe('https://signed.test/img1.jpg');
  });

  it('refuse proprement au-delà de 20 pièces, sans perdre les ajouts valides', async () => {
    const onChange = vi.fn();
    const ids = Array.from({ length: 19 }, (_, i) => `ancien-${i}`);
    const { container } = render(<PiecesJointes workspaceId="ws-1" ids={ids} onChange={onChange} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [fichier('ok.jpg'), fichier('trop.jpg')] } });
    await waitFor(() => expect(mocks.upload).toHaveBeenCalledTimes(1));
    const alerte = await screen.findByRole('alert');
    expect(alerte.textContent).toContain('20 pièces jointes');
  });

  it('signale l’échec d’un fichier sans bloquer les autres', async () => {
    mocks.validate.mockImplementation(async (file: File) => {
      if (file.name === 'ko.jpg') throw new Error('« ko.jpg » — type réel non reconnu.');
      return { file };
    });
    const onChange = vi.fn();
    const { container } = render(<PiecesJointes workspaceId="ws-1" ids={[]} onChange={onChange} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [fichier('ko.jpg'), fichier('ok.jpg')] } });
    await waitFor(() => expect(mocks.upload).toHaveBeenCalledTimes(1));
    expect(onChange).toHaveBeenLastCalledWith(['id-ok.jpg']);
    const alerte = await screen.findByRole('alert');
    expect(alerte.textContent).toContain('ko.jpg');
  });

  it('supprime une pièce après confirmation et met à jour la fiche', async () => {
    mocks.rows = [{
      id: 'doc1', kind: 'document', original_name: 'contrat.pdf', extension: 'pdf',
      size_bytes: 4096, created_at: '2026-12-20T10:00:00Z',
    }];
    const onChange = vi.fn();
    render(<PiecesJointes workspaceId="ws-1" ids={['doc1']} onChange={onChange} />);
    fireEvent.click(await screen.findByRole('button', { name: /Supprimer contrat\.pdf/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Oui, supprimer' }));
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledTimes(1));
    expect(onChange).toHaveBeenCalledWith([]);
  });
});

describe('Modèle — les longs textes survivent à l’aller-retour', () => {
  it('conserve une demande de 3 000 caractères à la relecture', () => {
    const message = `Demande détaillée. ${'x'.repeat(2900)} Fin.`;
    const demande = demandeFromRecord({ id: 'r1', data: { nom: 'Awa', message } });
    expect(demande.message).toBe(message);
    expect(demande.message.length).toBeGreaterThan(2900);
  });

  it('conserve une note de caisse de 2 000 caractères à la relecture', () => {
    const note = `Écart expliqué : ${'détail '.repeat(250)}`;
    const cloture = clotureFromRecord({ id: 'c1', data: { employe: 'Moussa', note } });
    expect(cloture.note).toBe(note.trim());
  });
});
