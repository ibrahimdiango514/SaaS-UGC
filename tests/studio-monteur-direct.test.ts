import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { inputFileKind } from '../src/studio/catalogue/input-files';

/**
 * Garde-fous de l'interface directe du Studio (lot 1 du 30/11/2026).
 *
 * Le monteur doit être UN écran : pas d'écran de catégories intermédiaire, les
 * catégories en sections avec leurs modèles visibles immédiatement dessous, un
 * aperçu central et une barre basse. Les entrées média passent par des fichiers
 * (jamais une URL saisie), et aucun prix monétaire n'est affiché.
 */
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const monteur = read('../src/studio/MonteurCreation.tsx');
const fileField = read('../src/studio/FileField.tsx');
const app = read('../src/App.tsx');

describe('Studio — un seul écran, sans étape de catégories', () => {
  it('la route du Studio ouvre directement le monteur', () => {
    expect(app).toContain('path="studio" element={<MonteurCreation />}');
    expect(monteur).not.toContain('Étape ');
    expect(monteur).not.toMatch(/category-screen|ecran-categories|choisir une catégorie d’abord/i);
  });

  it('les catégories sont des sections ouvrables, avec les modèles juste dessous', () => {
    expect(monteur).toContain('data-testid="monteur-selecteur"');
    expect(monteur).toContain('data-testid="monteur-categorie"');
    expect(monteur).toContain('data-testid="monteur-liste-modeles"');
    expect(monteur).toContain('aria-expanded={open}');
    // La liste des modèles est rendue dans la section ouverte, pas dans un écran séparé.
    // Le sélecteur (sections + modèles) précède l'aperçu dans le même écran.
    const rendu = monteur.slice(monteur.indexOf('export default function MonteurCreation'));
    expect(rendu.indexOf('data-testid="monteur-categorie"')).toBeLessThan(rendu.indexOf('<PreviewStage'));
    expect(rendu.indexOf('data-testid="monteur-liste-modeles"')).toBeLessThan(rendu.indexOf('<PreviewStage'));
    expect(monteur).toContain('onClick={() => setSelectedId(model.id)}');
  });

  it('l’aperçu est au centre et la barre de réglage reste en bas', () => {
    expect(monteur).toContain('data-testid="monteur-apercu"');
    expect(monteur).toContain('data-testid="monteur-barre-basse"');
    expect(monteur).toMatch(/fixed inset-x-0 bottom-0/);
    expect(monteur).toContain('data-testid="monteur-verifier"');
  });

  it('aucune URL n’est demandée : les entrées média sont des fichiers', () => {
    expect(monteur).toContain("import { FileField } from './FileField'");
    expect(monteur).not.toContain('type="url"');
    expect(fileField).toContain('type="file"');
    expect(fileField).not.toContain('type="url"');
    expect(fileField).not.toContain('placeholder="https');
    expect(fileField).toContain('Aucune URL à saisir');
    expect(fileField).toContain('uploadUniversalInput');
  });

  it('affiche des crédits seulement, jamais un montant monétaire', () => {
    expect(monteur).toContain('formatCredits');
    expect(monteur).not.toMatch(/€|\$\s?\d/);
    expect(monteur).not.toMatch(/\b(?:FCFA|USD|EUR|USDT)\b/);
    expect(fileField).not.toMatch(/€|\$\s?\d/);
    // Aucune clé technique ni nom de fournisseur dans l'écran.
    expect(monteur).not.toMatch(/muapi|VITE_[A-Z_]*KEY|bearer/i);
    expect(fileField).not.toMatch(/muapi|VITE_[A-Z_]*KEY|bearer/i);
  });

  it('reste dans le thème (aucune teinte technique interdite)', () => {
    for (const source of [monteur, fileField]) {
      expect(source).not.toMatch(/\b(?:cyan|sky|blue|slate)-\d{2,3}\b/);
    }
  });
});

describe('classement des champs média — la description ne décide jamais', () => {
  it('un prompt qui parle d’image reste un texte libre, pas un sélecteur de fichier', () => {
    const prompt = { key: 'prompt', label: 'Prompt', type: 'text' as const, required: true, description: 'Text prompt describing the image.' };
    expect(inputFileKind(prompt)).toBeNull();
  });

  it('un réglage de rendu qui parle de vidéo reste un réglage', () => {
    const resolution = { key: 'resolution', label: 'Resolution', type: 'enum' as const, required: false, description: 'Video output resolution.' };
    expect(inputFileKind(resolution)).toBeNull();
  });

  it('les vrais supports sont reconnus par leur clé', () => {
    expect(inputFileKind({ key: 'image_url', label: 'Image URL', type: 'text', required: true })).toBe('image');
    expect(inputFileKind({ key: 'videos_list', label: 'Videos', type: 'array', required: false })).toBe('video');
    expect(inputFileKind({ key: 'audio_url', label: 'Audio URL', type: 'text', required: true })).toBe('audio');
    expect(inputFileKind({ key: 'video_url', label: 'Reference Video', type: 'text', required: true })).toBe('video');
  });
});
