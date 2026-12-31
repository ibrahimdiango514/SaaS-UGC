import { Link } from 'react-router-dom';
import { ArrowLeftRight, ArrowRight, Brain, Clapperboard, LayoutDashboard } from 'lucide-react';
import { cn } from './ui';

/**
 * Barre d'espace : rappelle en permanence dans quel univers on se trouve
 * (identité couleur + nom + rôle de l'espace) et propose les sorties
 * légitimes : l'accueil de cet espace, l'autre espace, et le sélecteur
 * « Tous les espaces ».
 *
 * Aucune permission n'est modifiée : le dock ne fait que LIRE le périmètre
 * déjà déterminé par la route, et pointe vers des pages existantes.
 */
export type DockScope = 'studio' | 'business' | 'hub' | 'admin';

const IDENTITY: Record<Exclude<DockScope, 'hub'>, {
  label: string;
  detail: string;
  mission: string;
  icon: typeof Clapperboard;
  home: string;
  overview: string;
  overviewLabel: string;
  other: { to: string; label: string; icon: typeof Clapperboard };
  accent: string;
}> = {
  studio: {
    label: 'Studio',
    detail: 'Vidéos',
    mission: 'Créer vos publicités vidéo',
    icon: Clapperboard,
    home: '/app/studio',
    overview: '/app/projets',
    overviewLabel: 'Projets',
    other: { to: '/app/business', label: 'Grow', icon: Brain },
    accent: 'border-cyan-300/20 bg-cyan-400/[0.06]',
  },
  business: {
    label: 'Grow',
    detail: 'Pilotage',
    mission: 'Piloter votre entreprise',
    icon: Brain,
    home: '/app/business',
    overview: '/app/business',
    overviewLabel: 'Vue d’ensemble',
    other: { to: '/app/studio', label: 'Studio', icon: Clapperboard },
    accent: 'border-violet-300/20 bg-violet-400/[0.06]',
  },
  admin: {
    label: 'Administration SORAHNEX',
    detail: 'Console propriétaire',
    mission: 'Contrôler l’activité du SaaS',
    icon: LayoutDashboard,
    home: '/admin',
    overview: '/admin',
    overviewLabel: 'Console',
    other: { to: '/app', label: 'Espaces', icon: ArrowLeftRight },
    accent: 'border-white/[0.12] bg-white/[0.04]',
  },
};

export function WorkspaceDock({ scope, currentPath }: { scope: Exclude<DockScope, 'hub'>; currentPath: string }) {
  const identity = IDENTITY[scope];
  const Icon = identity.icon;
  const OtherIcon = identity.other.icon;

  return (
    <div className={cn('vy-dock mb-4 rounded-2xl border p-3', identity.accent)} data-testid="workspace-dock" data-scope={scope}>
      <div className="flex items-center gap-3">
        <span className="vy-dock-mark" aria-hidden="true"><Icon size={15} /></span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-[12px] font-semibold tracking-[-0.01em] text-white">{identity.label}</p>
          <p className="truncate text-[10px] text-gris-400"><span>{identity.detail}</span> · {identity.mission}</p>
        </div>
        <Link
          to="/app"
          title="Tous les espaces"
          aria-label="Tous les espaces"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-gris-300 transition hover:border-white/20 hover:text-white"
        >
          <ArrowLeftRight size={14} />
        </Link>
      </div>
      {scope !== 'admin' && (
        <nav aria-label="Sorties de l’espace" className="mt-3 flex items-center gap-1.5">
          {currentPath !== identity.overview && (
            <Link
              to={identity.overview}
              className="inline-flex min-h-9 flex-1 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-[10.5px] font-medium text-gris-200 transition hover:border-white/20 hover:text-white"
            >
              {identity.overviewLabel}
            </Link>
          )}
          <Link
            to={identity.other.to}
            title={`Passer à ${identity.other.label}`}
            className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-[10.5px] font-medium text-gris-200 transition hover:border-white/20 hover:text-white"
          >
            <OtherIcon size={12} aria-hidden="true" />
            Aller à {identity.other.label}
            <ArrowRight size={11} aria-hidden="true" />
          </Link>
        </nav>
      )}
    </div>
  );
}
