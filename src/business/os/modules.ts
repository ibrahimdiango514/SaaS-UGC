/**
 * Navigation Business Grow — nouvelle architecture (reconstruction 28 déc. 2026).
 *
 * Source unique pour la navigation globale de l'app (`src/navigation/config.ts`)
 * et pour la résolution module ↔ URL. Trois espaces : Agent IA, Centre de
 * pilotage (briefing + KPI), Fonctionnalités (les 18, en 5 groupes de
 * navigation qui reprennent les 4 catégories métier + le pilotage).
 * L'ancien Growth OS (modules génériques, écrans retirés) ne pilote plus rien.
 */

import {
  BarChart3, Boxes, CalendarCheck, Car, ClipboardList, FileText, Gauge, HandCoins, Inbox,
  Lock, MapPin, PackageX, Factory, ShieldCheck, Sparkles, TrendingUp, Truck, Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { FeatureKey } from '../../businessgrow/model';

export type GrowthOsModule = FeatureKey | 'agent';

export interface GrowthOsNavItem {
  key: GrowthOsModule;
  label: string;
  shortLabel: string;
  description: string;
  path: string;
  icon: LucideIcon;
}

export interface GrowthOsNavGroup {
  id: string;
  label: string;
  items: readonly GrowthOsNavItem[];
}

export const GROWTH_OS_NAV: readonly GrowthOsNavGroup[] = [
  {
    id: 'pilotage',
    label: 'Centre de pilotage',
    items: [
      {
        key: 'briefing', label: 'Briefing quotidien', shortLabel: 'Briefing',
        description: 'Ce qui s\'est passé, les urgences du jour et les actions à mener',
        path: '/app/business/briefing', icon: ClipboardList,
      },
      {
        key: 'bi', label: 'Business Intelligence', shortLabel: 'KPI',
        description: 'Chiffre d\'affaires, marges, encaissements et performances, par période',
        path: '/app/business/bi', icon: BarChart3,
      },
      {
        key: 'agent', label: 'Agent IA', shortLabel: 'Agent IA',
        description: 'Discutez avec votre entreprise : analyses et actions préparées, à confirmer',
        path: '/app/business/agent', icon: Sparkles,
      },
    ],
  },
  {
    id: 'vendre',
    label: 'Vendre',
    items: [
      {
        key: 'crm', label: 'CRM intelligent', shortLabel: 'CRM',
        description: 'Fiches clients, historique, pipeline et prochaines actions',
        path: '/app/business/crm', icon: Users,
      },
      {
        key: 'repondre', label: "Répondre d'abord", shortLabel: 'Demandes',
        description: 'Capturez la demande entrante et répondez avant le concurrent',
        path: '/app/business/repondre', icon: Inbox,
      },
      {
        key: 'tournee', label: 'Tournée commerciale', shortLabel: 'Tournée',
        description: 'Visites du jour par zone, commandes et encaissements sur place',
        path: '/app/business/tournee', icon: MapPin,
      },
      {
        key: 'rendez-vous', label: 'Rendez-vous tenus', shortLabel: 'Rendez-vous',
        description: 'Confirmation WhatsApp, rappels et absents signalés',
        path: '/app/business/rendez-vous', icon: CalendarCheck,
      },
      {
        key: 'parrainage', label: 'Parrainage mesuré', shortLabel: 'Parrainage',
        description: 'Qui vous apporte vraiment des clients, compté en ventes conclues',
        path: '/app/business/parrainage', icon: Users,
      },
    ],
  },
  {
    id: 'tresorerie',
    label: 'Trésorerie & marges',
    items: [
      {
        key: 'sentinelle', label: 'Sentinelle trésorerie', shortLabel: 'Sentinelle',
        description: 'Le trou de cash vu des semaines avant, et les leviers chiffrés',
        path: '/app/business/sentinelle', icon: Gauge,
      },
      {
        key: 'accords', label: 'Accords échelonnés', shortLabel: 'Accords',
        description: 'Être payé en plusieurs fois, avec promesses datées et relances',
        path: '/app/business/accords', icon: HandCoins,
      },
      {
        key: 'prix-revient', label: 'Prix de revient réel', shortLabel: 'Marges',
        description: 'La vraie marge, produit par produit, coûts incomplets signalés',
        path: '/app/business/prix-revient', icon: TrendingUp,
      },
      {
        key: 'dossier', label: 'Dossier finançable', shortLabel: 'Dossier',
        description: 'Un dossier prêteur assemblé depuis vos données réelles',
        path: '/app/business/dossier', icon: FileText,
      },
    ],
  },
  {
    id: 'stock',
    label: 'Stock & production',
    items: [
      {
        key: 'rupture', label: 'Rupture zéro', shortLabel: 'Ruptures',
        description: 'Produits sous le seuil et commande fournisseur pré-remplie',
        path: '/app/business/rupture', icon: PackageX,
      },
      {
        key: 'destockage', label: 'Déstockage des dormants', shortLabel: 'Dormants',
        description: 'L\'argent qui dort sur vos étagères, calculé depuis vos factures',
        path: '/app/business/destockage', icon: Boxes,
      },
      {
        key: 'production', label: 'Production du jour & pertes', shortLabel: 'Production',
        description: 'Rendement et pertes de l\'atelier ou de la cuisine, chaque jour',
        path: '/app/business/production', icon: Factory,
      },
      {
        key: 'fournisseurs', label: 'Fiabilité fournisseurs', shortLabel: 'Fournisseurs',
        description: 'Délais réels contre annoncés, livraisons partielles et retards',
        path: '/app/business/fournisseurs', icon: Truck,
      },
    ],
  },
  {
    id: 'confiance',
    label: 'Confiance & contrôle',
    items: [
      {
        key: 'caisse', label: 'Caisse sous contrôle', shortLabel: 'Caisse',
        description: 'Clôtures attribuées par employé et écarts écrits noir sur blanc',
        path: '/app/business/caisse', icon: Lock,
      },
      {
        key: 'preuves', label: 'Coffre-fort de preuves', shortLabel: 'Preuves',
        description: 'Références et concordance de chaque remise et encaissement',
        path: '/app/business/preuves', icon: ShieldCheck,
      },
      {
        key: 'carnet', label: 'Carnet véhicule', shortLabel: 'Véhicules',
        description: 'Kilomètres, carburant et coûts par véhicule justifiés',
        path: '/app/business/carnet', icon: Car,
      },
    ],
  },
];

export const GROWTH_OS_MODULES: readonly GrowthOsNavItem[] = GROWTH_OS_NAV.flatMap((group) => group.items);

/**
 * Actions principales du quotidien. Toutes pointent vers un écran existant :
 * aucune mutation n'est déclenchée directement depuis ce bandeau.
 */
export const GROWTH_OS_QUICK_ACTIONS: readonly {
  to: string;
  label: string;
  hint: string;
  icon: LucideIcon;
}[] = [
  { to: '/app/business/repondre', label: 'Demande entrante', hint: 'Capturer et répondre avant le concurrent', icon: Inbox },
  { to: '/app/business/briefing', label: 'Briefing du jour', hint: 'Les urgences de la journée, en un coup d\'œil', icon: ClipboardList },
  { to: '/app/business/agent', label: 'Agent IA', hint: 'Demander une analyse ou préparer une action', icon: Sparkles },
  { to: '/app/business/sentinelle', label: 'Trésorerie', hint: 'Vérifier l\'horizon de trésorerie', icon: Gauge },
];

export function growthOsModule(key: GrowthOsModule): GrowthOsNavItem {
  return GROWTH_OS_MODULES.find((item) => item.key === key) ?? GROWTH_OS_MODULES[0];
}

/** Résout le module depuis l'URL réelle, avec repli honnête sur le briefing. */
export function growthOsModuleFromPath(pathname: string): GrowthOsModule {
  const rest = pathname.replace(/^\/app\/business\/?/, '').replace(/\/+$/, '');
  const segment = rest.split('/')[0] ?? '';
  const match = GROWTH_OS_MODULES.find((item) => item.key === segment);
  return match?.key ?? 'briefing';
}

/** Anciennes URL (`?section=...&growthTab=...`) redirigées vers les nouveaux écrans. */
export function legacyGrowthOsPath(section: string | null, growthTab: string | null): string | null {
  if (section === 'chat') return '/app/business/agent';
  if (section === 'growth') {
    if (growthTab === 'relations') return '/app/business/crm';
    if (growthTab === 'finance') return '/app/business/sentinelle';
    return '/app/business/bi';
  }
  if (section === 'company' || section === 'memory' || section === 'providers' || section === 'integrations' || section === 'ai') {
    return '/app/business/agent';
  }
  return null;
}
