import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity, BellRing, Boxes, Brain, Calculator, CircleDollarSign, Coins,
  Database, FileClock, History, KeyRound, LayoutDashboard, Palette, Server, Settings2, Shield,
  Store, Tag, TrendingUp, Users, Wallet, type LucideIcon,
} from 'lucide-react';
import { cn } from '../../components/ui';

/**
 * Coquille du SORAHNEX Admin Control Center.
 *
 * Menu latéral structuré en domaines de contrôle (vue générale, revenus,
 * coûts & fournisseurs, Studio, Business Grow, utilisateurs, contrôle &
 * paramètres). Chaque entrée bascule une section réelle déjà alimentée par
 * les API d'administration existantes : la coquille ne crée ni page ni
 * bouton fictif, elle réorganise l'accès aux outils réels.
 *
 * Sur mobile, la même navigation devient une rangée défilante collée sous
 * la barre supérieure de l'application.
 */
export interface AdminSectionItem {
  id: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
}

export interface AdminSectionGroup {
  id: string;
  label: string;
  items: AdminSectionItem[];
}

export function adminSectionGroups(badges: { users: number; recharges: number; alerts: number }): AdminSectionGroup[] {
  return [
    { id: 'general', label: 'Vue générale', items: [
      { id: 'overview', label: 'Tableau de bord', icon: LayoutDashboard },
      { id: 'kpis', label: 'KPI & MRR', icon: TrendingUp },
    ]},
    { id: 'finance', label: 'Revenus & finances', items: [
      { id: 'revenues', label: 'Revenus', icon: CircleDollarSign },
      { id: 'recharges', label: 'Recharges & crédits', icon: Coins, badge: badges.recharges || undefined },
      { id: 'saspay', label: 'Paiements SasPay', icon: Wallet },
    ]},
    { id: 'couts', label: 'Coûts & fournisseurs', items: [
      { id: 'providers', label: 'État des fournisseurs', icon: Server },
      { id: 'ai-core', label: 'Contrôle IA', icon: Brain },
      { id: 'settings-budget', label: 'Budgets, seuils & alertes', icon: BellRing, badge: badges.alerts || undefined },
    ]},
    { id: 'studio', label: 'Studio', items: [
      { id: 'studio-catalog', label: 'Catalogue commercial', icon: Store },
      { id: 'studio-pricing', label: 'Tarification & marges', icon: Calculator },
      { id: 'credit-packs', label: 'Packs de crédits', icon: Coins },
      { id: 'models', label: 'Catalogue fournisseur', icon: Database },
      { id: 'studio-activity', label: 'Activité Studio', icon: Activity },
      { id: 'video-pricing', label: 'Grille vidéo historique', icon: History },
    ]},
    { id: 'business', label: 'Business Grow', items: [
      { id: 'growth-activity', label: 'Activité Grow', icon: TrendingUp },
      { id: 'services', label: 'Services & offres', icon: Boxes },
      { id: 'plans', label: 'Formules Business Grow', icon: Tag },
    ]},
    { id: 'users', label: 'Utilisateurs', items: [
      { id: 'users', label: 'Utilisateurs & rôles', icon: Users, badge: badges.users || undefined },
    ]},
    { id: 'system', label: 'Contrôle & paramètres', items: [
      { id: 'audit', label: 'Journal d’audit', icon: FileClock },
      { id: 'admin-password', label: 'Mon mot de passe', icon: KeyRound },
      { id: 'settings-general', label: 'Paramètres généraux', icon: Settings2 },
      { id: 'brand', label: 'Identité de marque', icon: Palette },
    ]},
  ];
}

function SectionButton({ item, active, onSelect }: { item: AdminSectionItem; active: boolean; onSelect: (id: string) => void }) {
  const Icon = item.icon;
  return (
    <button
      type="button"
      onClick={() => onSelect(item.id)}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium transition',
        active
          ? 'bg-gradient-to-r from-brand-500/[0.18] to-brand-500/[0.04] text-white ring-1 ring-inset ring-brand-300/25'
          : 'text-gris-400 hover:bg-white/[0.05] hover:text-white',
      )}
    >
      <Icon size={17} className={active ? 'text-brand-200' : 'text-gris-500'} aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {typeof item.badge === 'number' && item.badge > 0 && (
        <span className="shrink-0 rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-200" aria-label={`${item.badge} en attente`}>
          {item.badge > 99 ? '99+' : item.badge}
        </span>
      )}
    </button>
  );
}

