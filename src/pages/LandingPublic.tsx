import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Brain, Check, ChevronDown, CircleDollarSign, Clapperboard, FileVideo, Gauge, Mail,
  MessageSquareText, Radar, ShieldCheck, Sparkles, TrendingUp, Wand2,
} from 'lucide-react';
import { BrandLockup } from '../components/Brand';
import { CarteEspace, ESPACES, type EspacePresentation } from '../components/spaces/CartesEspaces';

/**
 * Landing publique SORAHNEX — refonte complète (2026-12-31).
 *
 * Structure commerciale : hero → vrai problème → les deux espaces en détail
 * (aperçus d’interface construits en JSX, aucun chiffre client) →
 * fonctionnalités → comment commencer → démonstration → réassurance → FAQ →
 * contact et support → appel à l’action.
 *
 * Exactitude : aucun retour client inventé, aucune statistique de performance,
 * aucun résultat promis, aucun nom de fournisseur extérieur. Les visuels sont des
 * illustrations générées, annoncées comme telles.
 */
const CTA = 'Créer ma première vidéo';
const CONTACT_EMAIL = 'Sbcaiagency999@gmail.com';

const problems = [
  { icon: Clapperboard, title: 'Produire une publicité prend trop de temps', text: 'Brief, script, génération, montage : chaque vidéo publicitaire devient un projet qui mobilise plusieurs outils et plusieurs journées.' },
  { icon: Radar, title: 'Vos opportunités se dispersent', text: 'Prospects, relances, encaissements et décisions vivent dans des carnets et des fils de messages impossibles à suivre ensemble.' },
  { icon: MessageSquareText, title: 'Vous pilotez à l’aveugle', text: 'Sans vision claire de vos marges, de votre trésorerie et de votre stock, les arbitrages importants se prennent au feeling.' },
];

const studioPoints = [
  'Scripts publicitaires structurés : accroche, scènes, sous-titres et appel à l’action.',
  'Catalogue de modèles vidéo et image, avec paramètres expliqués simplement.',
  'Devis vérifié avant chaque génération : le coût en crédits est connu avant le lancement.',
  'Bibliothèque privée de vos créations, historique complet de vos projets.',
];

const growPoints = [
  'Agent IA qui connaît votre entreprise : offre, clients, objectifs et historique.',
  'Centre de pilotage : briefing du jour, indicateurs et priorités en un coup d’œil.',
  'Fonctions métier du quotidien : ventes, trésorerie, stock, documents et conformité.',
  'Chaque recommandation s’appuie sur vos données réelles, jamais sur des estimations inventées.',
];

const features = [
  { icon: Wand2, space: 'Studio', title: 'Scripts prêts à produire', text: 'L’IA structure votre message en scènes courtes, avec le texte à dire et les sous-titres correspondants.' },
  { icon: CircleDollarSign, space: 'Studio', title: 'Aucun coût surprise', text: 'Le devis est calculé et vérifié côté serveur avant toute génération. Si le coût ne peut pas être vérifié, la génération ne démarre pas.' },
  { icon: FileVideo, space: 'Studio', title: 'Vos fichiers, vos règles', text: 'Image, vidéo ou audio : vous importez depuis votre appareil, vos fichiers restent dans votre espace privé.' },
  { icon: Brain, space: 'Grow', title: 'Un agent qui connaît votre métier', text: 'Il répond à partir du contexte de votre entreprise et prépare des actions que vous confirmez avant exécution.' },
  { icon: Gauge, space: 'Grow', title: 'Le pilotage en un coup d’œil', text: 'Briefing quotidien, alertes de trésorerie, ruptures et échéances réunis au même endroit.' },
  { icon: TrendingUp, space: 'Grow', title: 'Des décisions chiffrées', text: 'Marges produit par produit, encaissements et performances par période, calculés depuis vos propres données.' },
];

