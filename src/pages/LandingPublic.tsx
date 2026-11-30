import { ArrowRight, Check, Clapperboard, Clock3, MessageSquareText, Radar, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BrandLockup } from '../components/Brand';

const CTA = 'Créer ma première vidéo';
const problems = [
  { icon: Clock3, title: 'La production avance trop lentement', text: 'Le brief, le script, les plans et le montage transforment chaque publicité en projet interminable.' },
  { icon: MessageSquareText, title: 'Les scripts sonnent faux', text: 'Les accroches génériques font perdre l’attention avant même que le produit ait été présenté.' },
  { icon: Radar, title: 'Les opportunités se dispersent', text: 'Prospects, relances et décisions se perdent quand votre activité dépend de trop d’outils.' },
];

function PrimaryCta() {
  return <Link to="/inscription" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#8B2BFF] via-[#E0248F] to-[#FF5FA8] px-6 text-sm font-semibold text-white shadow-[0_18px_60px_rgba(224,36,143,.28)] transition hover:scale-[1.02] focus:outline-none focus:ring-2 focus:ring-[#FF5FA8] focus:ring-offset-2 focus:ring-offset-[#08030f]">{CTA}<ArrowRight size={16} /></Link>;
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
            <PrimaryCta />
          </div>
        </div>
      </header>

      <main id="contenu" className="pt-16">
        <section className="relative isolate">
          <div aria-hidden="true" className="absolute inset-0 -z-20 bg-[radial-gradient(circle_at_20%_10%,rgba(139,43,255,.28),transparent_35%),radial-gradient(circle_at_85%_30%,rgba(224,36,143,.20),transparent_32%),linear-gradient(#08030f,#0d0615)]" />
          <div className="mx-auto grid min-h-[760px] max-w-7xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[1.05fr_.95fr]">
            <div className="max-w-3xl">
              <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#FF5FA8]/25 bg-[#FF5FA8]/10 px-3 py-1.5 text-xs font-semibold text-[#ffacd2]"><Sparkles size={13} /> Créer et piloter sans vous disperser</p>
              <h1 className="font-display text-5xl font-semibold leading-[.98] tracking-[-.045em] sm:text-6xl lg:text-7xl">Vos vidéos publicitaires. <span className="bg-gradient-to-r from-[#b879ff] via-[#FF5FA8] to-[#FF8A3D] bg-clip-text text-transparent">Votre croissance.</span> Un seul endroit.</h1>
              <p className="mt-7 max-w-2xl text-base leading-7 text-white/68 sm:text-lg">Produire des vidéos publicitaires coûte cher, prend du temps, et piloter son activité dans plusieurs outils fait perdre des opportunités. SORAHNEX réunit la création et le pilotage dans deux espaces spécialisés.</p>
              <div className="mt-8"><PrimaryCta /></div>
              <p className="mt-5 flex items-center gap-2 text-sm text-white/60"><Check size={15} className="text-[#FF5FA8]" /> Devis affiché avant chaque génération, aucun coût surprise</p>
            </div>

            <div className="relative mx-auto w-full max-w-xl" aria-label="Illustration du Studio SORAHNEX">
              <div aria-hidden="true" className="absolute -inset-10 rounded-full bg-[#8B2BFF]/20 blur-3xl" />
              <div className="relative overflow-hidden rounded-[2rem] border border-white/15 bg-[#11091b] p-4 shadow-2xl">
                <div className="grid grid-cols-[.72fr_1.28fr] gap-3">
                  <div className="space-y-3 pt-10">
                    <div className="h-52 -rotate-3 rounded-2xl bg-[linear-gradient(145deg,#E0248F,#3a1255_55%,#0c0712)] p-3"><div className="mt-24 rounded-xl border border-white/15 bg-black/30 p-3 text-xs text-white/80">Votre produit devient une histoire qui retient l’attention.</div></div>
                    <div className="h-24 rotate-2 rounded-2xl bg-[linear-gradient(135deg,#FF8A3D,#8B2BFF)] opacity-80" />
                  </div>
                  <div className="rounded-3xl border border-white/10 bg-black/30 p-4">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#ffacd2]"><Clapperboard size={14} /> Studio</div>
                    <div className="mt-4 aspect-[4/5] rounded-2xl bg-[radial-gradient(circle_at_50%_22%,#FF5FA8,transparent_22%),linear-gradient(160deg,#301044,#12091d_62%)]" />
                    <div className="mt-4 space-y-2"><div className="h-10 rounded-full border border-white/10 bg-white/5"/><div className="h-12 rounded-full bg-gradient-to-r from-[#8B2BFF] to-[#E0248F]"/></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <p className="text-xs font-semibold uppercase tracking-[.22em] text-[#FF5FA8]">Le vrai problème</p>
          <h2 className="mt-3 max-w-3xl font-display text-3xl font-semibold tracking-tight sm:text-5xl">Votre énergie doit servir votre croissance, pas la coordination d’outils.</h2>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {problems.map(({ icon: Icon, title, text }) => <article key={title} className="rounded-3xl border border-white/10 bg-white/[.035] p-6"><span className="grid h-11 w-11 place-items-center rounded-2xl bg-[#8B2BFF]/15 text-[#c895ff]"><Icon size={20}/></span><h3 className="mt-5 text-lg font-semibold">{title}</h3><p className="mt-2 text-sm leading-6 text-white/55">{text}</p></article>)}
          </div>
          <div className="mt-10"><PrimaryCta /></div>
        </section>

        <section className="border-y border-white/10 bg-[#0d0615]">
          <div className="mx-auto grid max-w-7xl gap-5 px-4 py-20 sm:px-6 lg:grid-cols-2">
            <article className="relative overflow-hidden rounded-[2rem] border border-[#E0248F]/25 bg-[radial-gradient(circle_at_80%_0%,rgba(224,36,143,.24),transparent_35%),#120817] p-7 sm:p-9"><p className="text-xs font-semibold uppercase tracking-[.2em] text-[#FF5FA8]">Studio</p><h2 className="mt-3 text-3xl font-semibold">Un plateau de création, prêt quand vous l’êtes.</h2><p className="mt-4 max-w-lg leading-7 text-white/60">Choisissez votre modèle, votre format et votre durée. Ajoutez vos références, vérifiez les crédits, puis lancez la création depuis un seul monteur.</p><div className="mt-8 h-52 rounded-3xl border border-white/10 bg-[linear-gradient(135deg,rgba(255,95,168,.25),rgba(139,43,255,.18),rgba(0,0,0,.35))]"/><div className="mt-7"><PrimaryCta /></div></article>
            <article className="relative overflow-hidden rounded-[2rem] border border-[#8B2BFF]/25 bg-[radial-gradient(circle_at_20%_0%,rgba(139,43,255,.24),transparent_35%),#0d0715] p-7 sm:p-9"><p className="text-xs font-semibold uppercase tracking-[.2em] text-[#b879ff]">Grow</p><h2 className="mt-3 text-3xl font-semibold">Une vision calme et nette de votre activité.</h2><p className="mt-4 max-w-lg leading-7 text-white/60">Retrouvez prospects, relances, trésorerie et priorités dans un espace conçu pour décider sans bruit et agir au bon moment.</p><div className="mt-8 grid h-52 grid-cols-3 items-end gap-3 rounded-3xl border border-white/10 bg-black/20 p-5">{[45,72,58,88,66,94].map((height,index)=><span key={index} className="rounded-t-lg bg-gradient-to-t from-[#8B2BFF]/40 to-[#FF5FA8]/80" style={{height:`${height}%`}} />)}</div><div className="mt-7"><PrimaryCta /></div></article>
          </div>
        </section>

        <section className="mx-auto max-w-4xl px-4 py-24 text-center sm:px-6"><p className="text-sm text-white/55">Vos données sont protégées et accessibles uniquement par vous.</p><h2 className="mt-4 font-display text-4xl font-semibold sm:text-5xl">Passez de l’idée à l’action.</h2><div className="mt-8 flex justify-center"><PrimaryCta /></div></section>
      </main>
      <footer className="border-t border-white/10 px-4 py-8 text-center text-xs text-white/40">© SORAHNEX · <Link to="/confidentialite" className="hover:text-white">Confidentialité</Link> · <Link to="/conditions" className="hover:text-white">Conditions</Link></footer>
    </div>
  );
}
