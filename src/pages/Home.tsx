import { Link } from 'react-router-dom';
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

      <section aria-labelledby="titre-choix-espace" className="mx-auto max-w-5xl px-4 pb-8 sm:px-8">
        <h2 id="titre-choix-espace" className="font-display text-xl font-semibold tracking-[-0.03em] text-white">Comment choisir votre espace</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/55">
          Les deux espaces partagent votre compte, mais pas vos données : la création publicitaire d’un côté, le pilotage de votre entreprise de l’autre. Vous pouvez passer de l’un à l’autre à tout moment, sans rien mélanger.
        </p>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <article className="rounded-2xl border border-cyan-300/20 bg-cyan-400/[0.04] p-4">
            <h3 className="text-sm font-semibold text-cyan-100">Studio, pour créer</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-white/60">Scripts, modèles vidéo et image, devis vérifié avant chaque génération, puis vos créations dans votre bibliothèque privée et vos projets.</p>
            <Link to="/app/credits" className="mt-3 inline-flex min-h-9 items-center text-[12px] font-semibold text-cyan-200 underline decoration-cyan-300/40 underline-offset-4 hover:text-white">Voir mes crédits de création</Link>
          </article>
          <article className="rounded-2xl border border-violet-300/20 bg-violet-400/[0.04] p-4">
            <h3 className="text-sm font-semibold text-violet-100">Grow, pour piloter</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-white/60">Agent IA, briefing quotidien et fonctions métier pour vendre, suivre votre trésorerie, votre stock et vos documents, dans un seul espace de travail.</p>
            <Link to="/app/business" className="mt-3 inline-flex min-h-9 items-center text-[12px] font-semibold text-violet-200 underline decoration-violet-300/40 underline-offset-4 hover:text-white">Découvrir Grow</Link>
          </article>
          <article className="rounded-2xl border border-white/[0.10] bg-white/[0.03] p-4">
            <h3 className="text-sm font-semibold text-white">Changer d’espace</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-white/60">Chaque espace affiche son nom et sa couleur dans la barre supérieure. Un seul clic vous ramène ici pour choisir l’autre univers.</p>
            <Link to="/app/parametres" className="mt-3 inline-flex min-h-9 items-center text-[12px] font-semibold text-white underline decoration-white/30 underline-offset-4 hover:text-white">Paramètres de mon compte</Link>
          </article>
        </div>
      </section>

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
