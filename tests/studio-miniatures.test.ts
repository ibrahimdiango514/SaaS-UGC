import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fileType } from '../supabase/functions/studio-runtime/core';

/**
 * Aperçus et miniatures de la bibliothèque.
 *
 * Deux choses différentes sont vérifiées ici :
 *   1. ce que le NAVIGATEUR affiche (première image d'une vidéo, image réduite
 *      par le CSS) : aucun fichier n'est créé ;
 *   2. ce qui est réellement PERSISTÉ dans Storage (`thumbnail_path`). Seules
 *      les images obtiennent une miniature calculée par le Storage ; aucune
 *      miniature vidéo n'est générée, faute d'extraction d'image côté serveur.
 */

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const handler = read('supabase/functions/studio-runtime/handler.ts');
const library = read('src/studio/runtime/Library.tsx');
const picker = read('src/studio/runtime/LibraryPicker.tsx');

const bytes = (...values: number[]) => new Uint8Array(values);
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

/** MP4 / MOV : boîte `ftyp` aux octets 4 à 8. */
const mp4 = () => bytes(0, 0, 0, 24, ...ascii('ftypisom'), 0, 0, 0, 0);
const mov = () => bytes(0, 0, 0, 20, ...ascii('ftypqt  '), 0, 0, 0, 0);
/** WebM : signature EBML. */
const webm = () => bytes(0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00);
const png = () => bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const jpeg = () => bytes(0xff, 0xd8, 0xff, 0xe0);
const webp = () => bytes(...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP'));
const avi = () => bytes(...ascii('RIFF'), 0, 0, 0, 0, ...ascii('AVI '));
const mkv = () => bytes(0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00, 0x00, 0x00, 0x00);

describe('formats vidéo — détection réelle du contenu', () => {
  it('reconnaît MP4, MOV et WebM comme vidéo', () => {
    expect(fileType(mp4())?.kind).toBe('video');
    expect(fileType(mp4())?.mime).toBe('video/mp4');
    expect(fileType(mov())?.kind).toBe('video');
    expect(fileType(webm())?.kind).toBe('video');
    expect(fileType(webm())?.mime).toBe('video/webm');
  });

  it('reconnaît les images qui reçoivent une miniature', () => {
    expect(fileType(png())?.mime).toBe('image/png');
    expect(fileType(jpeg())?.mime).toBe('image/jpeg');
    expect(fileType(webp())?.mime).toBe('image/webp');
  });

  it('refuse les conteneurs non pris en charge plutôt que de les stocker à tort', () => {
    // Limite connue : AVI n'est pas accepté aujourd'hui. Un résultat dans ce
    // format est rejeté à l'enregistrement, pas enregistré à moitié.
    expect(fileType(avi())).toBeNull();
  });

  it('MKV partage la signature EBML de WebM : il est classé WebM', () => {
    // Ce n'est pas une confusion de contenu : Matroska et WebM ont le même
    // en-tête. Le fichier est donc stocké avec le type WebM, jamais rejeté.
    expect(fileType(mkv())?.kind).toBe('video');
    expect(fileType(mkv())?.ext).toBe('webm');
  });
});

describe('miniatures — ce qui est persisté, ce qui est seulement affiché', () => {
  it('une image reçoit une miniature calculée par le Storage', () => {
    expect(handler).toContain('async function signImage');
    expect(handler).toContain("resize:'cover'");
    expect(handler).toContain("else if(row.kind==='image')row.thumbnail_url=await signImage(row.storage_path)");
  });

  it('une vidéo n’obtient une miniature que si elle est déjà stockée', () => {
    // Aucun appel de génération de miniature vidéo côté serveur.
    expect(handler).not.toContain('studio-thumbs');
    expect(handler).toContain("typeof row.thumbnail_path==='string'");
    // La vidéo affiche sa première image : c'est un aperçu du navigateur.
    expect(library).toContain('`${item.url}#t=0.1`');
    expect(library).toContain('poster={item.thumbnail_url ?? undefined}');
  });

  it('l’image de remplacement protège contre une miniature cassée', () => {
    expect(library).toContain('event.currentTarget.src = item.url');
    expect(picker).toContain('event.currentTarget.src = item.url');
  });
});
