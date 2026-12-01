import { ArrowRight, Check, Clapperboard, Clock3, FileVideo, MessageSquareText, Radar, ShieldCheck, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BrandLockup } from '../components/Brand';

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

function PrimaryCta({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      to="/inscription"
      className={`inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#8B2BFF] via-[#E0248F] to-[#FF5FA8] font-semibold text-white shadow-[0_18px_60px_rgba(224,36,143,.28)] transition hover:scale-[1.02] focus:outline-none focus:ring-2 focus:ring-[#FF5FA8] focus:ring-offset-2 focus:ring-offset-[#08030f] ${compact ? 'min-h-10 px-4 text-[13px]' : 'min-h-12 px-6 text-sm'}`}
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
          <Link to="/" aria-label="SORAHNEX, accueil"><BrandLockup /></Link>
          <div className="ml-auto flex items-center gap-2">
            <Link to="/connexion" className="hidden rounded-full px-4 py-2 text-sm text-white/70 transition hover:text-white sm:block">Connexion</Link>
            <PrimaryCta compact />
          </div>
        </div>
      </header>

      <main id="contenu" className="pt-16">
        {/* Hero : titre, promesse honnête, CTA, emplacement visuel provisoire. */}
        <section className="relative isolate">
          <div aria-hidden="true" className="absolute inset-0 -z-20 bg-[radial-gradient(circle_at_20%_10%,rgba(139,43,255,.28),transparent_35%),radial-gradient(circle_at_85%_30%,rgba(224,36,143,.20),transparent_32%),linear-gradient(#08030f,#0d0615)]" />
          <div className="mx-auto grid min-h-[42rem] max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[1.05fr_.95fr] lg:py-24">
            <div className="max-w-3xl">
              <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#FF5FA8]/25 bg-[#FF5FA8]/10 px-3 py-1.5 text-xs font-semibold text-[#ffacd2]"><Sparkles size={13} /> Créer et piloter sans vous disperser</p>
              <h1 className="font-display text-5xl font-semibold leading-[.98] tracking-[-.045em] sm:text-6xl lg:text-7xl">Vos vidéos publicitaires. <span className="bg-gradient-to-r from-[#b879ff] via-[#FF5FA8] to-[#FF8A3D] bg-clip-text text-transparent">Votre croissance.</span> Un seul endroit.</h1>
              <p className="mt-7 max-w-2xl text-base leading-7 text-white/68 sm:text-lg">Produire des vidéos publicitaires coûte cher, prend du temps, et piloter son activité dans plusieurs outils fait perdre des opportunités. SORAHNEX réunit la création et le pilotage dans deux espaces spécialisés.</p>
              <div className="mt-8"><PrimaryCta /></div>
              <p className="mt-5 flex items-center gap-2 text-sm text-white/60"><Check size={15} className="text-[#FF5FA8]" /> Devis affiché avant chaque génération, aucun coût surprise</p>
            </div>

            {/* Visuel d’ambiance : tournage en cours, sans promesse chiffrée. */}
            <figure className="relative mx-auto w-full max-w-xl">
              <div aria-hidden="true" className="absolute -inset-10 rounded-full bg-[#8B2BFF]/20 blur-3xl" />
              <div className="relative overflow-hidden rounded-[2rem] border border-white/12 bg-[#11091b]">
                <img
                  src="/landing/visuels/equipe-tournage.webp"
                  alt="Deux personnes installant un appareil photo sur trépied et une lumière de studio autour d’une table de tournage."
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
                alt="Une main tient un téléphone qui lit une vidéo de produit, dans un intérieur clair et flou."
                width={1280}
                height={720}
                loading="lazy"
                decoding="async"
                className="aspect-[16/9] w-full object-cover"
              />
              <figcaption className="px-4 py-2.5 text-[10px] uppercase tracking-[0.16em] text-white/40">Illustration générée</figcaption>
            </figure>
            <div className="mt-8 grid gap-4 lg:grid-cols-2">
              <article className="relative overflow-hidden rounded-3xl border border-[#E0248F]/25 bg-[radial-gradient(circle_at_80%_0%,rgba(224,36,143,.22),transparent_40%),#120817] p-6">
                <p className="text-xs font-semibold uppercase tracking-[.2em] text-[#FF5FA8]">Studio</p>
                <h3 className="mt-2 text-2xl font-semibold">Un plateau de création, prêt quand vous l’êtes.</h3>
                <p className="mt-3 max-w-lg text-sm leading-7 text-white/60">Choisissez votre modèle, votre format et votre durée. Ajoutez vos fichiers de référence, vérifiez le nombre de crédits, puis laissez la création se faire.</p>
                <figure className="mt-5 overflow-hidden rounded-2xl border border-white/10">
                  <img
                    src="/landing/visuels/creation-cuisine.webp"
                    alt="Une créatrice filme un petit flacon posé sur le plan de travail de sa cuisine, à la lumière du jour."
                    width={1280}
                    height={720}
                    loading="lazy"
                    decoding="async"
                    className="h-40 w-full object-cover"
                  />
                  <figcaption className="bg-black/30 px-3 py-2 text-[10px] uppercase tracking-[0.16em] text-white/40">Illustration générée</figcaption>
                </figure>
              </article>
              <article className="relative overflow-hidden rounded-3xl border border-[#8B2BFF]/25 bg-[radial-gradient(circle_at_20%_0%,rgba(139,43,255,.22),transparent_40%),#0d0715] p-6">
                <p className="text-xs font-semibold uppercase tracking-[.2em] text-[#b879ff]">Grow</p>
                <h3 className="mt-2 text-2xl font-semibold">Une vision calme et nette de votre activité.</h3>
                <p className="mt-3 max-w-lg text-sm leading-7 text-white/60">Prospects, relances, trésorerie et priorités réunis dans un espace conçu pour décider sans bruit et agir au bon moment.</p>
                <figure className="mt-5 overflow-hidden rounded-2xl border border-white/10">
                  <img
                    src="/landing/visuels/grow-commercant.webp"
                    alt="Un commerçant note ses chiffres dans un carnet, derrière le comptoir de sa boutique de quartier."
                    width={1280}
                    height={720}
                    loading="lazy"
                    decoding="async"
                    className="h-40 w-full object-cover"
                  />
                  <figcaption className="bg-black/30 px-3 py-2 text-[10px] uppercase tracking-[0.16em] text-white/40">Illustration générée</figcaption>
                </figure>
              </article>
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
