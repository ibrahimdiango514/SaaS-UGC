import { Link } from 'react-router-dom';
import { ArrowRight, BarChart3, Clapperboard, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { GrowComposition, StudioComposition } from '../components/spaces/CompositionsProvisoires';
import { MessageBienvenue } from '../components/accueil/MessageBienvenue';

/**
 * Accueil après connexion — deux espaces plein écran, pas de cartes.
 *
 * Chaque espace occupe une moitié de l'écran (deux sections empilées sur
 * téléphone), avec sa propre composition visuelle provisoire, isolée dans
 * `components/spaces/CompositionsProvisoires.tsx`. Aucun chiffre, aucun
 * résultat promis : seulement ce que l'espace permet de faire, et son entrée.
 *
 * Le composant est aussi le point d'ancrage du message de bienvenue (une fois
 * par session, sans popup) : voir `components/accueil/MessageBienvenue.tsx`.
 */
const espaces = [
  {
    id: 'studio',
    name: 'Studio',
    eyebrow: 'Créer',
    to: '/app/studio',
    icon: Clapperboard,
    phrase: 'Produire une vidéo publicitaire, du modèle choisi au fichier reçu.',
    actions: ['Un seul monteur de création', 'Vos fichiers restent privés', 'Crédits confirmés avant chaque lancement'],
    entree: 'Entrer dans Studio',
    classe: 'border-[#F0389E]/20 hover:border-[#F0389E]/55',
    halo: 'bg-[#0B0410]',
    puce: 'text-[#FFB3D6]',
    bouton: 'bg-gradient-to-r from-[#F0389E] via-[#FB7185] to-[#FF8A3D] text-[#1A0510]',
  },
  {
    id: 'grow',
    name: 'Grow',
    eyebrow: 'Piloter',
    to: '/app/business',
    icon: BarChart3,
    phrase: 'Suivre son activité : prospects, ventes, stocks et trésorerie au même endroit.',
    actions: ['Une lecture claire de l’activité', 'Prospects et relances réunis', 'Données métier isolées de Studio'],
    entree: 'Entrer dans Grow',
    classe: 'border-[#8b2bff]/20 hover:border-[#8b2bff]/55',
    halo: 'bg-[#080611]',
    puce: 'text-[#CDB6FF]',
    bouton: 'border border-[#8b2bff]/45 bg-[#8b2bff]/15 text-white',
  },
] as const;

export default function Home() {
  const { profile } = useAuth();
  const prenom = profile?.display_name?.trim().split(/\s+/)[0];

  return (
    <div data-testid="space-chooser" className="relative isolate min-h-[calc(100dvh-4rem)] overflow-hidden bg-[#050106] text-white">
      <div aria-hidden="true" className="pointer-events-none absolute -left-40 -top-48 -z-10 h-[32rem] w-[32rem] rounded-full bg-[#F0389E]/12 blur-[130px]" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-56 -right-44 -z-10 h-[35rem] w-[35rem] rounded-full bg-[#8b2bff]/12 blur-[140px]" />

      <header className="mx-auto max-w-6xl px-4 pt-8 sm:px-8 sm:pt-10">
        <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-[#FF8A3D]">{prenom ? `Bienvenue, ${prenom}` : 'Bienvenue'}</p>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-[-0.045em] sm:text-4xl">Choisissez votre espace</h1>
        <p className="mt-2 max-w-xl text-[13px] leading-6 text-[#B9AFC7]">
          Deux espaces séparés, un seul accès. Votre choix ouvre directement l’espace correspondant.
        </p>
        <MessageBienvenue espace="hub" className="mt-4 max-w-xl" />
      </header>

      <main className="mt-6 grid lg:min-h-[calc(100dvh-11rem)] lg:grid-cols-2">
        {espaces.map((espace) => {
          const Icon = espace.icon;
          const studio = espace.id === 'studio';
          return (
            <section
              key={espace.id}
              data-testid={`espace-${espace.id}`}
              aria-labelledby={`titre-${espace.id}`}
              className={`relative flex min-h-[26rem] flex-col overflow-hidden border-t px-5 py-9 transition-colors duration-300 sm:px-8 lg:min-h-0 lg:border-t-0 lg:py-12 ${espace.halo} ${espace.classe} ${studio ? 'lg:border-r lg:border-t-0' : ''}`}
            >
              {studio ? <StudioComposition /> : <GrowComposition />}
              <div className="relative flex h-full flex-col">
                <div className="flex items-center gap-2.5">
                  <span className={`grid h-10 w-10 place-items-center rounded-xl border border-white/12 ${espace.puce}`}>
                    <Icon size={18} />
                  </span>
                  <span className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-white/45">{espace.eyebrow}</span>
                </div>

                <h2 id={`titre-${espace.id}`} className="mt-6 font-display text-4xl font-semibold tracking-[-0.045em] sm:text-5xl">{espace.name}</h2>
                <p className="mt-3 max-w-sm text-[13.5px] leading-6 text-[#D9CFE4]">{espace.phrase}</p>

                <ul className="mt-7 space-y-2.5 text-[12px] leading-relaxed text-[#B9AFC7]">
                  {espace.actions.map((action) => (
                    <li key={action} className="flex items-start gap-2">
                      <span aria-hidden="true" className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#FF8A3D]/80" />
                      {action}
                    </li>
                  ))}
                </ul>

                <Link
                  to={espace.to}
                  className={`mt-auto inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A3D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#050106] ${espace.bouton}`}
                >
                  {espace.entree}
                  <ArrowRight size={16} />
                </Link>
              </div>
            </section>
          );
        })}
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-4 gap-y-2 px-4 pb-6 pt-2 text-center text-[11px] text-white/40">
        <span>Crédits Studio séparés</span>
        <span aria-hidden="true">·</span>
        <span>Données métier isolées</span>
        <span aria-hidden="true">·</span>
        <span className="inline-flex items-center gap-1.5"><ShieldCheck size={12} className="text-emerald-400" /> Accès réservé à votre compte</span>
      </footer>
    </div>
  );
}
