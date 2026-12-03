import type { LucideIcon } from 'lucide-react';
import {
  Boxes, Brain, Clapperboard, Coins, CreditCard, FileText, FolderKanban,
  LayoutDashboard, Menu, Scissors, Settings, Users,
} from 'lucide-react';
import { GROWTH_OS_NAV } from '../business/os/modules';

export type WorkspaceScope = 'studio' | 'business';

export interface WorkspaceNavItem {
  to: string;
  label: string;
  description: string;
  icon: LucideIcon;
  /** Un onglet « préparation » reste visible mais clairement étiqueté. */
  badge?: string;
  /** `/app/business/modules` reste actif sur `/app/business/modules/:key`. */
  matchPrefix?: boolean;
  /** N'est actif que si ces paramètres sont absents (vue d'ensemble). */
  onlyWithoutParams?: string[];
  keywords?: string[];
}

export interface WorkspaceNavGroup {
  id: string;
  label: string;
  hint?: string;
  icon: LucideIcon;
  items: WorkspaceNavItem[];
  /** Groupe ouvert au premier affichage, hors route active. */
  defaultOpen?: boolean;
}

export interface WorkspaceShortcut {
  to: string;
  label: string;
  icon: LucideIcon;
}

/**
 * Navigation SORAHNEX Studio.
 *
 * Périmètre volontairement réduit : créer une vidéo, éditer le montage,
 * retrouver ses projets. L'agent IA n'y figure pas — il vit dans Grow.
 *
 * Trois groupes seulement, chacun avec des destinations réelles.
 */
export const STUDIO_NAV_GROUPS: WorkspaceNavGroup[] = [
  {
    id: 'creation',
    label: 'Créer',
    hint: 'Monteur de création',
    icon: Clapperboard,
    defaultOpen: true,
    items: [
      {
        to: '/app/studio',
        label: 'Créer une vidéo',
        description: 'Catégories, modèles, fichiers et génération',
        icon: Clapperboard,
        keywords: ['video', 'ugc', 'generer', 'creer', 'modele'],
      },
      {
        to: '/app/projets',
        label: 'Projets',
        description: 'Vidéos produites et montages en cours',
        icon: FolderKanban,
        matchPrefix: true,
        keywords: ['projet', 'video', 'montage', 'brouillon'],
      },
    ],
  },
  {
    id: 'edition',
    label: 'Édition',
    hint: 'Montage manuel et scripts',
    icon: Scissors,
    items: [
      {
        to: '/app/studio/montage',
        label: 'Montage manuel',
        description: 'Couper, rallonger, ajouter un texte et changer le son',
        icon: Scissors,
        keywords: ['montage', 'editeur', 'sous-titres', 'export'],
      },
      {
        to: '/app/studio/scripts',
        label: 'Scripts vidéo',
        description: 'Écrire et reprendre les scripts des vidéos',
        icon: FileText,
        keywords: ['script', 'texte', 'hook', 'contenu'],
      },
    ],
  },
  {
    id: 'compte',
    label: 'Compte',
    hint: 'Crédits et préférences',
    icon: Settings,
    items: [
      {
        to: '/app/credits',
        label: 'Crédits Studio',
        description: 'Solde et historique d’usage',
        icon: Coins,
        keywords: ['credits', 'solde', 'usage'],
      },
      {
        to: '/app/parametres',
        label: 'Paramètres',
        description: 'Compte, langue et préférences',
        icon: Settings,
        keywords: ['parametres', 'compte', 'profil'],
      },
    ],
  },
];

/**
 * Navigation SORAHNEX Grow.
 *
 * Dérivée du Growth OS : une seule source de vérité pour les modules métier.
 * Les anciens groupes dupliqués (`config.ts` vs `os/modules.ts`) divergeaient à
 * chaque ajout de module ; ce n'est plus possible.
 */
