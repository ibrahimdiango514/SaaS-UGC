import { describe, expect, it } from 'vitest';
import {
  PRIX_NON_PUBLIE,
  MENTION_BIENTOT,
  filtrerModeles,
  libelleDisponibilite,
  libellePrix,
  prixPublie,
  type ModeleCatalogue,
} from '../src/studio/catalogue/prix';

const modele = (patch: Partial<ModeleCatalogue> = {}): ModeleCatalogue => ({
  id: 'kling-v2', nom: 'Kling 2', categorie: 'Image to Video',
  prix_usd: null, devise: 'USD', prix_lu_le: null, bientot: true, ...patch,
});

describe('catalogue Studio — affichage des prix', () => {
  it('affiche un prix publié, au format français', () => {
    expect(libellePrix(modele({ prix_usd: 0.4 }))).toBe('0,40 $');
    expect(libellePrix(modele({ prix_usd: '9.35' }))).toBe('9,35 $');
  });

  it('écrit « Prix non publié » au lieu d’un faux zéro', () => {
    expect(libellePrix(modele())).toBe(PRIX_NON_PUBLIE);
    expect(libellePrix(modele({ prix_usd: 0 }))).toBe(PRIX_NON_PUBLIE);
    expect(libellePrix(modele({ prix_usd: '' }))).toBe(PRIX_NON_PUBLIE);
    expect(prixPublie(modele({ prix_usd: Number.NaN }))).toBeNull();
  });

  it('marque « Bientôt » les entrées non connectées', () => {
    expect(libelleDisponibilite(modele({ bientot: true }))).toBe(MENTION_BIENTOT);
    expect(libelleDisponibilite(modele({ bientot: false }))).toBe('Disponible');
  });

  it('filtre sur le nom, l’identifiant et la catégorie', () => {
    const liste = [modele(), modele({ id: 'seedance-1', nom: 'Seedance 1', categorie: 'Text to Video' })];
    expect(filtrerModeles(liste, 'seedance')).toHaveLength(1);
    expect(filtrerModeles(liste, 'image to video')).toHaveLength(1);
    expect(filtrerModeles(liste, '')).toHaveLength(2);
  });
});
