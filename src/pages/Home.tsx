import { Link } from 'react-router-dom';
import { ArrowRight, BarChart3, Clapperboard, Film, LineChart, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

/**
 * Sélecteur d’espace après connexion — deux cartes seulement.
 *
 * Les deux espaces ne partagent volontairement ni la même composition ni le
 * même rythme : Studio est un plateau de tournage (projecteurs, magenta/rose,
 * mouvement), Grow est un tableau de bord (lignes nettes, violet/orange,
 * colonnes alignées). L’utilisateur reconnaît l’espace avant de lire le titre.
 */
const spaces = [
  {
    name: 'Studio',
    eyebrow: 'Plateau de tournage',
    to: '/app/studio',
    icon: Clapperboard,
    description: 'Produisez vos vidéos publicitaires depuis un seul monteur : choisissez votre modèle, réglez la durée, vérifiez les crédits, puis lancez la création.',
    points: ['Un seul monteur de création', 'Catalogue complet classé par usage', 'Durée et champs obligatoires réels'],
    cta: 'Entrer dans Studio',
  },
  {
    name: 'Grow',
    eyebrow: 'Tableau de bord',
    to: '/app/business',
    icon: BarChart3,
    description: 'Suivez vos prospects, vos relances et votre activité depuis un tableau de bord calme, clair et structuré.',
    points: ['Vue d’ensemble lisible', 'Prospects et relances réunis', 'Données protégées par espace'],
    cta: 'Entrer dans Grow',
  },
] as const;

function StudioStage() {
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden">
      <div className="absolute -left-14 top-8 h-52 w-52 rounded-full bg-[#F0389E]/25 blur-[70px]" />
      <div className="absolute right-2 top-24 h-44 w-44 rounded-full bg-[#FF8A3D]/20 blur-[64px]" />
      <div className="absolute inset-x-6 top-0 h-40 bg-[conic-gradient(from_215deg_at_50%_-8%,transparent_0deg,rgba(240,56,158,.22)_35deg,transparent_72deg,rgba(255,138,61,.18)_120deg,transparent_158deg)]" />
      <div className="absolute inset-x-0 bottom-14 space-y-1.5 px-5 opacity-45">
        <span className="block h-px w-full bg-gradient-to-r from-transparent via-[#F0389E]/60 to-transparent" />
        <span className="block h-px w-4/5 bg-gradient-to-r from-transparent via-[#FB7185]/45 to-transparent" />
        <span className="block h-px w-3/5 bg-gradient-to-r from-transparent via-[#FF8A3D]/40 to-transparent" />
      </div>
      <Film size={190} strokeWidth={0.7} className="absolute -right-8 -bottom-8 text-white/[0.05]" />
      <span className="absolute left-5 top-5 flex items-center gap-1.5 rounded-full border border-[#F0389E]/35 bg-[#F0389E]/10 px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.16em] text-[#FFB3D6]">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#F0389E]" /> En tournage
      </span>
    </div>
  );
}

function GrowDashboard() {
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden">
      <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,.05)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,.05)_1px,transparent_1px)] bg-[size:34px_34px] [mask-image:radial-gradient(ellipse_80%_70%_at_50%_40%,black_35%,transparent_100%)]" />
      <div className="absolute inset-x-5 bottom-16 top-24 flex items-end gap-2">
        {[38, 55, 47, 68, 61, 82, 74, 94].map((height, index) => (
          <span
            key={index}
            className="flex-1 rounded-t"
            style={{
              height: `${height}%`,
              background: index % 3 === 0
                ? 'linear-gradient(180deg, rgba(255,138,61,.55), rgba(255,138,61,.08))'
                : 'linear-gradient(180deg, rgba(139,43,255,.55), rgba(139,43,255,.08))',
            }}
          />
        ))}
      </div>
      <div className="absolute inset-x-5 top-16 space-y-2.5">
        {[0, 1, 2].map((row) => (
          <span key={row} className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-[#FF8A3D]/70" />
            <span className="h-px flex-1 bg-white/12" />
            <span className="h-px w-10 bg-[#8b2bff]/50" />
          </span>
        ))}
      </div>
      <LineChart size={180} strokeWidth={0.7} className="absolute -right-6 -bottom-6 text-white/[0.045]" />
    </div>
  );
}