export function AdminShell({
  active, onSelect, badges, brandVars, children,
}: {
  active: string;
  onSelect: (id: string) => void;
  badges: { users: number; recharges: number; alerts: number };
  /** Variables CSS de marque appliquées à toute la console. */
  brandVars?: CSSProperties;
  children: ReactNode;
}) {
  const groups = adminSectionGroups(badges);
  const flat = groups.flatMap((g) => g.items);
  const activeItem = flat.find((i) => i.id === active);

  return (
    <div className="-mx-4 -mt-6 flex items-start sm:-mx-6 lg:-mt-8" style={brandVars} data-testid="admin-control-center">
      {/* Barre latérale (bureau) */}
      <aside className="sticky top-16 hidden h-[calc(100dvh-4rem)] w-[284px] shrink-0 flex-col overflow-y-auto overscroll-contain border-r border-white/[0.07] bg-[#070d13]/95 px-3 py-5 backdrop-blur-2xl lg:flex" aria-label="Sections du centre de contrôle">
        <div className="px-2 pb-4">
          <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-brand-200">
            <Shield size={13} aria-hidden="true" /> SORAHNEX
          </p>
          <p className="mt-1 font-display text-[17px] font-semibold leading-tight tracking-[-0.02em] text-white">Admin Control Center</p>
          <p className="mt-1 text-[11px] leading-relaxed text-gris-400">Pilotage réel de la plateforme, données vérifiées uniquement.</p>
        </div>
        <nav className="flex-1 space-y-5 pb-4">
          {groups.map((group) => (
            <section key={group.id} aria-label={group.label}>
              <h2 className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-gris-500">{group.label}</h2>
              <div className="space-y-0.5">
                {group.items.map((item) => (
                  <SectionButton key={item.id} item={item} active={item.id === active} onSelect={onSelect} />
                ))}
              </div>
            </section>
          ))}
        </nav>
        <div className="border-t border-white/[0.07] pt-3">
          <Link to="/app" className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium text-gris-400 transition hover:bg-white/[0.05] hover:text-white">
            <LayoutDashboard size={17} aria-hidden="true" /> Retour aux espaces
          </Link>
          <p className="px-3 pt-1 text-[10px] leading-relaxed text-gris-600">Actions sensibles : confirmation systématique et journal d’audit.</p>
        </div>
      </aside>

      {/* Colonne de contenu */}
      <div className="min-w-0 flex-1 px-4 pt-5 sm:px-6 lg:pt-6">
        {/* Navigation mobile : rangée défilante collée sous la barre de l'app */}
        <div className="sticky top-16 z-20 -mx-4 mb-5 border-b border-white/[0.07] bg-[#04070b]/90 px-4 py-2 backdrop-blur-xl sm:-mx-6 sm:px-6 lg:hidden">
          <p className="truncate text-[11px] font-semibold text-white" aria-current="page">
            {activeItem?.label ?? 'Centre de contrôle'}
          </p>
          <nav className="mt-1.5 flex gap-1.5 overflow-x-auto pb-1" aria-label="Sections du centre de contrôle">
            {flat.map((item) => {
              const Icon = item.icon;
              const isActive = item.id === active;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold transition',
                    isActive ? 'border-brand-300/40 bg-brand-400/15 text-white' : 'border-white/[0.09] text-gris-400 hover:text-white',
                  )}
                >
                  <Icon size={12} aria-hidden="true" /> {item.label}
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="rounded-full bg-amber-400/20 px-1.5 text-[9px] font-bold text-amber-200">{item.badge > 99 ? '99+' : item.badge}</span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
        {children}
      </div>
    </div>
  );
}
