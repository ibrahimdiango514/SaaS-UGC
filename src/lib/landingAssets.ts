/**
 * Visuels d'ambiance de la landing publique.
 *
 * Scènes d'illustration, générées : aucune personne, donc aucune personne réelle
 * identifiable, aucun texte ni logo, aucune marque. Elles accompagnent le
 * propos : elles ne montrent aucun résultat client, aucune offre commerciale,
 * aucun engagement. La mention « illustration générée » reste affichée.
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
    alt: 'Téléphone sur trépied face à une bague lumineuse et un flacon de soin, éclairés de magenta et d’orange sur fond noir.',
    mention: 'Illustration générée',
    dossier: 'hero',
  },
  {
    id: 'espace-studio',
    src: '/landing/visuels/espace-studio.webp',
    alt: 'Panneaux de montage translucides, miniatures de plans produit et ligne de temps magenta dans une scène sombre.',
    mention: 'Illustration générée',
    dossier: 'studio',
  },
  {
    id: 'creation-cuisine',
    src: '/landing/visuels/creation-cuisine.webp',
    alt: 'Flacon ambré posé sur un plan de travail de cuisine, près d’une bague lumineuse, dans la lumière du matin.',
    mention: 'Illustration générée',
    dossier: 'studio',
  },
  {
    id: 'studio-telephone',
    src: '/landing/visuels/studio-telephone.webp',
    alt: 'Téléphone debout sur une surface sombre, écran allumé sur une vidéo produit abstraite, liseré magenta et ambre.',
    mention: 'Illustration générée',
    dossier: 'studio',
  },
  {
    id: 'grow-commercant',
    src: '/landing/visuels/grow-commercant.webp',
    alt: 'Comptoir de boutique en bois laqué, carnet fermé et balance de laiton sous une lumière violette et ambrée.',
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