export default function Home() {
  const { profile } = useAuth();
  const firstName = profile?.display_name?.trim().split(/\s+/)[0];

  return (
    <div className="relative isolate min-h-[calc(100dvh-5rem)] overflow-hidden bg-[#050106] px-4 py-8 text-white sm:px-8 lg:px-12 lg:py-12" data-testid="space-chooser">
      <div aria-hidden="true" className="pointer-events-none absolute -left-40 -top-48 -z-10 h-[32rem] w-[32rem] rounded-full bg-[#F0389E]/15 blur-[130px]" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-56 -right-44 -z-10 h-[35rem] w-[35rem] rounded-full bg-[#8b2bff]/15 blur-[140px]" />

      <header className="mx-auto max-w-5xl text-center">
        <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-[#FF8A3D]">{firstName ? `Bienvenue, ${firstName}` : 'Bienvenue'}</p>
        <h1 className="mt-3 font-display text-3xl font-semibold tracking-[-0.045em] sm:text-5xl">Choisissez votre espace</h1>
        <p className="mx-auto mt-4 max-w-2xl text-sm leading-6 text-[#B9AFC7] sm:text-base">Deux univers séparés, un seul accès. Votre choix ouvre directement l’espace correspondant.</p>
      </header>

      <main className="mx-auto mt-9 grid max-w-5xl gap-4 lg:grid-cols-2 lg:gap-6">
        {spaces.map((space) => {
          const Icon = space.icon;
          const studio = space.name === 'Studio';
          return (
            <Link
              key={space.name}
              to={space.to}
              className={`group relative flex min-h-[25rem] flex-col overflow-hidden rounded-[1.8rem] border p-5 transition duration-300 hover:-translate-y-1 sm:p-7 ${
                studio
                  ? 'border-[#F0389E]/25 bg-[#0B0410] hover:border-[#F0389E]/60'
                  : 'border-[#8b2bff]/25 bg-[#080611] hover:border-[#8b2bff]/60'
              }`}
            >
              {studio ? <StudioStage /> : <GrowDashboard />}
              <div className="relative flex h-full flex-col">
                <div className="flex items-center justify-between gap-2">
                  <span className={`grid h-12 w-12 place-items-center rounded-2xl border ${studio ? 'border-[#F0389E]/35 bg-[#F0389E]/10 text-[#FFB3D6]' : 'border-[#8b2bff]/40 bg-[#8b2bff]/12 text-[#CDB6FF]'}`}>
                    <Icon size={22} />
                  </span>
                  <span className={`rounded-full border px-3 py-1 text-[9.5px] font-semibold uppercase tracking-[0.18em] ${studio ? 'border-[#F0389E]/30 bg-[#F0389E]/[0.08] text-[#FFB3D6]' : 'border-white/15 bg-black/25 text-white/60'}`}>
                    {space.eyebrow}
                  </span>
                </div>

                <h2 className="mt-7 font-display text-4xl font-semibold tracking-[-0.045em]">{space.name}</h2>
                <p className="mt-3 max-w-md text-[13.5px] leading-6 text-[#D9CFE4]">{space.description}</p>

                <ul className={`mt-6 space-y-3 text-[12px] text-[#B9AFC7] ${studio ? '' : 'border-l border-white/10 pl-3'}`}>
                  {space.points.map((point) => (
                    <li key={point} className="flex items-center gap-2">
                      {studio ? <Sparkles size={12} className="text-[#FF8A3D]" /> : <span className="h-px w-3 bg-[#FF8A3D]/70" />}
                      {point}
                    </li>
                  ))}
                </ul>

                <span className={`mt-auto inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition group-hover:brightness-110 ${
                  studio
                    ? 'bg-gradient-to-r from-[#F0389E] via-[#FB7185] to-[#FF8A3D] text-[#1A0510] shadow-[0_18px_50px_-24px_rgba(240,56,158,.9)]'
                    : 'border border-[#8b2bff]/45 bg-[#8b2bff]/15 text-white'
                }`}>
                  {space.cta}
                  <ArrowRight size={16} />
                </span>
              </div>
            </Link>
          );
        })}
      </main>

      <div className="mx-auto mt-6 flex max-w-5xl flex-wrap items-center justify-center gap-x-5 gap-y-2 text-center text-[11px] text-white/45">
        <span>Crédits Studio séparés</span>
        <span aria-hidden="true">·</span>
        <span>Données métier isolées</span>
        <span aria-hidden="true">·</span>
        <span>Crédits et quotas séparés</span>
      </div>
      <p className="mx-auto mt-4 flex max-w-5xl items-center justify-center gap-2 text-center text-[11px] text-white/40">
        <ShieldCheck size={13} className="text-emerald-400" /> Vos données sont protégées et accessibles uniquement par vous.
      </p>
    </div>
  );
}