const steps = [
  { n: '01', title: 'Créez votre compte', text: 'Une inscription simple, sur un seul écran. Vous choisissez ensuite votre espace de travail.' },
  { n: '02', title: 'Décrivez votre activité', text: 'Vos produits, votre clientèle et vos objectifs donnent à l’IA le contexte dont elle a besoin.' },
  { n: '03', title: 'Créez ou pilotez', text: 'Dans Studio, produisez vos vidéos avec un devis vérifié. Dans Grow, suivez et faites avancer votre activité.' },
  { n: '04', title: 'Suivez vos résultats', text: 'Vos créations restent dans votre bibliothèque, vos indicateurs se mettent à jour avec vos données.' },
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

const FAQ = [
  { q: 'Que puis-je faire dans SORAHNEX Studio ?', a: 'Studio est un espace de création publicitaire : vous y écrivez vos scripts, choisissez un modèle vidéo ou image, importez vos fichiers, vérifiez le devis en crédits, générez vos contenus puis les retrouvez dans votre bibliothèque privée et vos projets.' },
  { q: 'Que puis-je faire dans SORAHNEX Grow ?', a: 'Grow est l’espace de pilotage de votre entreprise : agent IA nourri par le contexte de votre activité, briefing quotidien, indicateurs, et des fonctions métier pour les ventes, la trésorerie, le stock, les documents et les échéances. Vous confirmez chaque action préparée par l’agent.' },
  { q: 'Comment fonctionne le coût d’une génération ?', a: 'Avant chaque génération, le coût est vérifié côté serveur et converti en crédits. Ce montant vous est présenté avant le lancement : vous confirmez en connaissance de cause. Si le coût ne peut pas être vérifié, la génération est bloquée plutôt que facturée à l’aveugle.' },
  { q: 'Mes données sont-elles séparées entre les deux espaces ?', a: 'Oui. Studio et Grow ont chacun leur navigation et leurs données. Vos crédits de création d’un côté, vos données métier de l’autre : rien ne se mélange, et chaque espace reste accessible uniquement depuis votre compte.' },
  { q: 'Puis-je essayer avant de m’engager ?', a: 'L’inscription est possible sans carte bancaire. Vous pouvez découvrir les deux espaces et préparer vos premiers contenus avant tout engagement.' },
  { q: 'Comment contacter le support ?', a: `Écrivez-nous à ${CONTACT_EMAIL}. Nous répondons aux questions sur votre compte, vos espaces de travail et l’état de vos demandes.` },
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
      className="bg-[#070d13]"
      image={espace.id === 'studio'
        ? {
          src: '/landing/visuels/creation-cuisine.webp',
          alt: 'Mains d’une créatrice filmant un flacon de soin ambré sur un plan de travail lumineux, téléphone sur trépied, lumière du matin.',
        }
        : undefined}
    />
  );
}

function PrimaryCta({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      to="/inscription"
      className={`inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-gradient-to-r from-cyan-300 via-cyan-400 to-teal-300 font-semibold text-[#03202b] shadow-[0_18px_60px_rgba(34,211,238,.28)] transition hover:scale-[1.02] focus:outline-none focus:ring-2 focus:ring-cyan-300 focus:ring-offset-2 focus:ring-offset-[#04070b] ${compact ? 'min-h-10 px-4 text-[13px]' : 'min-h-12 px-6 text-sm'}`}
    >
      {CTA}
      <ArrowRight size={compact ? 14 : 16} />
    </Link>
  );
}

/** Aperçu d’interface Studio construit en JSX : aucune donnée client réelle. */
function StudioMockup() {
  return (
    <div className="rounded-2xl border border-cyan-300/15 bg-[#050b11]/90 p-4" aria-hidden="true">
      <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-cyan-200">Studio · Créer une vidéo</p>
        <span className="rounded-full border border-cyan-300/20 bg-cyan-400/10 px-2 py-0.5 text-[9px] font-semibold text-cyan-100">Aperçu</span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {['Image produit', 'Photo aujourd’hui', 'Vidéo courte'].map((label, i) => (
          <div key={label} className={`rounded-lg border p-2 text-center text-[10px] font-medium ${i === 2 ? 'border-cyan-300/40 bg-cyan-400/10 text-cyan-100' : 'border-white/[0.08] text-gris-400'}`}>{label}</div>
        ))}
      </div>
      <div className="mt-3 flex aspect-video items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500/20 via-[#08131c] to-teal-400/10">
        <span className="grid h-11 w-11 place-items-center rounded-full border border-cyan-200/40 text-cyan-100"><Clapperboard size={18} /></span>
      </div>
      <div className="mt-3 space-y-1.5 text-[10px] text-gris-400">
        {['Script structuré en scènes', 'Format vertical pour vos réseaux', 'Devis vérifié avant lancement'].map((ligne) => (
          <p key={ligne} className="flex items-center gap-2"><Check size={11} className="text-cyan-300" /> {ligne}</p>
        ))}
      </div>
    </div>
  );
}

