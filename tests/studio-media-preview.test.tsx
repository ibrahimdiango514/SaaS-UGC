// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({ runtimeOutputUrl: vi.fn() }));

vi.mock('../src/studio/runtime/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/studio/runtime/client')>();
  return { ...actual, runtimeOutputUrl: client.runtimeOutputUrl };
});

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StudioMediaPreview } from '../src/business/growth/StudioMediaPreview';
import type { StudioMediaItem } from '../src/business/growth/studioMedia';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const image: StudioMediaItem = {
  requestId: 'req-1', createdAt: '2026-12-24T10:00:00Z', title: 'Savon',
  kind: 'image', mime: 'image/png', path: 'studio-outputs/job-1/image.png',
  linkedJobStatus: 'succeeded', note: null,
};

const file: StudioMediaItem = { ...image, kind: 'file', mime: 'application/pdf', path: 'studio-outputs/job-1/document.pdf' };

describe('StudioMediaPreview — sécurisé et honnête', () => {
  it('affiche l’image signée à la demande, jamais la clé Storage', async () => {
    client.runtimeOutputUrl.mockResolvedValue('https://signed.example.test/object.png');
    render(<StudioMediaPreview item={image} />);

    await waitFor(() => expect(client.runtimeOutputUrl).toHaveBeenCalledWith('studio-outputs/job-1/image.png'));
    await waitFor(() => {
      const img = document.querySelector('img');
      expect(img).toBeTruthy();
      expect(img?.getAttribute('src')).toBe('https://signed.example.test/object.png');
    });
    // Aucune donnée sensible n'est rendue en attribut.
    expect(document.body.innerHTML).not.toContain('studio-outputs/job-1/image.png');
  });

  it('affiche le player audio quand le média est un audio', async () => {
    client.runtimeOutputUrl.mockResolvedValue('https://signed.example.test/audio.mp3');
    render(<StudioMediaPreview item={{ ...image, kind: 'audio', mime: 'audio/mpeg', path: 'p/a.mp3' }} />);
    await waitFor(() => expect(document.querySelector('audio')).toBeTruthy());
  });

  it('signale le fichier non prévisualisable avec lien d’ouverture', async () => {
    client.runtimeOutputUrl.mockResolvedValue('https://signed.example.test/doc.pdf');
    render(<StudioMediaPreview item={file} />);
    await waitFor(() => expect(screen.getByText('Ouvrir le média')).toBeTruthy());
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('en cas d’échec de signature : message honnête + réessai, pas de faux lien', async () => {
    client.runtimeOutputUrl.mockRejectedValue(new Error('403'));
    render(<StudioMediaPreview item={image} />);

    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('indisponible'));
    expect(screen.getByRole('button', { name: /réessayer/i })).toBeTruthy();
    expect(document.body.innerHTML).not.toContain('https://signed.example.test');

    // Le réessai ré-appelle la signature.
    client.runtimeOutputUrl.mockResolvedValue('https://signed.example.test/retry.png');
    fireEvent.click(screen.getByRole('button', { name: /réessayer/i }));
    await waitFor(() => expect(client.runtimeOutputUrl).toHaveBeenCalledTimes(2));
  });

  it('message honnête quand la demande n’est plus retrouvée', () => {
    render(<StudioMediaPreview item={null} />);
    expect(screen.getByTestId('studio-media-preview').textContent).toContain('n’a plus été retrouvée');
  });
});