export const BUSINESS_NAV_GROUPS: WorkspaceNavGroup[] = [
  ...GROWTH_OS_NAV.map((group, index) => ({
    id: group.id,
    label: group.label,
    icon: group.items[0]?.icon ?? Boxes,
    defaultOpen: index < 2,
    items: group.items.map((item): WorkspaceNavItem => ({
      to: item.path,
      label: item.label,
      description: item.description,
      icon: item.icon,
      keywords: [item.shortLabel.toLowerCase(), item.key],
    })),
  })),
  {
    id: 'outils',
    label: 'Outils et compte',
    hint: 'Catalogue de modules, formule et préférences',
    icon: Boxes,
    items: [
      {
        to: '/app/business/modules',
        label: 'Modules métier',
        description: 'Catalogue complet des modules et de leurs données',
        icon: Boxes,
        badge: '21',
        matchPrefix: true,
        keywords: ['modules', 'outils', 'metier', 'catalogue'],
      },
      {
        to: '/app/business/abonnement',
        label: 'Formule SORAHNEX Grow',
        description: 'Abonnement et limites de l’espace métier',
        icon: CreditCard,
        keywords: ['formule', 'abonnement', 'plan', 'prix'],
      },
      {
        to: '/app/parametres',
        label: 'Paramètres du compte',
        description: 'Profil, langue et sécurité',
        icon: Settings,
        keywords: ['parametres', 'compte', 'profil', 'securite'],
      },
    ],
  },
];

export const STUDIO_SHORTCUTS: WorkspaceShortcut[] = [
  { to: '/app/studio', label: 'Créer', icon: Clapperboard },
  { to: '/app/projets', label: 'Projets', icon: FolderKanban },
  { to: '/app/studio/montage', label: 'Montage', icon: Scissors },
];

export const BUSINESS_SHORTCUTS: WorkspaceShortcut[] = [
  { to: '/app/business', label: 'Vue', icon: LayoutDashboard },
  { to: '/app/business/crm', label: 'CRM', icon: Users },
  { to: '/app/business/pipeline', label: 'Pipeline', icon: Boxes },
];

export interface MobileNavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Ouvre le tiroir complet au lieu de naviguer (entrée « Plus »). */
  opensDrawer?: boolean;
}

/**
 * Barre du bas de SORAHNEX Studio.
 *
 * Quatre destinations réelles et une entrée « Plus » : les outils secondaires
 * (scripts, avatars, crédits, paramètres) restent dans le tiroir sans encombrer
 * l'écran d'un téléphone.
 */
export const STUDIO_MOBILE_NAV: MobileNavItem[] = [
  { to: '/app/studio/accueil', label: 'Accueil', icon: LayoutDashboard },
  { to: '/app/studio', label: 'Créer', icon: Clapperboard },
  { to: '/app/projets', label: 'Projets', icon: FolderKanban },
  { to: '/app/studio/montage', label: 'Montage', icon: Scissors },
  { to: '', label: 'Plus', icon: Menu, opensDrawer: true },
];

/** Barre du bas de SORAHNEX Grow sur Android : quatre destinations + tiroir. */
export const BUSINESS_MOBILE_NAV: MobileNavItem[] = [
  { to: '/app/business', label: 'Accueil', icon: LayoutDashboard },
  { to: '/app/business/crm', label: 'Prospects', icon: Users },
  { to: '/app/business/pipeline', label: 'Ventes', icon: Boxes },
  { to: '/app/business/assistant', label: 'Assistant', icon: Brain },
  { to: '', label: 'Plus', icon: Menu, opensDrawer: true },
];

export function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function filterNavGroups(groups: WorkspaceNavGroup[], query: string): WorkspaceNavGroup[] {
  const needle = normalizeSearch(query);
  if (!needle) return groups;
  return groups
    .map((group) => {
      const groupMatch = normalizeSearch(`${group.label} ${group.hint ?? ''}`).includes(needle);
      const items = group.items.filter((item) => {
        const haystack = normalizeSearch(`${item.label} ${item.description} ${(item.keywords ?? []).join(' ')}`);
        return groupMatch || haystack.includes(needle);
      });
      return { ...group, items };
    })
    .filter((group) => group.items.length > 0);
}

function targetOf(to: string): { path: string; params: URLSearchParams } {
  const [path, query = ''] = to.split('?');
  return { path, params: new URLSearchParams(query) };
}

/** Activation exacte : pathname, paramètres de section et onglet Croissance. */
export function isNavItemActive(item: WorkspaceNavItem, pathname: string, search: string): boolean {
  const target = targetOf(item.to);
  const isPath = item.matchPrefix
    ? pathname === target.path || pathname.startsWith(`${target.path}/`)
    : pathname === target.path;
  if (!isPath) return false;

  const current = new URLSearchParams(search);
  if (item.onlyWithoutParams?.some((param) => current.has(param))) return false;

  for (const [key, value] of target.params.entries()) {
    if (current.get(key) !== value) return false;
  }
  return true;
}

export function activeGroupId(groups: WorkspaceNavGroup[], pathname: string, search: string): string | null {
  return groups.find((group) => group.items.some((item) => isNavItemActive(item, pathname, search)))?.id ?? null;
}
