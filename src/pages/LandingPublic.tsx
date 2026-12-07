import { ArrowRight, Check, Clapperboard, Clock3, FileVideo, MessageSquareText, Radar, ShieldCheck, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BrandLockup } from '../components/Brand';
import { CarteEspace, ESPACES, type EspacePresentation } from '../components/spaces/CartesEspaces';

/**
 * Landing publique — structure de refonte.
 *
 * Cinq blocs seulement, dans cet ordre : hero avec emplacement visuel,
 * « Le vrai problème », démonstration, réassurance, CTA répété.
 *
 * L'emplacement visuel du hero n'est PAS une illustration : c'est un cadre
 * provisoire explicitement marqué. Il sera remplacé par le visuel validé
 * (`landing-hero-ugc`) fourni par le propriétaire. Aucun texte ne promet de
 * résultat, aucune offre commerciale n'est évoquée, aucun nom de fournisseur
 * n'apparaît, et aucun chiffre client n'est inventé.
 */
const CTA = 'Créer ma première vidéo';

const problems = [
  { icon: Clock3, title: 'La production avance trop lentement', text: 'Le brief, le script, les plans et le montage transforment chaque publicité en projet interminable.' },
  { icon: MessageSquareText, title: 'Les scripts sonnent faux', text: 'Les accroches génériques font perdre l’attention avant même que le produit ait été présenté.' },
  { icon: Radar, title: 'Les opportunités se dispersent', text: 'Prospects, relances et décisions se perdent quand votre activité dépend de trop d’outils.' },
];

const demonstration = [
  { icon: Clapperboard, titre: 'Vous ouvrez le Studio', texte: 'Les catégories s’ouvrent sur place, les modèles apparaissent juste dessous. Aucun écran intermédiaire.' },
  { icon: FileVideo, titre: 'Vous importez vos fichiers', texte: 'Image, vidéo, audio : le fichier vient de votre appareil et reste dans votre espace privé. Aucune URL à coller.' },
  { icon: ShieldCheck, titre: 'Vous vérifiez avant de lancer', texte: 'La durée, les champs obligatoires et le nombre de crédits sont confirmés avant tout lancement.' },
];

const reassurance = [
  'Vos données sont protégées et accessibles uniquement par vous.',
  'Vos fichiers restent dans votre espace privé.',
  'Le nombre de crédits est confirmé avant chaque lancement.',
  'Deux espaces séparés : création d’un côté, activité de l’autre.',
  'Aucun engagement n’est demandé pour essayer la création.',
];

/**
 * Bloc d'espace côté landing : identique à l'accueil après connexion, avec une
 * entrée vers l'inscription (le visiteur n'a pas encore de compte).
 */
function LandingCarteEspace({ espace }: { espace: EspacePresentation }) {
  return (
    <CarteEspace
      espace={{
        ...espace,
        entree: { to: '/inscription', label: espace.id === 'studio' ? 'Créer dans Studio' : 'Ouvrir Grow' },
      }}
      niveau={3}
      className="bg-[#0d0715]"
      image={espace.id === 'studio'
        ? {
          src: '/landing/visuels/creation-cuisine.webp',
          alt: 'Flacon ambré posé sur un plan de travail de cuisine, près d’une bague lumineuse, dans la lumière du matin.',
        }
        : undefined}
    />
  );
}

function PrimaryCta({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      to="/inscription"
      className={`inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-gradient-to-r from-[#8B2BFF] via-[#E0248F] to-[#FF5FA8] font-semibold text-white shadow-[0_18px_60px_rgba(224,36,143,.28)] transition hover:scale-[1.02] focus:outline-none focus:ring-2 focus:ring-[#FF5FA8] focus:ring-offset-2 focus:ring-offset-[#08030f] ${compact ? 'min-h-10 px-4 text-[13px]' : 'min-h-12 px-6 text-sm'}`}
    >
      {CTA}
      <ArrowRight size={compact ? 14 : 16} />
    </Link>
  );
}

