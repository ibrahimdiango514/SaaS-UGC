import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Brain, Check, ChevronDown, CircleDollarSign, Clapperboard, FileVideo, Gauge, Mail,
  Menu, Sparkles, TrendingUp, Wand2, X,
} from 'lucide-react';
import { BrandLockup } from '../components/Brand';
import { visuelParId } from '../lib/landingAssets';

/**
 * Landing publique SORAHNEX — refonte immersive (2026-12-31).
 *
 * Narration en six temps : entrée spectaculaire en plein écran, Studio,
 * Grow, la complémentarité des deux espaces, les bénéfices concrets, puis
 * questions fréquentes et appel à l'action final. Six visuels générés,
 * utilisés avec parcimonie ; le reste est typographie, mouvement et espace.
 *
 * Exactitude : aucun retour client inventé, aucune statistique de
 * performance, aucun résultat promis, aucun nom de fournisseur extérieur.
 * Les visuels sont des illustrations générées, annoncées comme telles.
 * Les animations se révèlent au défilement et respectent
 * prefers-reduced-motion ; la parallaxe reste douce et optionnelle.
 */
const CTA = 'Créer ma première vidéo';
const CONTACT_EMAIL = 'Sbcaiagency999@gmail.com';

const studioPoints = [
  'Scripts publicitaires structurés : accroche, scènes, sous-titres et appel à l’action.',
  'Catalogue de modèles vidéo et image, avec paramètres expliqués simplement.',
  'Devis vérifié avant chaque génération : le coût en crédits est connu avant le lancement.',
  'Bibliothèque privée de vos créations, historique complet de vos projets.',
];

const growPoints = [
  'Agent IA qui connaît votre entreprise : offre, clients, objectifs et historique.',
  'Centre de pilotage : briefing du jour, indicateurs et priorités en un coup d’œil.',
  'Fonctions métier du quotidien : ventes, trésorerie, stock, documents et échéances.',
  'Chaque recommandation s’appuie sur vos données réelles, jamais sur des estimations inventées.',
];

const benefits = [
  { icon: Wand2, space: 'Studio', title: 'Un produit devient une publicité', text: 'Vous partez d’une photo de votre produit : le script se structure en scènes courtes, prêtes à produire.' },
  { icon: CircleDollarSign, space: 'Studio', title: 'Aucun coût surprise', text: 'Le devis est calculé et vérifié côté serveur avant toute génération. Si le coût ne peut pas être vérifié, la génération ne démarre pas.' },
  { icon: FileVideo, space: 'Studio', title: 'Vos fichiers restent privés', text: 'Image, vidéo ou audio : vous importez depuis votre appareil, vos fichiers restent dans votre espace privé.' },
  { icon: Brain, space: 'Grow', title: 'Un agent qui connaît votre métier', text: 'Il répond à partir du contexte de votre entreprise et prépare des actions que vous confirmez avant exécution.' },
  { icon: Gauge, space: 'Grow', title: 'Le pilotage en un coup d’œil', text: 'Briefing quotidien, trésorerie, ruptures et échéances réunis au même endroit, calculés depuis vos données.' },
  { icon: TrendingUp, space: 'Grow', title: 'Des décisions appuyées sur vos chiffres', text: 'Marges, encaissements et performances par période, calculés depuis vos propres enregistrements.' },
];

const reassurance = [
  'Vos données sont protégées et accessibles uniquement par vous.',
  'Vos fichiers restent dans votre espace privé.',
  'Le nombre de crédits est confirmé avant chaque lancement.',
  'Deux espaces séparés : création d’un côté, activité de l’autre.',
  'Aucun engagement n’est demandé pour essayer la création.',
];

const steps = [
  { n: '01', title: 'Créez votre compte', text: 'Une inscription simple, sur un seul écran.' },
  { n: '02', title: 'Décrivez votre activité', text: 'Vos produits et vos objectifs donnent le contexte à l’IA.' },
  { n: '03', title: 'Créez, pilotez, suivez', text: 'Vos vidéos dans Studio, vos indicateurs dans Grow.' },
];