/** Aperçu d’interface Grow construit en JSX : aucune donnée client réelle. */
function GrowMockup() {
  return (
    <div className="rounded-2xl border border-violet-300/15 bg-[#0a0812]/90 p-4" aria-hidden="true">
      <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-violet-200">Grow · Centre de pilotage</p>
        <span className="rounded-full border border-violet-300/20 bg-violet-400/10 px-2 py-0.5 text-[9px] font-semibold text-violet-100">Aperçu</span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        {['Ventes du jour', 'Encaissements', 'Stock à surveiller'].map((label) => (
          <div key={label} className="rounded-lg border border-white/[0.08] p-2">
            <p className="text-[9px] uppercase tracking-wide text-gris-500">{label}</p>
            <p className="mt-1 text-sm font-semibold text-white">—</p>
          </div>
        ))}
      </div>
      <div className="mt-3 flex h-20 items-end gap-1.5 rounded-xl border border-white/[0.06] bg-black/30 p-3">
        {[34, 52, 44, 66, 58, 80, 72, 92].map((h, i) => (
          <div key={i} className="flex-1 rounded-t bg-gradient-to-t from-violet-500/30 to-violet-300/80" style={{ height: `${h}%` }} />
        ))}
      </div>
      <p className="mt-2 text-[9px] text-gris-500">Graphique illustratif : vos indicateurs réels s’affichent dès vos premières données.</p>
    </div>
  );
}


/** Scène du hero immersif : révélée quand elle entre dans le viewport.
 *  Révélation unique (IntersectionObserver), désactivée si l'utilisateur a
 *  demandé une réduction des animations. Aucun blocage du défilement. */
function Scene({ children, className = '', delay = 0, id }: { children: ReactNode; className?: string; delay?: number; id?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver !== 'function') { setVisible(true); return; }
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setVisible(true); return; }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setVisible(true); observer.disconnect(); }
    }, { threshold: 0.15, rootMargin: '0px 0px -6% 0px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} id={id} className={`sx-scene scroll-mt-16 ${visible ? 'is-visible' : ''} ${className}`} style={{ ['--sx-delay' as string]: `${delay}ms` }}>
      {children}
    </div>
  );
}