export default function LandingPublic() {
  return (
    <div className="min-h-screen overflow-hidden bg-[#08030f] text-white">
      <a href="#contenu" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-black">Aller au contenu</a>
      <header className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-[#08030f]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center px-4 sm:px-6">
          <Link to="/" aria-label="SORAHNEX, accueil" className="min-w-0 shrink"><BrandLockup /></Link>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <Link to="/connexion" className="hidden rounded-full px-4 py-2 text-sm text-white/70 transition hover:text-white sm:block">Connexion</Link>
            {/* Écran étroit : le CTA du hero reste visible sans défiler, la barre
                ne le répète pas pour ne jamais chevaucher le logo. */}
            <div className="hidden sm:block"><PrimaryCta compact /></div>
          </div>
        </div>
      </header>

      <main id="contenu" className="pt-16">
        {/* Hero : titre, promesse honnête, CTA, emplacement visuel provisoire. */}
        <section className="relative isolate">
          <div aria-hidden="true" className="absolute inset-0 -z-20 bg-[radial-gradient(circle_at_20%_10%,rgba(139,43,255,.28),transparent_35%),radial-gradient(circle_at_85%_30%,rgba(224,36,143,.20),transparent_32%),linear-gradient(#08030f,#0d0615)]" />
          <div className="mx-auto grid min-h-[42rem] max-w-7xl items-center gap-10 px-4 py-8 sm:px-6 sm:py-16 lg:grid-cols-[1.05fr_.95fr] lg:py-24">
            <div className="max-w-3xl">
              <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#FF5FA8]/25 bg-[#FF5FA8]/10 px-3 py-1.5 text-[11px] font-semibold text-[#ffacd2] sm:mb-5 sm:text-xs"><Sparkles size={13} /> Créer et piloter sans vous disperser</p>
              <h1 className="font-display text-[2.05rem] font-semibold leading-[1.02] tracking-[-.04em] sm:text-6xl sm:leading-[.98] lg:text-7xl">Vos vidéos publicitaires. <span className="bg-gradient-to-r from-[#b879ff] via-[#FF5FA8] to-[#FF8A3D] bg-clip-text text-transparent">Votre croissance.</span> Un seul endroit.</h1>
              <p className="mt-5 max-w-2xl text-[15px] leading-6 text-white/68 sm:mt-7 sm:text-lg sm:leading-7">Produire des vidéos publicitaires coûte cher, prend du temps, et piloter son activité dans plusieurs outils fait perdre des opportunités. SORAHNEX réunit la création et le pilotage dans deux espaces spécialisés.</p>
              <div className="mt-6 sm:mt-8"><PrimaryCta /></div>
              <p className="mt-4 flex items-center gap-2 text-[13px] text-white/60 sm:mt-5 sm:text-sm"><Check size={15} className="text-[#FF5FA8]" /> Devis affiché avant chaque génération, aucun coût surprise</p>
            </div>

            {/* Visuel d’ambiance : tournage en cours, sans promesse chiffrée. */}
            <figure className="relative mx-auto w-full max-w-xl">
              <div aria-hidden="true" className="absolute -inset-10 rounded-full bg-[#8B2BFF]/20 blur-3xl" />
              <div className="relative overflow-hidden rounded-[2rem] border border-white/12 bg-[#11091b]">
                <img
                  src="/landing/visuels/equipe-tournage.webp"
                  alt="Téléphone sur trépied face à une bague lumineuse et un flacon de soin, éclairés de magenta et d’orange sur fond noir."
                  width={1280}
                  height={720}
                  loading="eager"
                  decoding="async"
                  className="aspect-[4/5] w-full object-cover sm:aspect-[16/11]"
                />
                <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-4 pb-2.5 pt-8 text-[10px] uppercase tracking-[0.16em] text-white/70">Illustration générée</figcaption>
              </div>
            </figure>
          </div>
        </section>

        {/* Le vrai problème */}
        <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <p className="text-xs font-semibold uppercase tracking-[.22em] text-[#FF5FA8]">Le vrai problème</p>
          <h2 className="mt-3 max-w-3xl font-display text-3xl font-semibold tracking-tight sm:text-5xl">Votre énergie doit servir votre croissance, pas la coordination d’outils.</h2>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {problems.map(({ icon: Icon, title, text }) => (
              <article key={title} className="rounded-3xl border border-white/10 bg-white/[.035] p-6">
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[#8B2BFF]/15 text-[#c895ff]"><Icon size={20} /></span>
                <h3 className="mt-5 text-lg font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-white/55">{text}</p>
              </article>
            ))}
          </div>
          <div className="mt-10"><PrimaryCta /></div>
        </section>

        {/* Démonstration : ce qui se passe, étape par étape, sans promesse de résultat. */}
        <section className="border-y border-white/10 bg-[#0d0615]">
          <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
            <p className="text-xs font-semibold uppercase tracking-[.22em] text-[#FF5FA8]">Démonstration</p>
            <h2 className="mt-3 max-w-3xl font-display text-3xl font-semibold tracking-tight sm:text-5xl">Comment une vidéo se fabrique ici.</h2>
            <ol className="mt-10 grid gap-4 md:grid-cols-3">
              {demonstration.map(({ icon: Icon, titre, texte }, index) => (
                <li key={titre} className="relative rounded-3xl border border-white/10 bg-white/[.03] p-6">
                  <span className="absolute right-5 top-5 font-display text-3xl font-semibold text-white/10">{index + 1}</span>
                  <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[#E0248F]/15 text-[#ffacd2]"><Icon size={20} /></span>
                  <h3 className="mt-5 text-lg font-semibold">{titre}</h3>
                  <p className="mt-2 text-sm leading-6 text-white/55">{texte}</p>
                </li>
              ))}
            </ol>
            <figure className="mx-auto mt-10 max-w-2xl overflow-hidden rounded-3xl border border-white/10 bg-[#11091b]">
              <img
                src="/landing/visuels/studio-telephone.webp"
                alt="Téléphone debout sur une surface sombre, écran allumé sur une vidéo produit abstraite, liseré magenta et ambre."
                width={1280}
                height={720}
                loading="lazy"
                decoding="async"
                className="aspect-[16/9] w-full object-cover"
              />
              <figcaption className="px-4 py-2.5 text-[10px] uppercase tracking-[0.16em] text-white/40">Illustration générée</figcaption>
            </figure>
            {/* Deux espaces : un titre, une phrase, un visuel, un bouton. */}
            <div data-testid="landing-espaces" className="mt-10 grid gap-4 lg:grid-cols-2 lg:gap-5">
              {ESPACES.map((espace) => (
                <LandingCarteEspace key={espace.id} espace={espace} />
              ))}
            </div>
            <div className="mt-10"><PrimaryCta /></div>
          </div>
        </section>

        {/* Réassurance */}
        <section className="mx-auto max-w-5xl px-4 py-20 sm:px-6">
          <p className="text-xs font-semibold uppercase tracking-[.22em] text-[#FF5FA8]">Réassurance</p>
          <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight sm:text-4xl">Ce qui est garanti, et ce qui ne l’est pas.</h2>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-white/55">Aucun résultat commercial n’est promis. Ce qui est tenu, en revanche, est vérifiable dès le premier usage.</p>
          <ul className="mt-8 grid gap-3 sm:grid-cols-2">
            {reassurance.map((point) => (
              <li key={point} className="flex items-start gap-2.5 rounded-2xl border border-white/10 bg-white/[.03] px-4 py-3 text-sm leading-6 text-white/70">
                <Check size={16} className="mt-1 shrink-0 text-[#FF5FA8]" />
                {point}
              </li>
            ))}
          </ul>
        </section>

        {/* CTA répété, dernier bloc. */}
        <section className="mx-auto max-w-4xl px-4 pb-24 text-center sm:px-6">
          <h2 className="font-display text-4xl font-semibold sm:text-5xl">Passez de l’idée à l’action.</h2>
          <div className="mt-8 flex justify-center"><PrimaryCta /></div>
          <p className="mt-4 text-sm text-white/45">Inscription sur un seul écran. Aucune carte bancaire demandée.</p>
        </section>
      </main>

      <footer className="border-t border-white/10 px-4 py-8 text-center text-xs text-white/40">
        © SORAHNEX · <Link to="/confidentialite" className="hover:text-white">Confidentialité</Link> · <Link to="/conditions" className="hover:text-white">Conditions</Link>
      </footer>
    </div>
  );
}
