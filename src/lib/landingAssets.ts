/**
 * Visuels de la landing publique SORAHNEX (refonte immersive, 2026-12-31).
 *
 * Six illustrations générées, cohérentes entre elles : studio de création
 * cinématographique (hero), tournage UGC et produit mis en publicité pour
 * Studio ; pilotage d'entreprise et assistant IA pour Grow ; vision collective
 * pour le bandeau final. Aucun texte ni logo dans les images, aucun résultat
 * client montré. La mention « Illustration générée » reste affichée près de
 * chaque visuel, et chaque alt décrit réellement la scène représentée.
 *
 * Les deux visuels d'accueil connecté (`espace-studio`, `grow-commercant`)
 * restent déclarés ici (`usage: 'accueil'`) : source unique du dossier
 * `public/landing/visuels/`, landing et accueil ne peuvent plus diverger.
 */
export type DossierVisuel = 'hero' | 'studio' | 'grow' | 'ensemble';
export type UsageVisuel = 'landing' | 'accueil';

export interface VisuelLanding {
  id: string;
  src: string;
  alt: string;
  mention: string;
  dossier: DossierVisuel;
  usage: UsageVisuel;
}

export const visualAssets: VisuelLanding[] = [
  {
    id: 'hero-immersif',
    src: '/landing/visuels/hero-immersif.webp',
    alt: 'Créatrice de dos face à un écran géant diffusant une publicité pour un sérum, caméra professionnelle et bague lumineuse dans un studio sombre éclairé en cyan.',
    mention: 'Illustration générée',
    dossier: 'hero',
    usage: 'landing',
  },
  {
    id: 'studio-tournage',
    src: '/landing/visuels/studio-tournage.webp',
    alt: 'Créatrice souriante filmant un flacon de sérum noir avec un smartphone sur trépied, bague lumineuse et produits de beauté sur une table sombre.',
    mention: 'Illustration générée',
    dossier: 'studio',
    usage: 'landing',
  },
  {
    id: 'produit-publicite',
    src: '/landing/visuels/produit-publicite.webp',
    alt: 'Flacon de sérum en verre bleu posé sur un podium noir sous une lumière publicitaire cyan, gouttelettes et brume fine en arrière-plan.',
    mention: 'Illustration générée',
    dossier: 'studio',
    usage: 'landing',
  },
  {
    id: 'grow-pilotage',
    src: '/landing/visuels/grow-pilotage.webp',
    alt: 'Entrepreneur concentré à son bureau devant deux écrans affichant des graphiques violets, carnet ouvert et téléphone posés à côté de lui.',
    mention: 'Illustration générée',
    dossier: 'grow',
    usage: 'landing',
  },
  {
    id: 'grow-agent',
    src: '/landing/visuels/grow-agent.webp',
    alt: 'Commerçante souriante tenant un smartphone d’où s’élève une aura lumineuse violette et cyan, sa boutique en arrière-plan chaleureux.',
    mention: 'Illustration générée',
    dossier: 'grow',
    usage: 'landing',
  },
  {
    id: 'vision-afrique',
    src: '/landing/visuels/vision-afrique.webp',
    alt: 'Équipe d’entrepreneurs debout devant leur boutique moderne au crépuscule, ciel violet, lumière chaude à l’intérieur et reflets cyan au sol.',
    mention: 'Illustration générée',
    dossier: 'ensemble',
    usage: 'landing',
  },
  {
    id: 'espace-studio',
    src: '/landing/visuels/espace-studio.webp',
    alt: 'Panneaux de montage translucides, miniatures de plans produit et ligne de temps dans une scène sombre aux accents cyan.',
    mention: 'Illustration générée',
    dossier: 'studio',
    usage: 'accueil',
  },
  {
    id: 'grow-commercant',
    src: '/landing/visuels/grow-commercant.webp',
    alt: 'Comptoir de boutique en bois laqué, carnet fermé et balance de laiton sous une lumière violette et ambrée.',
    mention: 'Illustration générée',
    dossier: 'grow',
    usage: 'accueil',
  },
];

export function visuelParId(id: string): VisuelLanding | undefined {
  return visualAssets.find((visuel) => visuel.id === id);
}

export function visuelsDuDossier(dossier: DossierVisuel): VisuelLanding[] {
  return visualAssets.filter((visuel) => visuel.dossier === dossier);
}

export function visuelsLanding(): VisuelLanding[] {
  return visualAssets.filter((visuel) => visuel.usage === 'landing');
}