const FAQ = [
  { q: 'Que puis-je faire dans SORAHNEX Studio ?', a: 'Studio est un espace de création publicitaire : vous y écrivez vos scripts, choisissez un modèle vidéo ou image, importez vos fichiers, vérifiez le devis en crédits, générez vos contenus puis les retrouvez dans votre bibliothèque privée et vos projets.' },
  { q: 'Que puis-je faire dans SORAHNEX Grow ?', a: 'Grow est l’espace de pilotage de votre entreprise : agent IA nourri par le contexte de votre activité, briefing quotidien, indicateurs, et des fonctions métier pour les ventes, la trésorerie, le stock, les documents et les échéances. Vous confirmez chaque action préparée par l’agent.' },
  { q: 'Comment fonctionne le coût d’une génération ?', a: 'Avant chaque génération, le coût est vérifié côté serveur et converti en crédits. Ce montant vous est présenté avant le lancement : vous confirmez en connaissance de cause. Si le coût ne peut pas être vérifié, la génération est bloquée plutôt que facturée à l’aveugle.' },
  { q: 'Mes données sont-elles séparées entre les deux espaces ?', a: 'Oui. Studio et Grow ont chacun leur navigation et leurs données. Vos crédits de création d’un côté, vos données métier de l’autre : rien ne se mélange, et chaque espace reste accessible uniquement depuis votre compte.' },
  { q: 'Puis-je essayer avant de m’engager ?', a: 'L’inscription est possible sans carte bancaire. Vous pouvez découvrir les deux espaces et préparer vos premiers contenus avant tout engagement.' },
  { q: 'Comment contacter le support ?', a: `Écrivez-nous à ${CONTACT_EMAIL}. Nous répondons aux questions sur votre compte, vos espaces de travail et l’état de vos demandes.` },
];

const NAV_LINKS = [
  { href: '#studio', label: 'Studio' },
  { href: '#business', label: 'Grow' },
  { href: '#ensemble', label: 'Ensemble' },
  { href: '#benefices', label: 'Bénéfices' },
  { href: '#faq', label: 'FAQ' },
  { href: '#contact', label: 'Contact' },
];

/** Révélation douce quand l'élément entre dans le viewport (une seule fois). */
function useRevele<T extends HTMLElement>(threshold = 0.15) {
  const ref = useRef<T | null>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver !== 'function'
      || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    }, { threshold, rootMargin: '0px 0px -8% 0px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [threshold]);
  return { ref, visible };
}

