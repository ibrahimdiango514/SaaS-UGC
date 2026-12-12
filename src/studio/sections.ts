import type { LucideIcon } from 'lucide-react';
import { Clapperboard, Layers3, Store } from 'lucide-react';

export type SectionStatus = 'live' | 'prepared';

export interface StudioSection {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  icon: LucideIcon;
  status: SectionStatus;
  route: string;
  /** Roadmap group: displayed as a clearly-labelled "préparé" space. */
  group: 'creation' | 'library' | 'roadmap';
}

/**
 * Périmètre du Studio : créer une vidéo, la retrouver dans Projets, la modifier
 * à la main. Tout ce qui était « préparé » (Image Studio, Avatar Studio, Audio,
 * Cinéma, Workflows, Agents…) a été retiré : les pages et les routes
 * correspondantes redirigent vers /app/studio.
 */
export const STUDIO_SECTIONS: StudioSection[] = [
  {
    id: 'video', label: 'Video Studio', shortLabel: 'Vidéo', icon: Clapperboard, status: 'live',
    route: '/app/studio', group: 'creation',
    description: 'Création vidéo, modèles compatibles, crédits et suivi en temps réel.',
  },
  {
    id: 'shop', label: 'Catalogue', shortLabel: 'Catalogue', icon: Store, status: 'live',
    route: '/app/studio/boutique', group: 'creation',
    description: 'Des modèles sélectionnés par SORAHNEX, avec leur coût au devis avant chaque génération.',
  },
  {
    id: 'projects', label: 'Mes projets', shortLabel: 'Projets', icon: Layers3, status: 'live',
    route: '/app/projets', group: 'library',
    description: 'Vos projets, les vidéos générées et les créations enregistrées, au même endroit.',
  },
];

export const NAV_SECTIONS = STUDIO_SECTIONS.filter((s) => s.group !== 'roadmap');
export const ROADMAP_SECTIONS: StudioSection[] = [];
