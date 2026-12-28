/** Business Grow 2 — primitives d'interface partagées (direction sombre, noir/cyan/blanc). */

import type { ReactNode } from 'react';
import { cn } from '../components/ui';

export const inputCls =
  'w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-slate-500 outline-none focus:border-cyan-400/60 focus:ring-2 focus:ring-cyan-400/20';
export const labelCls = 'mb-1 block text-[11px] font-medium uppercase tracking-wider text-slate-400';
export const btnCyan =
  'inline-flex items-center gap-2 rounded-xl bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-50';
export const btnGhost =
  'inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-400/40 hover:text-white disabled:opacity-50';
export const btnDanger =
  'inline-flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-400/10 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-400/20 disabled:opacity-50';

export function EntetePage({ titre, sousTitre, action }: { titre: string; sousTitre?: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">{titre}</h1>
        {sousTitre && <p className="mt-1 max-w-2xl text-sm text-slate-400">{sousTitre}</p>}
      </div>
      {action}
    </div>
  );
}

export function Panneau({ children, className, titre }: { children: ReactNode; className?: string; titre?: string }) {
  return (
    <section className={cn('rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4 sm:p-5', className)}>
      {titre && <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-300">{titre}</h2>}
      {children}
    </section>
  );
}

export function Champ({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn('block', className)}>
      <span className={labelCls}>{label}</span>
      {children}
    </label>
  );
}

export function BadgeStatut({ texte, ton = 'neutre' }: { texte: string; ton?: 'neutre' | 'cyan' | 'emerald' | 'amber' | 'rose' }) {
  const tons: Record<string, string> = {
    neutre: 'border-white/10 bg-white/[0.04] text-slate-300',
    cyan: 'border-cyan-400/30 bg-cyan-400/10 text-cyan-200',
    emerald: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
    amber: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
    rose: 'border-rose-400/30 bg-rose-400/10 text-rose-200',
  };
  return <span className={cn('inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium', tons[ton])}>{texte}</span>;
}

export function Vide({ texte }: { texte: string }) {
  return (
    <div className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-sm text-slate-500">{texte}</div>
  );
}

export function Stat({ label, valeur, sous }: { label: string; valeur: ReactNode; sous?: string }) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
      <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">{label}</p>
      <p className="mt-1 text-2xl font-bold text-white">{valeur}</p>
      {sous && <p className="mt-1 text-xs text-slate-500">{sous}</p>}
    </div>
  );
}

/** Mini graphique en barres (SVG), sans librairie. */
export function Barres({ valeurs, hauteur = 120 }: { valeurs: Array<{ label: string; valeur: number }>; hauteur?: number }) {
  if (!valeurs.length) return <Vide texte="Aucune donnée sur la période." />;
  const max = Math.max(...valeurs.map((v) => v.valeur), 1);
  const largeur = 640;
  const pas = largeur / valeurs.length;
  return (
    <div>
      <svg viewBox={`0 0 ${largeur} ${hauteur}`} className="w-full" role="img" aria-label="Graphique">
        {valeurs.map((v, i) => {
          const h = Math.max(2, (v.valeur / max) * (hauteur - 18));
          return (
            <g key={`${v.label}-${i}`}>
              <rect x={i * pas + pas * 0.18} y={hauteur - h} width={pas * 0.64} height={h} rx={3} fill="#22d3ee" opacity={0.85}>
                <title>{`${v.label} : ${Math.round(v.valeur)}`}</title>
              </rect>
            </g>
          );
        })}
      </svg>
      <div className="mt-1 flex justify-between text-[10px] text-slate-500">
        <span>{valeurs[0].label}</span>
        <span>{valeurs[valeurs.length - 1].label}</span>
      </div>
    </div>
  );
}

export function lienWhatsApp(telephone: string, message: string): string | null {
  const numero = telephone.replace(/[^\d]/g, '');
  if (!numero) return null;
  return `https://wa.me/${numero}?text=${encodeURIComponent(message)}`;
}

export function duree(minutes: number | null): string {
  if (minutes === null || !Number.isFinite(minutes)) return '—';
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const heures = Math.floor(minutes / 60);
  const reste = Math.round(minutes % 60);
  return reste ? `${heures} h ${reste} min` : `${heures} h`;
}

export function dateFr(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso.length <= 10 ? `${iso}T00:00:00Z` : iso);
  if (!Number.isFinite(d.getTime())) return iso;
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
}

export function horodatage(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d);
}
