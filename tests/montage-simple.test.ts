import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const montage = read('../src/studio/MontageSimple.tsx');
const zone = read('../src/studio/ZoneEdition.tsx');
const library = read('../src/pages/Library.tsx');
const app = read('../src/App.tsx');
/** Source sans commentaires : seules les chaînes réellement rendues comptent. */
const rendu = montage.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('Montage manuel — parcours simple', () => {
  it('remplace l’éditeur technique dans l’onglet Montage manuel', () => {
    expect(zone).toContain("import MontageSimple from './MontageSimple'");
    expect(zone).toContain('<MontageSimple />');
    expect(zone).not.toContain('VideoEditor');
    expect(zone).not.toContain('<Scripts');
    expect(app).toContain('path="studio/montage" element={<ZoneEdition />}');
    // L’onglet « Scripts vidéo » est retiré : l’adresse redirige vers le montage.
    expect(app).toContain('path="studio/scripts" element={<Navigate to="/app/studio/montage" replace />');
  });

  it('s’ouvre depuis une vidéo générée par un bouton « Modifier »', () => {
    expect(library).toContain('Modifier');
    expect(library).toContain('/app/studio/montage?video=');
    expect(montage).toContain("params.get('video')");
  });

  it('propose exactement quatre actions, chacune avec sa phrase d’aide', () => {
    for (const action of ['Couper le début ou la fin', 'Rallonger la vidéo', 'Ajouter un texte', 'Son de fond']) {
      expect(montage).toContain(action);
    }
    // Une phrase d’aide courte est visible à côté de chaque action.
    expect(montage).toContain('l’aperçu saute à l’image choisie');
    expect(montage).toContain('Ce modèle accepte une durée choisie');
    expect(montage).toContain('Un titre court ou un sous-titre');
    expect(montage).toContain('Gardez le son d’origine ou rendez la vidéo muette');
  });

  it('garde « Étendre » derrière la permission réelle du modèle, avec crédits', () => {
    expect(montage).toContain('modeleAccepteDuree');
    expect(montage).toContain('extensionAutorisee');
    expect(montage).toContain('creditsExtension');
    expect(montage).toContain('estimation');
  });

  it('n’affiche aucun réglage avancé ni terme technique', () => {
    // Les commentaires du fichier expliquent ce qui est refusé : on ne teste
    // que ce qui est réellement rendu à l’utilisateur.
    for (const technique of ['codec', 'bitrate', 'images par seconde', 'fps', 'gop', 'H.264', 'ffmpeg']) {
      expect(rendu.toLowerCase()).not.toContain(technique.toLowerCase());
    }
    expect(rendu.match(/Enregistrer la version/g)).toHaveLength(1);
    expect(rendu).not.toContain('Réglages avancés');
  });

  it('reste mobile d’abord : cibles tactiles et largeur pleine', () => {
    expect(montage).toContain('min-h-11');
    expect(montage).toContain('min-h-12 w-full');
    expect(montage).toContain('className="min-w-0 space-y-4"');
  });
});