/** Bloc révélé en fondu montant quand il entre dans le viewport. */
function Reveal({ children, className = '', delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const { ref, visible } = useRevele<HTMLDivElement>(0.12);
  return (
    <div ref={ref} className={`lx-reveal ${visible ? 'is-visible' : ''} ${className}`} style={{ '--lx-delay': `${delay}ms` } as CSSProperties}>
      {children}
    </div>
  );
}

type Segment = { text: string; grad?: 'cyan' | 'violet' };

/** Titre dont les mots apparaissent un à un, en cascade douce. */
function Words({ segments, className = '' }: { segments: Segment[]; className?: string }) {
  const { ref, visible } = useRevele<HTMLSpanElement>(0.2);
  let index = 0;
  return (
    <span ref={ref} className={`${visible ? 'is-visible' : ''} ${className}`}>
      {segments.map((segment, si) => (
        <Fragment key={si}>
          {si > 0 ? ' ' : null}
          {segment.text.split(' ').map((mot, mi) => {
            const i = index++;
            return (
              <Fragment key={mi}>
                {mi > 0 ? ' ' : null}
                <span
                  className={`lx-word ${segment.grad === 'cyan' ? 'lx-grad bg-gradient-to-r from-cyan-100 via-cyan-300 to-teal-200 bg-clip-text text-transparent' : ''} ${segment.grad === 'violet' ? 'lx-grad bg-gradient-to-r from-violet-200 via-violet-300 to-fuchsia-200 bg-clip-text text-transparent' : ''}`}
                  style={{ '--lx-i': i } as CSSProperties}
                >
                  {mot}
                </span>
              </Fragment>
            );
          })}
        </Fragment>
      ))}
    </span>
  );
}

/** Image de fond avec parallaxe douce au scroll (désactivée si reduced-motion). */
function ParallaxImg({ src, alt, className = '', imgClassName = '', intensity = 36, eager = false, width, height }: {
  src: string; alt: string; className?: string; imgClassName?: string; intensity?: number; eager?: boolean; width: number; height: number;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const maj = () => {
      raf = 0;
      const el = wrapRef.current; const img = imgRef.current;
      if (!el || !img) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight;
      if (rect.bottom < -100 || rect.top > vh + 100) return;
      const progress = (vh - rect.top) / (vh + rect.height);
      const y = (progress - 0.5) * intensity * 2;
      img.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0) scale(1.18)`;
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(maj); };
    maj();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [intensity]);
  return (
    <div ref={wrapRef} className={`relative overflow-hidden ${className}`} aria-hidden={alt === '' ? true : undefined}>
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        width={width}
        height={height}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        className={`absolute inset-0 h-full w-full object-cover will-change-transform ${imgClassName}`}
      />
    </div>
  );
}

function PrimaryCta({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      to="/inscription"
      className={`inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-gradient-to-r from-cyan-300 via-cyan-400 to-teal-300 font-semibold text-[#03202b] shadow-[0_18px_60px_rgba(34,211,238,.28)] transition duration-200 hover:scale-[1.03] hover:shadow-[0_22px_70px_rgba(34,211,238,.4)] active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200 focus-visible:ring-offset-2 focus-visible:ring-offset-[#04070b] ${compact ? 'min-h-10 px-4 text-[13px]' : 'min-h-12 px-6 text-sm'}`}
    >
      {CTA}
      <ArrowRight size={compact ? 14 : 16} />
    </Link>
  );
}

function GhostCta({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-white/20 bg-white/[0.04] px-6 text-sm font-semibold text-white/90 backdrop-blur transition duration-200 hover:border-white/45 hover:bg-white/[0.08] hover:text-white active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#04070b]"
    >
      {children}
    </a>
  );
}

function Mention({ children }: { children: ReactNode }) {
  return <p className="mt-2 text-right text-[10px] uppercase tracking-[0.16em] text-white/35">{children}</p>;
}

export default function LandingPublic() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 32);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenuOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const heroVisuel = visuelParId('hero-immersif');
  const tournageVisuel = visuelParId('studio-tournage');
  const produitVisuel = visuelParId('produit-publicite');
  const pilotageVisuel = visuelParId('grow-pilotage');
  const agentVisuel = visuelParId('grow-agent');
  const visionVisuel = visuelParId('vision-afrique');

  return (
    <div className="min-h-screen overflow-hidden bg-[#04070b] text-white">
      <a href="#contenu" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-black">Aller au contenu</a>

      <header className={`fixed inset-x-0 top-0 z-50 transition-colors duration-300 ${scrolled || menuOpen ? 'border-b border-white/[0.08] bg-[#04070b]/88 backdrop-blur-xl' : 'border-b border-transparent bg-transparent'}`}>
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
          <Link to="/" aria-label="SORAHNEX, accueil" className="min-w-0 shrink rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"><BrandLockup /></Link>
          <nav className="ml-6 hidden items-center gap-6 text-[13px] text-white/65 lg:flex" aria-label="Sections de la page">
            {NAV_LINKS.map((lien) => (
              <a key={lien.href} href={lien.href} className="rounded transition hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300">{lien.label}</a>
            ))}
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <Link to="/connexion" className="hidden rounded-full px-4 py-2 text-sm text-white/75 transition hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 sm:block">Connexion</Link>
            <div className="hidden sm:block"><PrimaryCta compact /></div>
            <button
              type="button"
              onClick={() => setMenuOpen((value) => !value)}
              aria-expanded={menuOpen}
              aria-controls="menu-mobile"
              aria-label={menuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
              className="grid h-10 w-10 place-items-center rounded-full border border-white/15 text-white transition hover:border-white/40 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 lg:hidden"
            >
              {menuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <nav id="menu-mobile" aria-label="Menu de navigation" className="border-t border-white/[0.08] px-4 pb-5 pt-3 lg:hidden">
            <ul className="space-y-1">
              {NAV_LINKS.map((lien) => (
                <li key={lien.href}>
                  <a href={lien.href} onClick={() => setMenuOpen(false)} className="block rounded-xl px-3 py-2.5 text-[15px] font-medium text-white/85 transition hover:bg-white/[0.06] hover:text-white">{lien.label}</a>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-col gap-2.5">
              <Link to="/connexion" onClick={() => setMenuOpen(false)} className="inline-flex min-h-11 items-center justify-center rounded-full border border-white/20 px-5 text-sm font-semibold text-white/90 transition hover:border-white/45">Connexion</Link>
              <div onClick={() => setMenuOpen(false)}><PrimaryCta compact /></div>
            </div>
          </nav>
        )}
      </header>

      <main id="contenu">
        {/* 1 — Entrée immersive : le hero occupe toute la première vue. */}
        <section aria-label="SORAHNEX, créer, développer, piloter" className="relative isolate overflow-hidden">
          {heroVisuel && (
            <ParallaxImg
              src={heroVisuel.src}
              alt={heroVisuel.alt}
              width={1280}
              height={720}
              eager
              intensity={30}
              className="lx-kenburns absolute inset-0 -z-10 h-full w-full"
              imgClassName="object-[center_30%]"
            />
          )}
          <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-[#04070b] via-[#04070b]/38 to-[#04070b]/30" />
          <div aria-hidden="true" className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t from-[#04070b] to-transparent" />

          <div className="relative flex min-h-[100svh] flex-col justify-end px-4 pb-24 pt-32 sm:px-6 sm:pb-28">
            <div className="mx-auto w-full max-w-7xl">
              <Reveal>
                <p className="inline-flex items-center gap-2 rounded-full border border-cyan-300/30 bg-black/35 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-100 backdrop-blur sm:text-xs">
                  <Sparkles size={13} /> Créer · Développer · Piloter
                </p>
              </Reveal>
              <h1 className="mt-5 max-w-4xl font-display text-[2.6rem] font-semibold leading-[1.02] tracking-[-.03em] sm:text-6xl sm:leading-[.98] lg:text-[5.2rem]">
                <Words segments={[
                  { text: 'Vos vidéos publicitaires.' },
                  { text: 'Votre croissance.', grad: 'cyan' },
                  { text: 'Un seul endroit.' },
                ]} />
              </h1>
              <Reveal delay={350}>
                <p className="mt-5 max-w-2xl text-base leading-7 text-white/78 [text-shadow:0_1px_12px_rgba(0,0,0,.55)] sm:mt-6 sm:text-lg sm:leading-8">
                  Entrez dans l’univers SORAHNEX : créez des publicités vidéo qui racontent vos produits, puis pilotez votre entreprise avec un agent qui connaît votre activité.
                </p>
              </Reveal>
              <Reveal delay={500}>
                <div className="mt-7 flex flex-wrap items-center gap-3 sm:mt-8">
                  <PrimaryCta />
                  <GhostCta href="#studio">Découvrir Studio <ChevronDown size={15} className="lx-hint" /></GhostCta>
                </div>
                <p className="mt-4 flex items-center gap-2 text-[13px] text-white/70 sm:text-sm">
                  <Check size={15} className="shrink-0 text-cyan-300" /> Devis affiché avant chaque génération, aucun coût surprise
                </p>
              </Reveal>
            </div>
          </div>
          <p aria-hidden="true" className="absolute bottom-5 left-5 hidden text-[10px] uppercase tracking-[0.18em] text-white/40 sm:block">{heroVisuel?.mention}</p>
          <div aria-hidden="true" className="absolute bottom-5 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/50 md:flex">
            Défiler
            <ChevronDown size={16} className="lx-hint text-cyan-300/90" />
          </div>
        </section>

        {/* 2 — Studio : de la photo du produit à sa publicité. */}
        <section id="studio" className="relative scroll-mt-20 overflow-hidden py-24 sm:py-32">
          <div aria-hidden="true" className="absolute -left-40 top-1/3 h-[480px] w-[480px] rounded-full bg-cyan-400/[0.07] blur-3xl" />
          <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-4 sm:px-6 lg:grid-cols-2">
            <div className="max-w-xl">
              <Reveal>
                <p className="inline-flex items-center gap-2 rounded-full border border-cyan-300/25 bg-cyan-400/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-100">
                  <Clapperboard size={13} /> SORAHNEX Studio · Création publicitaire
                </p>
              </Reveal>
              <h2 className="mt-5 font-display text-4xl font-semibold leading-[1.05] tracking-[-.03em] sm:text-5xl">
                <Words segments={[{ text: 'De votre produit' }, { text: 'à sa publicité.', grad: 'cyan' }]} />
              </h2>
              <Reveal delay={200}>
                <p className="mt-5 text-[15px] leading-7 text-white/70 sm:text-base sm:leading-8">
                  Vous partez d’une simple photo de votre produit. Studio structure votre message en scènes courtes — accroche, plans, sous-titres — puis vous vérifiez le devis avant de lancer la génération.
                </p>
              </Reveal>
              <Reveal delay={320}>
                <ul className="mt-6 space-y-3">
                  {studioPoints.map((point) => (
                    <li key={point} className="flex items-start gap-2.5 text-sm leading-6 text-white/75">
                      <Check size={16} className="mt-1 shrink-0 text-cyan-300" /> {point}
                    </li>
                  ))}
                </ul>
                <div className="mt-8"><PrimaryCta /></div>
              </Reveal>
            </div>
            <div className="relative mx-auto w-full max-w-md lg:max-w-none">
              <Reveal>
                <figure className="relative overflow-hidden rounded-[2rem] border border-white/12 bg-[#071018] shadow-[0_40px_120px_rgba(0,0,0,.55)]">
                  {tournageVisuel && (
                    <img src={tournageVisuel.src} alt={tournageVisuel.alt} width={720} height={1280} loading="lazy" decoding="async" className="aspect-[4/5] w-full object-cover" />
                  )}
                </figure>
                <Mention>{tournageVisuel?.mention}</Mention>
              </Reveal>
              <Reveal delay={250} className="absolute -bottom-8 -left-3 w-[46%] sm:-left-8">
                <figure className="overflow-hidden rounded-2xl border border-cyan-200/25 bg-[#071018] shadow-[0_30px_80px_rgba(0,0,0,.6)]">
                  {produitVisuel && (
                    <img src={produitVisuel.src} alt={produitVisuel.alt} width={720} height={1280} loading="lazy" decoding="async" className="aspect-[4/5] w-full object-cover" />
                  )}
                </figure>
                <Mention>{produitVisuel?.mention}</Mention>
              </Reveal>
            </div>
          </div>
        </section>

        {/* 3 — Grow : le pilotage quotidien de l’entreprise. */}
        <section id="business" className="relative scroll-mt-20 overflow-hidden border-t border-white/[0.06] bg-[#07060d] py-24 sm:py-32">
          <div aria-hidden="true" className="absolute -right-40 top-1/4 h-[480px] w-[480px] rounded-full bg-violet-500/[0.08] blur-3xl" />
          <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-4 sm:px-6 lg:grid-cols-2">
            <div className="relative order-2 lg:order-1">
              <Reveal>
                <figure className="overflow-hidden rounded-[2rem] border border-white/12 bg-[#0a0812] shadow-[0_40px_120px_rgba(0,0,0,.55)]">
                  {pilotageVisuel && (
                    <img src={pilotageVisuel.src} alt={pilotageVisuel.alt} width={1280} height={720} loading="lazy" decoding="async" className="aspect-[16/10] w-full object-cover" />
                  )}
                </figure>
                <Mention>{pilotageVisuel?.mention}</Mention>
              </Reveal>
            </div>
            <div className="order-1 max-w-xl lg:order-2">
              <Reveal>
                <p className="inline-flex items-center gap-2 rounded-full border border-violet-300/25 bg-violet-400/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-violet-100">
                  <Brain size={13} /> SORAHNEX Grow · Pilotage d’entreprise
                </p>
              </Reveal>
              <h2 className="mt-5 font-display text-4xl font-semibold leading-[1.05] tracking-[-.03em] sm:text-5xl">
                <Words segments={[{ text: 'Votre entreprise,' }, { text: 'pilotée chaque jour.', grad: 'violet' }]} />
              </h2>
              <Reveal delay={200}>
                <p className="mt-5 text-[15px] leading-7 text-white/70 sm:text-base sm:leading-8">
                  Grow réunit ce qui compte pour décider : un briefing clair chaque matin, vos indicateurs essentiels, et un agent IA qui prépare vos actions. Vous confirmez avant exécution — toujours.
                </p>
              </Reveal>
              <Reveal delay={320}>
                <ul className="mt-6 space-y-3">
                  {growPoints.map((point) => (
                    <li key={point} className="flex items-start gap-2.5 text-sm leading-6 text-white/75">
                      <Check size={16} className="mt-1 shrink-0 text-violet-300" /> {point}
                    </li>
                  ))}
                </ul>
                <div className="mt-8"><PrimaryCta /></div>
              </Reveal>
            </div>
          </div>
        </section>

        {/* 4 — Ensemble : la complémentarité des deux espaces, l’IA en relais. */}
        <section id="ensemble" className="relative scroll-mt-20 overflow-hidden py-24 sm:py-32">
          <div aria-hidden="true" className="absolute left-1/2 top-0 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-violet-500/[0.06] blur-3xl" />
          <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-4 sm:px-6 lg:grid-cols-[1fr_420px]">
            <div className="max-w-2xl">
              <Reveal>
                <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/80">
                  <Sparkles size={13} className="text-violet-300" /> L’union des deux espaces
                </p>
              </Reveal>
              <h2 className="mt-5 font-display text-4xl font-semibold leading-[1.05] tracking-[-.03em] sm:text-5xl">
                <Words segments={[{ text: 'Studio crée. Grow pilote.' }, { text: 'L’IA relie les deux.', grad: 'violet' }]} />
              </h2>
              <Reveal delay={200}>
                <p className="mt-5 text-[15px] leading-7 text-white/70 sm:text-base sm:leading-8">
                  D’un côté, des publicités vidéo produites pas à pas, avec un devis vérifié avant chaque lancement. De l’autre, un pilotage nourri de vos données réelles, où l’agent prépare et vous décidez. Vos espaces restent séparés ; votre vision devient globale.
                </p>
              </Reveal>
              <Reveal delay={320}>
                <div className="mt-8 flex flex-wrap gap-3">
                  <PrimaryCta />
                  <GhostCta href="#benefices">Voir les bénéfices concrets</GhostCta>
                </div>
              </Reveal>
            </div>
            <Reveal delay={180} className="mx-auto w-full max-w-sm lg:max-w-none">
              <figure className="overflow-hidden rounded-[2rem] border border-violet-300/20 bg-[#0a0812] shadow-[0_40px_120px_rgba(0,0,0,.55)]">
                {agentVisuel && (
                  <img src={agentVisuel.src} alt={agentVisuel.alt} width={720} height={1280} loading="lazy" decoding="async" className="aspect-[4/5] w-full object-cover object-[center_20%]" />
                )}
              </figure>
              <Mention>{agentVisuel?.mention}</Mention>
            </Reveal>
          </div>
        </section>

        {/* 5 — Bénéfices concrets et réassurance vérifiable. */}
        <section id="benefices" className="scroll-mt-20 border-t border-white/[0.06] bg-[#050a0f] py-24 sm:py-32">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <Reveal>
              <p className="text-xs font-semibold uppercase tracking-[.22em] text-cyan-300">Bénéfices concrets</p>
              <h2 className="mt-3 max-w-3xl font-display text-3xl font-semibold tracking-tight sm:text-5xl">
                <Words segments={[{ text: 'Vérifiable dès le premier usage.' }]} />
              </h2>
              <p className="mt-4 max-w-2xl text-[15px] leading-7 text-white/60">Pas de promesses en l’air : ce qui suit décrit ce que la plateforme fait réellement, chaque jour, avec vos propres données.</p>
            </Reveal>
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {benefits.map(({ icon: Icon, space, title, text }, index) => (
                <Reveal key={title} delay={(index % 3) * 120} className="h-full">
                  <article className="h-full rounded-3xl border border-white/[0.09] bg-white/[0.03] p-6 transition duration-300 hover:-translate-y-1 hover:border-cyan-300/30">
                    <div className="flex items-center justify-between">
                      <span className={`grid h-11 w-11 place-items-center rounded-2xl ${space === 'Studio' ? 'bg-cyan-400/10 text-cyan-200' : 'bg-violet-400/10 text-violet-200'}`}><Icon size={20} /></span>
                      <span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${space === 'Studio' ? 'border-cyan-300/25 text-cyan-200' : 'border-violet-300/25 text-violet-200'}`}>{space}</span>
                    </div>
                    <h3 className="mt-5 text-lg font-semibold">{title}</h3>
                    <p className="mt-2 text-sm leading-6 text-white/60">{text}</p>
                  </article>
                </Reveal>
              ))}
            </div>

            <Reveal delay={150}>
              <ul className="mt-10 flex flex-wrap gap-2.5">
                {reassurance.map((point) => (
                  <li key={point} className="inline-flex items-center gap-2 rounded-full border border-white/[0.09] bg-white/[0.03] px-4 py-2 text-[13px] text-white/70">
                    <Check size={14} className="shrink-0 text-cyan-300" /> {point}
                  </li>
                ))}
              </ul>
            </Reveal>

            <Reveal delay={200}>
              <ol className="mt-14 grid gap-4 md:grid-cols-3">
                {steps.map((step) => (
                  <li key={step.n} className="rounded-3xl border border-white/[0.09] bg-white/[0.02] p-6">
                    <span className="font-display text-3xl font-semibold text-white/15">{step.n}</span>
                    <h3 className="mt-2 text-[15px] font-semibold">{step.title}</h3>
                    <p className="mt-2 text-sm leading-6 text-white/60">{step.text}</p>
                  </li>
                ))}
              </ol>
            </Reveal>
          </div>
        </section>

        {/* 6a — Questions fréquentes. */}
        <section id="faq" className="scroll-mt-20 py-24 sm:py-32">
          <div className="mx-auto max-w-3xl px-4 sm:px-6">
            <Reveal>
              <p className="text-center text-xs font-semibold uppercase tracking-[.22em] text-cyan-300">Questions fréquentes</p>
              <h2 className="mt-3 text-center font-display text-3xl font-semibold tracking-tight sm:text-4xl">Tout ce qu’il faut savoir avant de commencer</h2>
            </Reveal>
            <Reveal delay={150}>
              <div className="mt-10 space-y-2.5">
                {FAQ.map((item, index) => {
                  const open = openFaq === index;
                  return (
                    <div key={item.q} className="overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.03]">
                      <button
                        type="button"
                        onClick={() => setOpenFaq(open ? null : index)}
                        aria-expanded={open}
                        className="flex w-full items-center justify-between gap-3 rounded-xl px-5 py-4 text-left text-sm font-semibold text-white transition hover:bg-white/[0.04] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-300"
                      >
                        {item.q}
                        <span aria-hidden="true" className={`shrink-0 text-cyan-300 transition-transform duration-300 ${open ? 'rotate-45' : ''}`}>+</span>
                      </button>
                      {open && <p className="px-5 pb-5 text-sm leading-relaxed text-white/60">{item.a}</p>}
                    </div>
                  );
                })}
              </div>
            </Reveal>
          </div>
        </section>

        {/* 6b — Appel à l’action final, sur le visuel de la vision collective. */}
        <section aria-label="Commencer avec SORAHNEX" className="relative isolate overflow-hidden">
          {visionVisuel && (
            <ParallaxImg src={visionVisuel.src} alt={visionVisuel.alt} width={1280} height={720} intensity={26} className="absolute inset-0 -z-10 h-full w-full" />
          )}
          <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-[#04070b] via-[#04070b]/55 to-[#04070b]/35" />
          <div className="relative mx-auto max-w-4xl px-4 py-28 text-center sm:px-6 sm:py-36">
            <Reveal>
              <h2 className="font-display text-4xl font-semibold leading-[1.05] tracking-[-.03em] sm:text-6xl">
                <Words segments={[{ text: 'Passez de l’idée' }, { text: 'à l’action.', grad: 'cyan' }]} />
              </h2>
            </Reveal>
            <Reveal delay={220}>
              <p className="mx-auto mt-5 max-w-xl text-[15px] leading-7 text-white/75 sm:text-base">
                Créez vos premières vidéos publicitaires dans Studio, pilotez votre activité dans Grow. Un seul compte, deux espaces — pensés pour les entrepreneurs qui veulent avancer.
              </p>
            </Reveal>
            <Reveal delay={360}>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                <PrimaryCta />
                <Link to="/connexion" className="inline-flex min-h-12 items-center justify-center rounded-full border border-white/25 bg-black/30 px-6 text-sm font-semibold text-white/90 backdrop-blur transition duration-200 hover:border-white/50 hover:text-white active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70">J’ai déjà un compte</Link>
              </div>
              <p className="mt-4 text-sm text-white/55">Inscription sur un seul écran. Aucune carte bancaire demandée.</p>
              <p className="mt-6 text-[10px] uppercase tracking-[0.16em] text-white/35">{visionVisuel?.mention}</p>
            </Reveal>
          </div>
        </section>

        {/* Contact et support. */}
        <section id="contact" className="mx-auto max-w-5xl scroll-mt-20 px-4 py-24 sm:px-6 sm:py-28">
          <Reveal>
            <div className="rounded-[1.75rem] border border-cyan-300/20 bg-gradient-to-br from-cyan-400/[0.07] to-transparent p-6 sm:p-10">
              <div className="flex items-start gap-4">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-cyan-300/25 bg-cyan-400/10 text-cyan-200"><Mail size={20} /></span>
                <div>
                  <h2 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">Contact et support</h2>
                  <p className="mt-2 max-w-xl text-sm leading-6 text-white/65">Une question sur votre compte, vos espaces de travail ou une création ? Écrivez-nous, nous vous répondons personnellement.</p>
                  <a href={`mailto:${CONTACT_EMAIL}`} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full border border-cyan-300/40 bg-cyan-400/10 px-5 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-400/20 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200">{CONTACT_EMAIL}</a>
                  <p className="mt-4 text-[13px] leading-6 text-white/50">Pour les demandes relatives à vos données personnelles, la même adresse fait foi : voir aussi notre <Link to="/confidentialite" className="underline decoration-cyan-300/40 underline-offset-4 hover:text-white">politique de confidentialité</Link> et nos <Link to="/conditions" className="underline decoration-cyan-300/40 underline-offset-4 hover:text-white">conditions d’utilisation</Link>.</p>
                </div>
              </div>
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="border-t border-white/[0.08] px-4 py-10 text-xs text-white/45">
        <div className="mx-auto flex max-w-7xl flex-col items-center gap-5 text-center">
          <BrandLockup tagline />
          <nav className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2" aria-label="Pied de page">
            <a href="#studio" className="transition hover:text-white">Studio</a>
            <a href="#business" className="transition hover:text-white">Grow</a>
            <a href="#ensemble" className="transition hover:text-white">Ensemble</a>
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
