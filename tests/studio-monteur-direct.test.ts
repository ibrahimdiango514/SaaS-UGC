import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { inputFileKind } from '../src/studio/catalogue/input-files';

/**
 * Garde-fous de l'ESPACE DE TRAVAIL du Studio.
 *
 * Un écran de création, pas un catalogue avec un formulaire : colonne gauche
 * (catégories + modèles + format), centre (aperçu + entrées média), barre basse
 * (prompt, paramètres essentiels, crédits, Générer). Aucune fiche ne s'ouvre
 * sous la liste, aucune zone média ne s'affiche pour un modèle texte-seul.
 */
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const monteur = read('../src/studio/MonteurCreation.tsx');
const fileField = read('../src/studio/FileField.tsx');
const app = read('../src/App.tsx');
const rendu = monteur.slice(monteur.indexOf('export default function MonteurCreation'));

describe('Studio — un espace de travail, sans étape intermédiaire', () => {
  it('la route du Studio ouvre directement l’espace de création', () => {
    expect(app).toContain('path="studio" element={<MonteurCreation />}');
    expect(monteur).not.toContain('Étape ');
    // Les trois zones sont rendues au premier rendu, sans clic préalable.
    expect(monteur).toContain('data-testid="monteur-selecteur"');
    expect(monteur).toContain('data-testid="monteur-apercu"');
    expect(monteur).toContain('data-testid="monteur-barre-basse"');
  });

  it('la colonne gauche liste les catégories, leurs modèles dessous, puis le format', () => {
    expect(monteur).toContain('data-testid="monteur-categorie"');
    expect(monteur).toContain('data-testid="monteur-liste-modeles"');
    expect(monteur).toContain('aria-expanded={open}');
    const colonne = rendu.slice(rendu.indexOf('data-testid="monteur-selecteur"'), rendu.indexOf('data-testid="monteur-apercu"'));
    expect(colonne).toContain('Format');
    expect(colonne).toContain('onClick={() => choisirModele(model.id)}');
  });

  it('choisir un modèle reconfigure le centre et la barre basse, sans fiche', () => {
    expect(monteur).toContain('const choisirModele = (id: string)');
    expect(monteur).toContain('setSelectedId(id)');
    // Aucun panneau de fiche séparé ne s'ouvre sous la liste.
    expect(monteur).not.toContain('data-testid="monteur-fiche"');
    expect(monteur).not.toContain('function ModelSheet');
    // Le centre et la barre lisent le modèle courant.
    expect(rendu).toContain('{model ? model.name :');
    expect(rendu).toContain('data-testid="monteur-generer"');
  });

  it('la barre basse reste au-dessus de la navigation mobile', () => {
    // La barre de navigation mobile occupe le bas : la barre du Studio se place
    // juste au-dessus, sinon « Générer » serait inaccessible sur téléphone.
    expect(monteur).toContain('bottom-[4.5rem]');
    expect(monteur).toContain('lg:bottom-0');
    expect(monteur).toContain('pb-72');
  });

  it('la barre basse porte le prompt, les paramètres essentiels et Générer', () => {
    const barre = rendu.slice(rendu.indexOf('data-testid="monteur-barre-basse"'));
    expect(barre).toContain('data-testid="monteur-prompt"');
    expect(barre).toContain('Générer');
    expect(barre).toContain('DurationStrip');
    expect(barre).toContain('resolutionParam');
    expect(barre).toContain('data-testid="monteur-credits"');
  });

  it('aucune mention « renseignez les champs dans la fiche » ni écran vide', () => {
    expect(monteur).not.toMatch(/renseignez les champs/i);
    expect(monteur).not.toMatch(/Renseignez les champs obligatoires dans la fiche/i);
    // Un écran sans modèle reste un espace de travail, avec une consigne claire.
    expect(monteur).toContain('Choisissez un modèle à gauche');
  });
});

describe('Studio — entrées média', () => {
  it('la zone média du modèle est visible au centre, pas dans une fiche', () => {
    expect(monteur).toContain('data-testid="monteur-entree-media"');
    expect(monteur).toContain('<FieldInput');
    expect(monteur).toContain("import { FileField } from './FileField'");
    const apercu = rendu.slice(rendu.indexOf('data-testid="monteur-apercu"'));
    expect(apercu.indexOf('monteur-entree-media')).toBeLessThan(apercu.indexOf('monteur-barre-basse'));
  });

  it('un modèle sans entrée média n’affiche aucune zone média', () => {
    expect(monteur).toContain('{model && mediaParams.length > 0 ? (');
    expect(monteur).toContain('const mediaParams = model ? inputFileParams(model) : []');
  });

  it('aucune URL demandée : les champs média sont des fichiers', () => {
    expect(monteur).not.toContain('type="url"');
    expect(fileField).toContain('type="file"');
    expect(fileField).not.toContain('type="url"');
    expect(fileField).not.toContain('placeholder="https');
    expect(fileField).toContain('Aucune URL à saisir');
    // L'import et le contrat runtime ne sont pas réécrits ici.
    expect(fileField).toContain('uploadUniversalInput');
    expect(monteur).toContain('validateDraft');
    expect(monteur).toContain('initialValues');
  });

  it('affiche des crédits seulement, jamais un montant monétaire ni un prix', () => {
    expect(monteur).toContain('formatCredits');
    expect(monteur).toContain('Crédits confirmés au moment de générer');
    expect(monteur).not.toMatch(/€|\$\s?\d/);
    expect(monteur).not.toMatch(/\b(?:FCFA|USD|EUR|USDT)\b/);
    expect(monteur).not.toMatch(/muapi|VITE_[A-Z_]*KEY|bearer/i);
    expect(fileField).not.toMatch(/€|\$\s?\d/);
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
