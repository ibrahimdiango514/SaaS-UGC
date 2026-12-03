import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { MessageBienvenue } from '../components/accueil/MessageBienvenue';
import { CarteEspace, ESPACES } from '../components/spaces/CartesEspaces';

/**
 * Accueil après connexion — deux espaces, deux ambiances, deux entrées.
 *
 * Chaque espace tient en un bloc : un titre, une phrase d'une ligne, un visuel
 * fort, un bouton. Aucune liste de puces, aucun chiffre, aucun résultat promis.
 * Sur téléphone les deux blocs s'empilent, sans chevauchement de titre ni
 * débordement horizontal.
 *
 * Le composant reste le point d'ancrage du message de bienvenue (une fois par
 * session, sans popup) : voir `components/accueil/MessageBienvenue.tsx`.
 *
 * Les deux blocs viennent de `components/spaces/CartesEspaces.tsx`, partagé avec
 * la landing : une seule définition, donc aucun risque de divergence.
 *
 * PROVISOIRE : la mise en page de ces deux blocs attend la référence visuelle du
 * propriétaire ; elle est proposée telle quelle en attendant.
 */
export default function Home() {
  const { profile } = useAuth();
  const prenom = profile?.display_name?.trim().split(/\s+/)[0];

  return (
    <div data-testid="space-chooser" className="relative isolate min-h-[calc(100dvh-4rem)] overflow-hidden bg-[#050106] text-white">
      <div aria-hidden="true" className="pointer-events-none absolute -left-40 -top-48 -z-10 h-[32rem] w-[32rem] rounded-full bg-[#F0389E]/12 blur-[130px]" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-56 -right-44 -z-10 h-[35rem] w-[35rem] rounded-full bg-[#8b2bff]/12 blur-[140px]" />

      <header className="mx-auto max-w-5xl px-4 pt-8 sm:px-8 sm:pt-10">
        <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-[#FF8A3D]">{prenom ? `Bienvenue, ${prenom}` : 'Bienvenue'}</p>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-[-0.045em] sm:text-4xl">Choisissez votre espace</h1>
        <MessageBienvenue espace="hub" className="mt-4 max-w-xl" />
      </header>

      <main className="mx-auto mt-6 grid max-w-5xl gap-4 px-4 pb-10 sm:px-8 lg:grid-cols-2 lg:gap-5">
        {ESPACES.map((espace) => (
          <CarteEspace key={espace.id} espace={espace} />
        ))}
      </main>

      <footer className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-x-4 gap-y-2 px-4 pb-6 text-center text-[11px] text-white/40">
        <span>Crédits Studio séparés</span>
        <span aria-hidden="true">·</span>
        <span>Données métier isolées</span>
        <span aria-hidden="true">·</span>
        <span className="inline-flex items-center gap-1.5"><ShieldCheck size={12} className="text-emerald-400" /> Accès réservé à votre compte</span>
      </footer>
    </div>
  );
}
