/**
 * Visuels d'ambiance de la landing publique.
 *
 * Photographies d'illustration, générées : aucune personne réelle identifiable,
 * aucun texte ni logo, aucune marque. Elles accompagnent le propos : elles ne
 * montrent aucun résultat client, aucune offre commerciale, aucun engagement. La mention « illustration
 * générée » est affichée avec chaque visuel qui représente une personne.
 */
export type DossierVisuel = 'hero' | 'studio' | 'grow';

export interface VisuelLanding {
  id: string;
  src: string;
  alt: string;
  mention: string;
  dossier: DossierVisuel;
}

export const visualAssets: VisuelLanding[] = [
  {
    id: 'equipe-tournage',
    src: '/landing/visuels/equipe-tournage.webp',
    alt: 'Deux personnes installant un appareil photo sur trépied et une lumière de studio autour d’une table de tournage.',
    mention: 'Illustration générée',
    dossier: 'hero',
  },
  {
    id: 'espace-studio',
    src: '/landing/visuels/espace-studio.webp',
    alt: 'Téléphone sur un petit trépied face à une bague lumineuse, sur une table de tournage avec deux produits.',
    mention: 'Illustration générée',
    dossier: 'studio',
  },
  {
    id: 'creation-cuisine',
    src: '/landing/visuels/creation-cuisine.webp',
    alt: 'Une créatrice filme un petit flacon posé sur le plan de travail de sa cuisine, à la lumière du jour.',
    mention: 'Illustration générée',
    dossier: 'studio',
  },
  {
    id: 'studio-telephone',
    src: '/landing/visuels/studio-telephone.webp',
    alt: 'Une main tient un téléphone qui lit une vidéo de produit, dans un intérieur clair et flou.',
    mention: 'Illustration générée',
    dossier: 'studio',
  },
  {
    id: 'grow-commercant',
    src: '/landing/visuels/grow-commercant.webp',
    alt: 'Un commerçant note ses chiffres dans un carnet, derrière le comptoir de sa boutique de quartier.',
    mention: 'Illustration générée',
    dossier: 'grow',
  },
];

export function visuelParId(id: string): VisuelLanding | undefined {
  return visualAssets.find((visuel) => visuel.id === id);
}

export function visuelsDuDossier(dossier: DossierVisuel): VisuelLanding[] {
  return visualAssets.filter((visuel) => visuel.dossier === dossier);
}
