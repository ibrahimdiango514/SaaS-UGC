import { Link } from 'react-router-dom';
import { ArrowRight, BarChart3, Clapperboard, Film, LineChart, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const spaces = [
  {
    name: 'Studio',
    eyebrow: 'Créer',
    to: '/app/studio',
    icon: Clapperboard,
    className: 'from-[#8B2BFF]/30 via-[#E0248F]/10 to-transparent',
    border: 'hover:border-[#FF5FA8]/60',
    description: 'Produisez vos vidéos publicitaires, choisissez votre modèle et retrouvez vos projets dans un univers de création dynamique.',
    points: ['Un seul monteur', 'Catalogue classé par usage', 'Devis en crédits avant génération'],
    cta: 'Entrer dans Studio',
    motif: Film,
  },
  {
    name: 'Grow',
    eyebrow: 'Piloter',
    to: '/app/business',
    icon: BarChart3,
    className: 'from-[#E0248F]/22 via-[#8B2BFF]/10 to-transparent',
    border: 'hover:border-[#8B2BFF]/60',
    description: 'Suivez vos prospects, vos relances et votre activité depuis un tableau de bord calme, clair et structuré.',
    points: ['Vue d’ensemble lisible', 'Prospects et relances réunis', 'Données protégées par espace'],
    cta: 'Entrer dans Grow',
    motif: LineChart,
  },
] as const;

export default function Home() {
  const { profile } = useAuth();
  const firstName = profile?.display_name?.trim().split(/\s+/)[0];

  return (
    <div className="relative isolate min-h-[calc(100dvh-5rem)] overflow-hidden bg-[#050106] px-4 py-8 text-white sm:px-8 lg:px-12 lg:py-12" data-testid="space-chooser">
      <div aria-hidden="true" className="pointer-events-none absolute -left-40 -top-48 -z-10 h-[32rem] w-[32rem] rounded-full bg-[#8B2BFF]/20 blur-[130px]" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-56 -right-44 -z-10 h-[35rem] w-[35rem] rounded-full bg-[#E0248F]/15 blur-[140px]" />

      <header className="mx-auto max-w-5xl text-center">
        <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-[#FF5FA8]">{firstName ? `Bienvenue, ${firstName}` : 'Bienvenue'}</p>
        <h1 className="mt-3 font-display text-3xl font-semibold tracking-[-0.045em] sm:text-5xl">Choisissez votre espace</h1>
        <p className="mx-auto mt-4 max-w-2xl text-sm leading-6 text-slate-400 sm:text-base">Deux univers séparés, un seul accès. Votre choix ouvre directement l’espace correspondant.</p>
      </header>

      <main className="mx-auto mt-9 grid max-w-5xl gap-4 lg:grid-cols-2 lg:gap-6">
        {spaces.map((space, index) => {
          const Icon = space.icon;
          const Motif = space.motif;
          return (
            <Link key={space.name} to={space.to} className={`group relative min-h-[25rem] overflow-hidden rounded-[1.8rem] border border-white/10 bg-[#09050c] p-5 transition duration-300 hover:-translate-y-1 ${space.border} sm:p-7`} style={{ animationDelay: `${index * 100}ms` }}>
              <div aria-hidden="true" className={`absolute inset-0 bg-gradient-to-br ${space.className}`} />
              <div aria-hidden="true" className="absolute right-[-3rem] top-10 text-white/[0.035] transition duration-500 group-hover:rotate-3 group-hover:scale-105"><Motif size={260} strokeWidth={0.8} /></div>
              <div className="relative flex h-full flex-col">
                <div className="flex items-center justify-between">
                  <span className="grid h-12 w-12 place-items-center rounded-2xl border border-white/15 bg-white/[0.06] text-[#FF5FA8]"><Icon size={22} /></span>
                  <span className="rounded-full border border-white/10 bg-black/20 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-300">{space.eyebrow}</span>
                </div>
                <h2 className="mt-8 font-display text-4xl font-semibold tracking-[-0.04em]">{space.name}</h2>
                <p className="mt-3 max-w-md text-[13.5px] leading-6 text-slate-300">{space.description}</p>
                <ul className="mt-6 space-y-3 text-[12px] text-slate-400">
                  {space.points.map((point) => <li key={point} className="flex items-center gap-2"><Sparkles size={12} className="text-[#FF5FA8]" />{point}</li>)}
                </ul>
                <span className="mt-auto inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#8B2BFF] to-[#E0248F] px-5 text-sm font-semibold shadow-[0_18px_50px_-24px_rgba(224,36,143,.9)] transition group-hover:brightness-110">{space.cta}<ArrowRight size={16} /></span>
              </div>
            </Link>
          );
        })}
      </main>

      <p className="mx-auto mt-6 flex max-w-5xl items-center justify-center gap-2 text-center text-[11px] text-slate-500"><ShieldCheck size={13} className="text-emerald-400" /> Vos données sont protégées et accessibles uniquement par vous.</p>
    </div>
  );
}