export default function LandingPublic() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="min-h-screen overflow-hidden bg-[#04070b] text-white">
      <a href="#contenu" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-black">Aller au contenu</a>
      <header className="fixed inset-x-0 top-0 z-50 border-b border-white/[0.08] bg-[#04070b]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
          <Link to="/" aria-label="SORAHNEX, accueil" className="min-w-0 shrink"><BrandLockup /></Link>
          <nav className="ml-6 hidden items-center gap-6 text-[13px] text-white/60 lg:flex" aria-label="Sections de la page">
            <a href="#probleme" className="transition hover:text-white">Le problème</a>
            <a href="#studio" className="transition hover:text-white">Studio</a>
            <a href="#business" className="transition hover:text-white">Grow</a>
            <a href="#fonctionnement" className="transition hover:text-white">Fonctionnement</a>
            <a href="#faq" className="transition hover:text-white">FAQ</a>
            <a href="#contact" className="transition hover:text-white">Contact</a>
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <Link to="/connexion" className="hidden rounded-full px-4 py-2 text-sm text-white/70 transition hover:text-white sm:block">Connexion</Link>
            <div className="hidden sm:block"><PrimaryCta compact /></div>
          </div>
        </div>
      </header>

      <main id="contenu" className="pt-16">
        {/* Hero immersif prototype : succession de scènes au défilement.
            Les visuels actuels sont des emplacements provisoires du prototype,
            à remplacer après validation de la direction artistique. */}
        <section aria-label="Découverte immersive de SORAHNEX" className="relative isolate overflow-hidden">
          <div aria-hidden="true" className="absolute inset-0 -z-20 bg-[radial-gradient(circle_at_18%_8%,rgba(34,211,238,.16),transparent_38%),radial-gradient(circle_at_88%_28%,rgba(167,139,250,.12),transparent_34%),linear-gradient(#04070b,#060b10)]" />

          {/* Scène 0 — la promesse */}
          <Scene className="relative flex min-h-[100svh] items-center lg:min-h-[96svh]">
            <div aria-hidden="true" className="sx-giant-word">SORAHNEX</div>
            <div className="relative mx-auto grid w-full max-w-7xl items-center gap-10 px-4 py-24 sm:px-6 lg:grid-cols-[1.05fr_.95fr] lg:py-16">
              <div className="max-w-3xl">
                <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-cyan-300/25 bg-cyan-400/10 px-3 py-1.5 text-[11px] font-semibold text-cyan-100 sm:mb-5 sm:text-xs"><Sparkles size={13} /> Créer · Développer · Piloter</p>
                <h1 className="font-display text-[2.35rem] font-semibold leading-[1.02] tracking-[-.04em] sm:text-6xl sm:leading-[.98] lg:text-7xl">Vos vidéos publicitaires. <span className="bg-gradient-to-r from-cyan-200 via-cyan-300 to-teal-200 bg-clip-text text-transparent">Votre croissance.</span> Un seul endroit.</h1>
                <p className="mt-5 max-w-2xl text-[15px] leading-7 text-white/70 sm:mt-7 sm:text-lg sm:leading-8">Entrez dans l’univers SORAHNEX : deux espaces spécialisés — la création de vos publicités et le pilotage de votre entreprise — réunis dans une seule plateforme pensée pour les entrepreneurs et les PME.</p>
                <div className="mt-6 flex flex-wrap items-center gap-3 sm:mt-8">
                  <PrimaryCta />
                  <a href="#scene-studio" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-white/15 px-6 text-sm font-semibold text-white/85 transition hover:border-cyan-300/40 hover:text-white">Entrer dans la visite <ChevronDown size={15} className="animate-bounce" aria-hidden="true" /></a>
                </div>
                <p className="mt-4 flex items-center gap-2 text-[13px] text-white/60 sm:mt-5 sm:text-sm"><Check size={15} className="shrink-0 text-cyan-300" /> Devis affiché avant chaque génération, aucun coût surprise</p>
              </div>

              {/* Visuel d’ambiance : emplacement provisoire du prototype (à remplacer après validation). */}
              <figure data-emplacement="hero-scene-0" className="relative mx-auto w-full max-w-xl">
                <div aria-hidden="true" className="absolute -inset-10 rounded-full bg-cyan-400/15 blur-3xl" />
                <div className="relative overflow-hidden rounded-[2rem] border border-white/12 bg-[#071018]">
                  <img
                    src="/landing/visuels/equipe-tournage.webp"
                    alt="Entrepreneure filmant un flacon de soin avec un téléphone sur trépied et une bague lumineuse, studio sombre éclairé en cyan."
                    width={1280}
                    height={720}
                    loading="eager"
                    decoding="async"
                    className="aspect-[4/5] w-full object-cover sm:aspect-[16/11]"
                  />
                  <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-4 pb-3 pt-10 text-[10px] uppercase tracking-[0.16em] text-white/70">Illustration générée · Emplacement du visuel définitif — prototype</figcaption>
                </div>
              </figure>
            </div>
            <div aria-hidden="true" className="absolute bottom-5 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45 sm:flex">
              Défiler pour découvrir
              <ChevronDown size={16} className="animate-bounce text-cyan-300/80" />
            </div>
          </Scene>

          {/* Scène 1 — Studio */}
          <Scene id="scene-studio" className="relative flex min-h-[100svh] items-center lg:min-h-[92svh]">
            <div aria-hidden="true" className="sx-giant-word">Studio</div>
            <div className="relative mx-auto grid w-full max-w-7xl items-center gap-10 px-4 py-24 sm:px-6 lg:grid-cols-2 lg:py-16">
              <div className="max-w-xl">
                <p className="inline-flex items-center gap-2 rounded-full border border-cyan-300/25 bg-cyan-400/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-100"><Clapperboard size={13} /> Première porte · Studio</p>
                <h2 className="mt-5 font-display text-4xl font-semibold leading-[1.05] tracking-[-.03em] sm:text-5xl">Vos idées deviennent des <span className="text-cyan-300">vidéos publicitaires</span>.</h2>
                <p className="mt-5 text-[15px] leading-7 text-white/70 sm:text-base sm:leading-8">Décrivez votre produit. L’IA structure votre script en scènes courtes, vous choisissez le modèle adapté, vous vérifiez le coût en crédits — puis la génération se lance, en toute connaissance de cause.</p>
                <a href="#studio" className="mt-6 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-cyan-200 underline decoration-cyan-300/40 underline-offset-4 transition hover:text-white">Découvrir Studio en détail <ArrowRight size={15} /></a>
              </div>
              <div data-emplacement="hero-scene-studio" className="relative">
                <div aria-hidden="true" className="absolute -inset-8 rounded-full bg-cyan-400/10 blur-3xl" />
                <div className="relative"><StudioMockup /></div>
                <p className="mt-2 text-center text-[10px] uppercase tracking-[0.16em] text-white/35">Emplacement du visuel définitif — prototype</p>
              </div>
            </div>
          </Scene>

          {/* Scène 2 — Grow */}
          <Scene className="relative flex min-h-[100svh] items-center lg:min-h-[92svh]">
            <div aria-hidden="true" className="sx-giant-word">Grow</div>
            <div className="relative mx-auto grid w-full max-w-7xl items-center gap-10 px-4 py-24 sm:px-6 lg:grid-cols-2 lg:py-16">
              <div data-emplacement="hero-scene-grow" className="relative order-2 lg:order-1">
                <div aria-hidden="true" className="absolute -inset-8 rounded-full bg-violet-400/10 blur-3xl" />
                <div className="relative"><GrowMockup /></div>
                <p className="mt-2 text-center text-[10px] uppercase tracking-[0.16em] text-white/35">Emplacement du visuel définitif — prototype</p>
              </div>
              <div className="max-w-xl order-1 lg:order-2">
                <p className="inline-flex items-center gap-2 rounded-full border border-violet-300/25 bg-violet-400/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-violet-100"><Brain size={13} /> Deuxième porte · Grow</p>
                <h2 className="mt-5 font-display text-4xl font-semibold leading-[1.05] tracking-[-.03em] sm:text-5xl">Votre entreprise, <span className="text-violet-300">pilotée au quotidien</span>.</h2>
                <p className="mt-5 text-[15px] leading-7 text-white/70 sm:text-base sm:leading-8">Un agent IA qui connaît votre activité, un briefing clair chaque jour, vos indicateurs essentiels au même endroit. Vous gardez la main : chaque action préparée se confirme avant exécution.</p>
                <a href="#business" className="mt-6 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-violet-200 underline decoration-violet-300/40 underline-offset-4 transition hover:text-white">Découvrir Grow en détail <ArrowRight size={15} /></a>
              </div>
            </div>
          </Scene>

          {/* Scène 3 — convergence et invitation */}
          <Scene className="relative flex min-h-[100svh] items-center lg:min-h-[92svh]">
            <div aria-hidden="true" className="sx-giant-word">Ensemble</div>
            <div className="relative mx-auto w-full max-w-4xl px-4 py-24 text-center sm:px-6 lg:py-16">
              <p className="text-xs font-semibold uppercase tracking-[.22em] text-cyan-300">Une seule plateforme</p>
              <h2 className="mt-4 font-display text-4xl font-semibold leading-[1.05] tracking-[-.03em] sm:text-6xl">Créez vos publicités.<br />Pilotez votre croissance.</h2>
              <p className="mx-auto mt-5 max-w-xl text-[15px] leading-7 text-white/70 sm:text-base">Studio produit vos contenus, Grow fait grandir votre activité. Un seul compte, deux espaces séparés, une seule mémoire de votre entreprise.</p>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                <PrimaryCta />
                <Link to="/connexion" className="inline-flex min-h-12 items-center justify-center rounded-full border border-white/15 px-6 text-sm font-semibold text-white/85 transition hover:border-cyan-300/40 hover:text-white">J’ai déjà un compte</Link>
              </div>
              <p className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[12px] text-white/50">
                <span className="inline-flex items-center gap-1.5"><Check size={13} className="text-cyan-300" /> Devis vérifié avant génération</span>
                <span className="inline-flex items-center gap-1.5"><Check size={13} className="text-cyan-300" /> Données isolées par espace</span>
                <span className="inline-flex items-center gap-1.5"><Check size={13} className="text-cyan-300" /> Aucun engagement pour découvrir</span>
              </p>
            </div>
          </Scene>
        </section>

        {/* Le vrai problème */}
        <section id="probleme" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-16 sm:px-6 sm:py-20">
          <p className="text-xs font-semibold uppercase tracking-[.22em] text-cyan-300">Le vrai problème</p>
          <h2 className="mt-3 max-w-3xl font-display text-3xl font-semibold tracking-tight sm:text-5xl">Votre énergie doit servir votre croissance, pas la coordination d’outils.</h2>
          <p className="mt-4 max-w-2xl text-[15px] leading-7 text-white/60">SORAHNEX est construit pour résoudre ces trois difficultés concrètes — pas pour ajouter une couche de complexité à votre quotidien.</p>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {problems.map(({ icon: Icon, title, text }) => (
              <article key={title} className="rounded-3xl border border-white/[0.09] bg-white/[0.03] p-6 transition hover:border-cyan-300/30">
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-cyan-400/10 text-cyan-200"><Icon size={20} /></span>
                <h3 className="mt-5 text-lg font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-white/60">{text}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Les deux espaces en détail */}
        <section id="espaces" className="scroll-mt-24 border-y border-white/[0.08] bg-[#050a0f]">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20">
            <p className="text-xs font-semibold uppercase tracking-[.22em] text-cyan-300">Deux espaces, deux métiers</p>
            <h2 className="mt-3 max-w-3xl font-display text-3xl font-semibold tracking-tight sm:text-5xl">Chaque espace a sa propre navigation, son propre tableau de bord, sa propre logique.</h2>
            <p className="mt-4 max-w-2xl text-[15px] leading-7 text-white/60">Vous savez toujours où vous êtes et ce que vous pouvez y faire. Et vous passez de l’un à l’autre en un clic, sans mélanger vos données.</p>

            <div className="mt-10 grid gap-5 lg:grid-cols-2">
              <article id="studio" className="scroll-mt-28 rounded-[1.75rem] border border-cyan-300/20 bg-gradient-to-b from-cyan-400/[0.06] to-transparent p-5 sm:p-7">
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 place-items-center rounded-2xl border border-cyan-300/25 bg-cyan-400/10 text-cyan-200"><Clapperboard size={20} /></span>
                  <div>
                    <h3 className="font-display text-2xl font-semibold">SORAHNEX Studio</h3>
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-cyan-200/80">Création publicitaire · Vidéo IA</p>
                  </div>
                </div>
                <p className="mt-4 text-sm leading-6 text-white/65">Studio vous accompagne de l’idée au fichier vidéo : vous décrivez votre produit, l’IA structure votre script, vous choisissez le modèle adapté, vous vérifiez le devis, puis vous lancez la génération en toute connaissance de cause.</p>
                <ul className="mt-4 space-y-2.5">
                  {studioPoints.map((point) => (
                    <li key={point} className="flex items-start gap-2.5 text-sm leading-6 text-white/70"><Check size={15} className="mt-1 shrink-0 text-cyan-300" /> {point}</li>
                  ))}
                </ul>
                <p className="mt-4 rounded-xl border border-white/[0.07] bg-black/25 px-4 py-3 text-[13px] leading-6 text-white/60"><strong className="text-cyan-100">L’intelligence artificielle dans Studio :</strong> elle rédige des scripts structurés et adapte vos contenus aux formats publicitaires, pendant que le coût reste vérifié côté serveur avant chaque lancement.</p>
                <div className="mt-5"><StudioMockup /></div>
              </article>

              <article id="business" className="scroll-mt-28 rounded-[1.75rem] border border-violet-300/20 bg-gradient-to-b from-violet-400/[0.06] to-transparent p-5 sm:p-7">
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 place-items-center rounded-2xl border border-violet-300/25 bg-violet-400/10 text-violet-200"><Brain size={20} /></span>
                  <div>
                    <h3 className="font-display text-2xl font-semibold">SORAHNEX Grow</h3>
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-violet-200/80">Pilotage · Gestion · Développement</p>
                  </div>
                </div>
                <p className="mt-4 text-sm leading-6 text-white/65">Grow est votre centre de pilotage : un agent IA nourri par le contexte réel de votre entreprise, un briefing quotidien, des indicateurs lisibles et des fonctions métier organisées par besoin — vendre, gérer votre trésorerie, suivre votre stock, garder le contrôle.</p>
                <ul className="mt-4 space-y-2.5">
                  {growPoints.map((point) => (
                    <li key={point} className="flex items-start gap-2.5 text-sm leading-6 text-white/70"><Check size={15} className="mt-1 shrink-0 text-violet-300" /> {point}</li>
                  ))}
                </ul>
                <p className="mt-4 rounded-xl border border-white/[0.07] bg-black/25 px-4 py-3 text-[13px] leading-6 text-white/60"><strong className="text-violet-100">L’intelligence artificielle dans Grow :</strong> elle analyse vos données, hiérarchise vos priorités et prépare vos actions. Rien n’est exécuté sans votre confirmation.</p>
                <div className="mt-5"><GrowMockup /></div>
              </article>
            </div>
            <div className="mt-10"><PrimaryCta /></div>
          </div>
        </section>

        {/* Fonctionnalités */}
        <section id="fonctionnement" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-16 sm:px-6 sm:py-20">
          <p className="text-xs font-semibold uppercase tracking-[.22em] text-cyan-300">Fonctionnalités</p>
          <h2 className="mt-3 max-w-3xl font-display text-3xl font-semibold tracking-tight sm:text-5xl">Des outils concrets, rattachés à vos deux espaces.</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map(({ icon: Icon, space, title, text }) => (
              <article key={title} className="rounded-3xl border border-white/[0.09] bg-white/[0.03] p-6 transition hover:border-cyan-300/30">
                <div className="flex items-center justify-between">
                  <span className={`grid h-11 w-11 place-items-center rounded-2xl ${space === 'Studio' ? 'bg-cyan-400/10 text-cyan-200' : 'bg-violet-400/10 text-violet-200'}`}><Icon size={20} /></span>
                  <span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${space === 'Studio' ? 'border-cyan-300/25 text-cyan-200' : 'border-violet-300/25 text-violet-200'}`}>{space}</span>
                </div>
                <h3 className="mt-5 text-lg font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-white/60">{text}</p>
              </article>
            ))}
          </div>

          <h3 className="mt-14 font-display text-2xl font-semibold tracking-tight sm:text-3xl">Comment commencer</h3>
          <ol className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {steps.map((step) => (
              <li key={step.n} className="relative rounded-3xl border border-white/[0.09] bg-white/[0.03] p-6">
                <span className="font-display text-3xl font-semibold text-white/15">{step.n}</span>
                <h4 className="mt-2 text-[15px] font-semibold">{step.title}</h4>
                <p className="mt-2 text-sm leading-6 text-white/60">{step.text}</p>
              </li>
            ))}
          </ol>
          <div className="mt-10"><PrimaryCta /></div>
        </section>

        {/* Démonstration : ce qui se passe, étape par étape, sans promesse de résultat. */}
        <section className="border-y border-white/[0.08] bg-[#050a0f]">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20">
            <p className="text-xs font-semibold uppercase tracking-[.22em] text-cyan-300">Démonstration</p>
            <h2 className="mt-3 max-w-3xl font-display text-3xl font-semibold tracking-tight sm:text-5xl">Comment une vidéo se fabrique ici.</h2>
            <ol className="mt-10 grid gap-4 md:grid-cols-3">
              {demonstration.map(({ icon: Icon, titre, texte }, index) => (
                <li key={titre} className="relative rounded-3xl border border-white/[0.09] bg-white/[0.03] p-6">
                  <span className="absolute right-5 top-5 font-display text-3xl font-semibold text-white/10">{index + 1}</span>
                  <span className="grid h-11 w-11 place-items-center rounded-2xl bg-cyan-400/10 text-cyan-200"><Icon size={20} /></span>
                  <h3 className="mt-5 text-lg font-semibold">{titre}</h3>
                  <p className="mt-2 text-sm leading-6 text-white/60">{texte}</p>
                </li>
              ))}
            </ol>
            <figure className="mx-auto mt-10 max-w-2xl overflow-hidden rounded-3xl border border-white/[0.09] bg-[#071018]">
              <img
                src="/landing/visuels/studio-telephone.webp"
                alt="Téléphone posé sur une surface sombre affichant une publicité vidéo verticale pour un produit de beauté, éclairage cyan premium."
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
        <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6 sm:py-20">
          <p className="text-xs font-semibold uppercase tracking-[.22em] text-cyan-300">Réassurance</p>
          <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight sm:text-4xl">Ce qui est garanti, et ce qui ne l’est pas.</h2>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-white/60">Aucun résultat commercial n’est promis. Ce qui est tenu, en revanche, est vérifiable dès le premier usage.</p>
          <ul className="mt-8 grid gap-3 sm:grid-cols-2">
            {reassurance.map((point) => (
              <li key={point} className="flex items-start gap-2.5 rounded-2xl border border-white/[0.09] bg-white/[0.03] px-4 py-3 text-sm leading-6 text-white/70">
                <Check size={16} className="mt-1 shrink-0 text-cyan-300" />
                {point}
              </li>
            ))}
          </ul>
          <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/60">
            <Link to="/confidentialite" className="underline decoration-cyan-300/40 underline-offset-4 transition hover:text-white">Politique de confidentialité</Link>
            <Link to="/conditions" className="underline decoration-cyan-300/40 underline-offset-4 transition hover:text-white">Conditions d’utilisation</Link>
            <Link to="/connexion" className="underline decoration-cyan-300/40 underline-offset-4 transition hover:text-white">Accéder à la plateforme</Link>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-24 border-t border-white/[0.08] bg-[#050a0f]">
          <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 sm:py-20">
            <p className="text-center text-xs font-semibold uppercase tracking-[.22em] text-cyan-300">Questions fréquentes</p>
            <h2 className="mt-3 text-center font-display text-3xl font-semibold tracking-tight sm:text-4xl">Tout ce qu’il faut savoir avant de commencer</h2>
            <div className="mt-10 space-y-2.5">
              {FAQ.map((item, index) => {
                const open = openFaq === index;
                return (
                  <div key={item.q} className="overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.03]">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(open ? null : index)}
                      aria-expanded={open}
                      className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left text-sm font-semibold text-white"
                    >
                      {item.q}
                      <span className={`text-cyan-300 transition ${open ? 'rotate-45' : ''}`}>+</span>
                    </button>
                    {open && <p className="px-5 pb-5 text-sm leading-relaxed text-white/60">{item.a}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Contact et support */}
        <section id="contact" className="mx-auto max-w-5xl scroll-mt-24 px-4 py-16 sm:px-6 sm:py-20">
          <div className="rounded-[1.75rem] border border-cyan-300/20 bg-gradient-to-br from-cyan-400/[0.07] to-transparent p-6 sm:p-10">
            <div className="flex items-start gap-4">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-cyan-300/25 bg-cyan-400/10 text-cyan-200"><Mail size={20} /></span>
              <div>
                <h2 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">Contact et support</h2>
                <p className="mt-2 max-w-xl text-sm leading-6 text-white/65">Une question sur votre compte, vos espaces de travail ou une création ? Écrivez-nous, nous vous répondons personnellement.</p>
                <a href={`mailto:${CONTACT_EMAIL}`} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full border border-cyan-300/40 bg-cyan-400/10 px-5 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-400/20">
                  <Mail size={15} /> {CONTACT_EMAIL}
                </a>
                <p className="mt-4 text-[13px] leading-6 text-white/50">Pour les demandes relatives à vos données personnelles, la même adresse fait foi : voir aussi notre <Link to="/confidentialite" className="underline decoration-cyan-300/40 underline-offset-4 hover:text-white">politique de confidentialité</Link> et nos <Link to="/conditions" className="underline decoration-cyan-300/40 underline-offset-4 hover:text-white">conditions d’utilisation</Link>.</p>
              </div>
            </div>
          </div>
        </section>

        {/* CTA répété, dernier bloc. */}
        <section className="mx-auto max-w-4xl px-4 pb-24 text-center sm:px-6">
          <h2 className="font-display text-4xl font-semibold sm:text-5xl">Passez de l’idée à l’action.</h2>
          <p className="mx-auto mt-4 max-w-xl text-[15px] leading-7 text-white/60">Créez vos premières vidéos publicitaires dans Studio, pilotez votre activité dans Grow. Un seul compte, deux espaces.</p>
          <div className="mt-8 flex justify-center"><PrimaryCta /></div>
          <p className="mt-4 text-sm text-white/45">Inscription sur un seul écran. Aucune carte bancaire demandée.</p>
        </section>
      </main>

      <footer className="border-t border-white/[0.08] px-4 py-10 text-xs text-white/45">
        <div className="mx-auto flex max-w-7xl flex-col items-center gap-5 text-center">
          <BrandLockup tagline />
          <nav className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2" aria-label="Pied de page">
            <a href="#studio" className="transition hover:text-white">Studio</a>
            <a href="#business" className="transition hover:text-white">Grow</a>
            <a href="#faq" className="transition hover:text-white">FAQ</a>
            <a href="#contact" className="transition hover:text-white">Contact</a>
            <Link to="/confidentialite" className="transition hover:text-white">Confidentialité</Link>
            <Link to="/conditions" className="transition hover:text-white">Conditions d’utilisation</Link>
            <Link to="/connexion" className="transition hover:text-white">Connexion</Link>
          </nav>
          <a href={`mailto:${CONTACT_EMAIL}`} className="inline-flex items-center gap-1.5 transition hover:text-white"><Mail size={12} /> {CONTACT_EMAIL}</a>
          <p>© {new Date().getFullYear()} SORAHNEX · Créer · Développer · Piloter</p>
        </div>
      </footer>
    </div>
  );
}
