/**
 * Business Grow 2 — coquille des trois espaces.
 *
 * A. Agent IA · B. Centre de pilotage (briefing + KPI) · C. Fonctionnalités
 * (les 18, en 4 catégories). Direction sombre noir/cyan/blanc, responsive.
 * Remplace entièrement l'ancienne organisation Business Grow ; les données
 * héritées (module_records) sont relues telles quelles par `data.ts`.
 */

import { Fragment, useCallback, useEffect, useMemo, useState, type ComponentType } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3, Boxes, CalendarCheck, Car, ClipboardList, FileText, Gauge, HandCoins, Inbox,
  Landmark, Lock, MapPin, MessageSquare, PackageX, Factory, PlugZap, Radar, Scale, ShieldCheck, Sparkles, TrendingUp, Truck, Users, Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useBusinessGrowData, type BGCharge } from './data';
import {
  analyserDemandes, calculerSentinelle, produitsSousSeuil,
  type FeatureKey,
} from './model';
import { BadgeStatut, Barres, Panneau, Stat } from './ui';
import { AccordsPage, CaissePage, DossierPage, LitigesPage, PreuvesPage, PrixRevientPage, SentinellePage } from './Argent';
import { CarnetPage, DestockagePage, FournisseursPage, ProductionPage, RupturePage } from './Stock';
import { BiPage, BriefingPage } from './Pilotage';
import { CrmPage, ParrainagePage, RendezVousPage, RepondrePage, TourneePage } from './Vente';
import { AgentIA } from './AgentIA';
import { VeillePage } from './Veille';
import { ConformitePage } from './Conformite';
import { DocumentsPage } from './Documents';
import { MessagesPage } from './Messages';
import { ConnectPage } from './Connect';
import { cn } from '../components/ui';
import { HelpHint } from '../components/HelpHint';
import { todayIso } from '../business/crm/model';

type Espace = 'agent' | 'pilotage' | 'fonctionnalites' | 'connect';

interface FeatureMeta {
  cle: FeatureKey; nom: string; phrase: string; icone: LucideIcon;
  categorie: string;
}

const FEATURES: FeatureMeta[] = [
  { cle: 'crm', nom: 'CRM intelligent', phrase: 'Vos clients, leur historique, leurs prochaines actions', icone: Users, categorie: 'Vendre' },
  { cle: 'documents', nom: 'Devis & factures', phrase: 'Créez, partagez et suivez vos documents commerciaux, paiements compris', icone: FileText, categorie: 'Vendre' },
  { cle: 'messages', nom: 'Modèles de messages', phrase: 'Des messages commerciaux prêts à copier, adaptés à chaque client', icone: MessageSquare, categorie: 'Vendre' },
  { cle: 'repondre', nom: "Répondre d'abord", phrase: 'Capturez la demande entrante, répondez avant le concurrent', icone: Inbox, categorie: 'Vendre' },
  { cle: 'tournee', nom: 'Tournée commerciale', phrase: 'Visites du jour par zone, encaissements sur place', icone: MapPin, categorie: 'Vendre' },
  { cle: 'rendez-vous', nom: 'Rendez-vous tenus', phrase: 'Confirmation WhatsApp, rappels, absents signalés', icone: CalendarCheck, categorie: 'Vendre' },
  { cle: 'parrainage', nom: 'Parrainage mesuré', phrase: 'Qui vous apporte vraiment des clients', icone: Users, categorie: 'Vendre' },
  { cle: 'veille', nom: 'Veille concurrentielle', phrase: 'Vos concurrents, leurs prix et leurs signaux — suivis dans vos données', icone: Radar, categorie: 'Vendre' },
  { cle: 'sentinelle', nom: 'Sentinelle trésorerie', phrase: 'Le trou de cash vu des semaines avant, et les leviers', icone: Gauge, categorie: 'Trésorerie & marges' },
  { cle: 'accords', nom: 'Accords échelonnés', phrase: 'Être payé en plusieurs fois, sans perdre le client', icone: HandCoins, categorie: 'Trésorerie & marges' },
  { cle: 'prix-revient', nom: 'Prix de revient réel', phrase: 'La vraie marge, produit par produit', icone: TrendingUp, categorie: 'Trésorerie & marges' },
  { cle: 'litiges', nom: 'Dossiers de litige', phrase: 'Contestation client : preuves réunies, échéances suivies, réponse préparée', icone: Scale, categorie: 'Trésorerie & marges' },
  { cle: 'dossier', nom: 'Dossier finançable', phrase: 'Un dossier prêteur assemblé depuis vos données', icone: FileText, categorie: 'Trésorerie & marges' },
  { cle: 'rupture', nom: 'Rupture zéro', phrase: 'Le stock qui ne bloque jamais la vente', icone: PackageX, categorie: 'Stock & production' },
  { cle: 'destockage', nom: 'Déstockage des dormants', phrase: 'Remettre en mouvement l\'argent qui dort', icone: Boxes, categorie: 'Stock & production' },
  { cle: 'production', nom: 'Production du jour & pertes', phrase: 'Ce que l\'atelier produit — et perd — chaque jour', icone: Factory, categorie: 'Stock & production' },
  { cle: 'fournisseurs', nom: 'Fiabilité fournisseurs', phrase: 'Qui livre vraiment, et dans les délais', icone: Truck, categorie: 'Stock & production' },
  { cle: 'caisse', nom: 'Caisse sous contrôle', phrase: 'Clôtures attribuées, écarts écrits noir sur blanc', icone: Lock, categorie: 'Confiance & contrôle' },
  { cle: 'preuves', nom: 'Coffre-fort de preuves', phrase: 'Chaque remise et encaissement laisse une trace', icone: ShieldCheck, categorie: 'Confiance & contrôle' },
  { cle: 'conformite', nom: 'Échéances & conformité', phrase: 'Vos obligations déclarées, leurs alertes et vos justificatifs', icone: Landmark, categorie: 'Confiance & contrôle' },
  { cle: 'carnet', nom: 'Carnet véhicule', phrase: 'Chaque kilomètre et chaque litre justifiés', icone: Car, categorie: 'Confiance & contrôle' },
];
const CATEGORIES = ['Vendre', 'Trésorerie & marges', 'Stock & production', 'Confiance & contrôle'] as const;

/**
 * Problème concret résolu par chaque fonction — affiché sur sa carte pour que
 * l’utilisateur choisisse par le besoin, pas par le nom de l’outil.
 */
const PROBLEMES: Partial<Record<FeatureKey, string>> = {
  crm: 'Les infos clients éparpillées entre téléphone, carnets et messages.',
  documents: 'Des devis et factures à rédiger à la main, sans suivi des paiements.',
  messages: 'Le temps perdu à réécrire le même message commercial à chaque client.',
  repondre: 'Une demande entrante qui attend pendant qu’un concurrent répond.',
  tournee: 'Des visites non préparées et des encaissements jamais rapprochés.',
  'rendez-vous': 'Des clients qui ne se présentent pas, sans confirmation ni rappel.',
  parrainage: 'Impossible de savoir qui vous apporte vraiment des clients.',
  veille: 'Vos concurrents bougent sans que vous le sachiez.',
  sentinelle: 'Le trou de trésorerie découvert le jour où il devient critique.',
  accords: 'Des clients à payer en plusieurs fois, avec des promesses qui se perdent.',
  'prix-revient': 'Des prix fixés au feeling, sans connaître la vraie marge.',
  litiges: 'Une contestation client gérée sans preuves ni échéances suivies.',
  dossier: 'Un financement refusé faute de dossier assembled à partir de vos données.',
  rupture: 'Une vente perdue parce qu’il n’y a plus de stock, découvert trop tard.',
  destockage: 'Des produits dormants qui immobilisent votre argent sur les étagères.',
  production: 'Des pertes d’atelier invisibles, jamais mesurées jour après jour.',
  fournisseurs: 'Des retards fournisseurs subis sans historique pour les contester.',
  caisse: 'Des écarts de caisse impossibles à expliquer le soir venu.',
  preuves: 'Des remises et encaissements contestés faute de trace écrite.',
  conformite: 'Des échéances déclaratives oubliées, découvertes en pénalité.',
  carnet: 'Des kilomètres et du carburant jamais justifiés par véhicule.',
};

function indicateur(cle: FeatureKey, bg: BGCharge): string {
  switch (cle) {
    case 'repondre': {
      const n = analyserDemandes(bg.demandes).enAttente.length;
      return n ? `${n} en attente` : 'À jour';
    }
    case 'crm': return `${bg.contacts.length} contacts`;
    case 'documents': return `${bg.quotes.length + bg.invoices.length} documents`;
    case 'messages': return `${(bg.modelesMessages ?? []).length} modèle(s) perso`;
    case 'tournee': return `${bg.visites.filter((v) => v.jour === todayIso() && v.statut === 'planifiee').length} visites aujourd'hui`;
    case 'rendez-vous': return `${bg.rendezVous.filter((r) => r.date === todayIso() && (r.statut === 'prevu' || r.statut === 'confirme')).length} aujourd'hui`;
    case 'parrainage': return `${bg.parrainages.length} parrainage(s) suivi(s)`;
    case 'veille': return `${(bg.competitors ?? []).length} concurrent(s) suivi(s)`;
    case 'sentinelle': {
      if (!bg.prevision || !bg.entreePrevision) return '—';
      const s = calculerSentinelle(bg.prevision, bg.entreePrevision);
      return s.joursEstimes === null ? 'Sans données' : `~${s.joursEstimes} j d'horizon`;
    }
    case 'accords': return `${bg.accords.filter((a) => a.statut === 'actif').length} accord(s) actif(s)`;
    case 'prix-revient': return `${bg.products.filter((p) => p.cost !== null).length}/${bg.products.length} coûts connus`;
    case 'litiges': {
      const n = (bg.disputes ?? []).filter((d) => d.status === 'ouvert' || d.status === 'en_cours').length;
      return n ? `${n} ouvert(s)` : 'Aucun';
    }
    case 'dossier': return bg.payments.some((p) => !p.cancelled) ? 'Historique prêt' : 'À alimenter';
    case 'rupture': return `${produitsSousSeuil(bg.products, bg.movements).length} sous le seuil`;
    case 'production': return `${bg.production.filter((j) => j.date === todayIso()).length} saisie(s) du jour`;
    case 'fournisseurs': return `${bg.suppliers.length} fournisseur(s)`;
    case 'caisse': return `${bg.clotures.length} clôture(s)`;
    case 'preuves': return `${bg.preuves.length} preuve(s)`;
    case 'conformite': return `${(bg.obligations ?? []).length} obligation(s) suivie(s)`;
    case 'carnet': return `${bg.carnet.length} trajet(s)`;
    default: return '';
  }
}

function alerte(cle: FeatureKey, bg: BGCharge): boolean {
  if (cle === 'repondre') return analyserDemandes(bg.demandes).enAttente.length > 0;
  if (cle === 'rupture') return produitsSousSeuil(bg.products, bg.movements).some((s) => s.niveau === 'rupture');
  if (cle === 'sentinelle') {
    if (!bg.prevision || !bg.entreePrevision) return false;
    const s = calculerSentinelle(bg.prevision, bg.entreePrevision);
    return s.niveau === 'critique' || s.niveau === 'alerte';
  }
  return false;
}

const PAGES: Partial<Record<FeatureKey, ComponentType<{ bg: BGCharge; aller: (f: FeatureKey) => void }>>> = {
  repondre: ({ bg }) => <RepondrePage bg={bg} />,
  crm: CrmPage,
  documents: ({ bg }) => <DocumentsPage bg={bg} />,
  messages: ({ bg }) => <MessagesPage bg={bg} />,
  tournee: ({ bg }) => <TourneePage bg={bg} />,
  'rendez-vous': ({ bg }) => <RendezVousPage bg={bg} />,
  parrainage: ({ bg }) => <ParrainagePage bg={bg} />,
  veille: ({ bg }) => <VeillePage bg={bg} />,
  sentinelle: SentinellePage,
  accords: ({ bg }) => <AccordsPage bg={bg} />,
  'prix-revient': ({ bg }) => <PrixRevientPage bg={bg} />,
  litiges: ({ bg }) => <LitigesPage bg={bg} />,
  dossier: ({ bg }) => <DossierPage bg={bg} />,
  rupture: ({ bg }) => <RupturePage bg={bg} />,
  destockage: ({ bg }) => <DestockagePage bg={bg} />,
  production: ({ bg }) => <ProductionPage bg={bg} />,
  fournisseurs: ({ bg }) => <FournisseursPage bg={bg} />,
  caisse: ({ bg }) => <CaissePage bg={bg} />,
  preuves: ({ bg }) => <PreuvesPage bg={bg} />,
  conformite: ({ bg }) => <ConformitePage bg={bg} />,
  carnet: ({ bg }) => <CarnetPage bg={bg} />,
};

export function BusinessGrowShell() {
  const { workspaceId } = useAuth();
  const bg = useBusinessGrowData(workspaceId);
  const navigate = useNavigate();
  const location = useLocation();
  const segment = location.pathname.split('/').filter(Boolean).pop() ?? '';

  const [espace, setEspace] = useState<Espace>(() => {
    if (segment === 'agent') return 'agent';
    if (segment === 'bi' || segment === 'briefing' || segment === 'pilotage') return 'pilotage';
    if (segment === 'connect') return 'connect';
    return 'fonctionnalites';
  });
  const [feature, setFeature] = useState<FeatureKey | null>(() => {
    const cle = FEATURES.find((f) => f.cle === segment)?.cle;
    return cle ?? null;
  });
  const [pilotageVue, setPilotageVue] = useState<'briefing' | 'bi'>(segment === 'bi' ? 'bi' : 'briefing');
  const [question, setQuestion] = useState<{ texte: string; cle: number } | null>(null);

  // Synchronise l'écran affiché avec l'URL : une navigation directe (lien
  // depuis l'agent, retour navigateur, URL externe) doit ouvrir la bonne
  // fonctionnalité sans rechargement complet.
  useEffect(() => {
    if (segment === 'agent') { setEspace('agent'); return; }
    if (segment === 'connect') { setEspace('connect'); return; }
    if (segment === 'bi' || segment === 'briefing' || segment === 'pilotage') {
      setEspace('pilotage');
      setPilotageVue(segment === 'bi' ? 'bi' : 'briefing');
      return;
    }
    const cle = FEATURES.find((f) => f.cle === segment)?.cle;
    if (cle) { setEspace('fonctionnalites'); setFeature(cle); }
  }, [segment]);

  const aller = useCallback((f: FeatureKey) => {
    setEspace('fonctionnalites');
    setFeature(f);
    navigate(`/app/business/${f}`, { replace: true });
  }, [navigate]);

  const allerEspace = useCallback((e: Espace) => {
    setEspace(e);
    if (e === 'agent') navigate('/app/business/agent', { replace: true });
    else if (e === 'connect') navigate('/app/business/connect', { replace: true });
    else if (e === 'pilotage') navigate(`/app/business/${pilotageVue}`, { replace: true });
    else { setFeature(null); navigate('/app/business', { replace: true }); }
  }, [navigate, pilotageVue]);

  const demanderAgent = useCallback((texte: string) => {
    setQuestion({ texte, cle: Date.now() });
    setEspace('agent');
    navigate('/app/business/agent', { replace: true });
  }, [navigate]);

  const sentinelle = useMemo(
    () => (bg.prevision && bg.entreePrevision ? calculerSentinelle(bg.prevision, bg.entreePrevision) : null),
    [bg.prevision, bg.entreePrevision],
  );
  const nbAlertes = FEATURES.filter((f) => alerte(f.cle, bg)).length;

  const navItem = (actif: boolean, onClick: () => void, icone: React.ReactNode, label: string, badge?: string) => (
    <button type="button" onClick={onClick}
      className={cn('flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition',
        actif ? 'bg-cyan-400/10 font-semibold text-cyan-100' : 'text-slate-300 hover:bg-white/[0.04] hover:text-white')}>
      {icone}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {badge && <span className="rounded-full bg-rose-400/20 px-1.5 text-[10px] font-bold text-rose-200">{badge}</span>}
    </button>
  );

  const Page = feature ? PAGES[feature] : undefined;

  return (
    <div className="flex h-[100dvh] flex-col bg-[#05070a] text-slate-200" data-testid="business-grow-2">
      <div className="flex min-h-0 flex-1">
        {/* Barre latérale (desktop) */}
        <aside className="hidden w-72 shrink-0 flex-col border-r border-white/[0.06] bg-black/40 lg:flex">
          <div className="border-b border-white/[0.06] px-4 py-4">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-cyan-300">Business Grow</p>
            <p className="mt-0.5 text-xs text-slate-500">Pilotage d'entreprise — {FEATURES.length + 2} fonctions</p>
          </div>
          <nav className="min-h-0 flex-1 space-y-5 overflow-y-auto p-3">
            <section>
              <h3 className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Espaces</h3>
              {navItem(espace === 'agent', () => allerEspace('agent'), <Sparkles size={16} className="text-cyan-300" />, 'Agent IA')}
              {navItem(espace === 'pilotage', () => allerEspace('pilotage'), <Gauge size={16} className="text-cyan-300" />, 'Centre de pilotage', nbAlertes > 0 ? String(nbAlertes) : undefined)}
              {espace === 'pilotage' && (
                <div className="ml-9 mt-1 space-y-0.5 border-l border-white/[0.07] pl-3">
                  {navItem(pilotageVue === 'briefing', () => { setPilotageVue('briefing'); navigate('/app/business/briefing', { replace: true }); }, <ClipboardList size={14} />, 'Briefing quotidien')}
                  {navItem(pilotageVue === 'bi', () => { setPilotageVue('bi'); navigate('/app/business/bi', { replace: true }); }, <BarChart3 size={14} />, 'Business Intelligence')}
                </div>
              )}
              {navItem(espace === 'fonctionnalites' && !feature, () => allerEspace('fonctionnalites'), <Wallet size={16} className="text-cyan-300" />, 'Toutes les fonctionnalités')}
              {navItem(espace === 'connect', () => allerEspace('connect'), <PlugZap size={16} className="text-cyan-300" />, 'SORAHNEX Connect')}
            </section>
            {CATEGORIES.map((categorie) => (
              <section key={categorie}>
                <h3 className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{categorie}</h3>
                {FEATURES.filter((f) => f.categorie === categorie).map((f) => {
                  const Icone = f.icone;
                  return (
                    <Fragment key={f.cle}>
                      {navItem(espace === 'fonctionnalites' && feature === f.cle, () => aller(f.cle),
                        <Icone size={16} className="text-slate-400" />, f.nom, alerte(f.cle, bg) ? '!' : undefined)}
                    </Fragment>
                  );
                })}
              </section>
            ))}
          </nav>
          <div className="border-t border-white/[0.06] p-3 text-[11px] leading-relaxed text-slate-600">
            <span className={cn('mb-0.5 flex items-center gap-1.5 font-medium', bg.sync.mode === 'direct' ? 'text-emerald-300' : 'text-cyan-300')}>
              <span className={cn('h-1.5 w-1.5 rounded-full', bg.sync.mode === 'direct' ? 'bg-emerald-400' : 'bg-cyan-400')} />
              {bg.sync.mode === 'direct' ? 'Synchronisation directe' : 'Actualisation automatique (45 s)'}
            </span>
            Données relues depuis votre espace — rien n'a été supprimé.
          </div>
        </aside>

        {/* Contenu */}
        <main className="flex min-w-0 flex-1 flex-col">
          {/* Barres mobile */}
          <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-white/[0.06] bg-black/40 px-2 py-2 lg:hidden">
            <button type="button" onClick={() => allerEspace('agent')} className={cn('flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold', espace === 'agent' ? 'bg-cyan-400 text-slate-950' : 'text-slate-300')}><Sparkles size={14} /> Agent</button>
            <button type="button" onClick={() => allerEspace('pilotage')} className={cn('flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold', espace === 'pilotage' ? 'bg-cyan-400 text-slate-950' : 'text-slate-300')}><Gauge size={14} /> Pilotage{nbAlertes > 0 ? ` (${nbAlertes})` : ''}</button>
            <button type="button" onClick={() => allerEspace('fonctionnalites')} className={cn('flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold', espace === 'fonctionnalites' ? 'bg-cyan-400 text-slate-950' : 'text-slate-300')}><Wallet size={14} /> Fonctions</button>
            <button type="button" onClick={() => allerEspace('connect')} className={cn('flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold', espace === 'connect' ? 'bg-cyan-400 text-slate-950' : 'text-slate-300')}><PlugZap size={14} /> Connect</button>
            {espace === 'pilotage' && (
              <span className="ml-auto flex gap-1">
                <button type="button" onClick={() => { setPilotageVue('briefing'); navigate('/app/business/briefing', { replace: true }); }} className={cn('rounded-full px-2.5 py-1 text-[11px]', pilotageVue === 'briefing' ? 'bg-white/10 text-white' : 'text-slate-400')}>Briefing</button>
                <button type="button" onClick={() => { setPilotageVue('bi'); navigate('/app/business/bi', { replace: true }); }} className={cn('rounded-full px-2.5 py-1 text-[11px]', pilotageVue === 'bi' ? 'bg-white/10 text-white' : 'text-slate-400')}>KPI</button>
              </span>
            )}
          </div>

          {bg.erreur && !bg.loading && (
            <p className="mx-4 mt-3 shrink-0 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-2 text-sm text-amber-100">
              Certaines données n'ont pas pu être chargées ({bg.erreur}). Les fonctions restent utilisables ; réessayez dans un instant.
            </p>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto">
            {espace === 'agent' ? (
              <div className="h-full">
                <AgentIA key={question?.cle ?? 'agent'} workspaceId={workspaceId} bg={bg}
                  questionInitiale={question?.texte}
                  onQuestionConsommee={() => setQuestion(null)} />
              </div>
            ) : (
              <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
                {espace === 'connect' ? (
                  <ConnectPage bg={bg} />
                ) : espace === 'pilotage' ? (
                  pilotageVue === 'briefing'
                    ? <BriefingPage bg={bg} aller={aller} demanderAgent={demanderAgent} />
                    : <BiPage bg={bg} />
                ) : Page ? (
                  <Page bg={bg} aller={aller} />
                ) : (
                  <AccueilFonctionnalites bg={bg} aller={aller} sentinelleJours={sentinelle?.joursEstimes ?? null} />
                )}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

function AccueilFonctionnalites({ bg, aller, sentinelleJours }: { bg: BGCharge; aller: (f: FeatureKey) => void; sentinelleJours: number | null }) {
  const enAttente = analyserDemandes(bg.demandes).enAttente.length;
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-white">Vos outils de pilotage</h1>
        <p className="mt-1 text-sm text-slate-400">{FEATURES.length + 2} fonctions qui résolvent les problèmes qui coûtent de l'argent — pas des tableaux de bord décoratifs. Chaque carte indique le problème concret auquel elle répond : cliquez pour ouvrir l’outil.</p>
      </div>
      <div className="mb-5">
        <HelpHint title="Comprendre vos espaces Business Grow">
          <p><strong className="text-white">Agent IA</strong> pour vos questions et analyses, <strong className="text-white">Centre de pilotage</strong> pour le briefing et les indicateurs du jour, <strong className="text-white">Fonctionnalités</strong> pour le travail quotidien organisé par besoin : vendre, trésorerie &amp; marges, stock &amp; production, confiance &amp; contrôle.</p>
          <p className="mt-2">Chaque carte indique le problème concret auquel elle répond, avec l’indicateur du jour calculé depuis vos données. L’agent prépare les actions ; vous confirmez avant exécution.</p>
        </HelpHint>
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Demandes en attente" valeur={enAttente} sous="Répondre d'abord" />
        <Stat label="Horizon trésorerie" valeur={sentinelleJours === null ? '—' : `~${sentinelleJours} j`} sous="Sentinelle" />
        <Stat label="Produits sous le seuil" valeur={produitsSousSeuil(bg.products, bg.movements).length} sous="Rupture zéro" />
        <Stat label="Rendez-vous du jour" valeur={bg.rendezVous.filter((r) => r.date === todayIso() && (r.statut === 'prevu' || r.statut === 'confirme')).length} />
      </div>
      {CATEGORIES.map((categorie) => (
        <section key={categorie} className="mb-8">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-300">{categorie}</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {FEATURES.filter((f) => f.categorie === categorie).map((f) => {
              const Icone = f.icone;
              const enAlerte = alerte(f.cle, bg);
              return (
                <button key={f.cle} type="button" onClick={() => aller(f.cle)}
                  className={cn('group rounded-2xl border p-4 text-left transition hover:border-cyan-400/40 hover:bg-white/[0.04]',
                    enAlerte ? 'border-rose-400/40 bg-rose-400/[0.04]' : 'border-white/[0.07] bg-white/[0.02]')}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-400/10 text-cyan-300"><Icone size={19} /></span>
                    <BadgeStatut texte={indicateur(f.cle, bg)} ton={enAlerte ? 'rose' : 'cyan'} />
                  </div>
                  <h3 className="mt-3 font-semibold text-white group-hover:text-cyan-100">{f.nom}</h3>
                  <p className="mt-0.5 text-sm text-slate-400">{f.phrase}</p>
                  {PROBLEMES[f.cle] && (
                    <p className="mt-2 text-[12px] leading-relaxed text-cyan-100/60">
                      <span className="font-semibold text-cyan-200/80">Problème résolu : </span>{PROBLEMES[f.cle]}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <Panneau titre="Encaissements récents — 14 derniers jours" className="mb-6">
        <Barres valeurs={serieEncaissements(bg)} hauteur={90} />
      </Panneau>
      <p className="text-center text-xs text-slate-600">Montants en {bg.invoices[0]?.currency ?? 'XOF'} par défaut du dossier · « — » = donnée non encore saisie, jamais inventée.</p>
    </div>
  );
}

function serieEncaissements(bg: BGCharge): Array<{ label: string; valeur: number }> {
  const jours: Array<{ label: string; valeur: number }> = [];
  const aujourdhui = new Date();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(aujourdhui); d.setDate(d.getDate() - i);
    const iso = d.toISOString().slice(0, 10);
    const valeur = bg.payments.filter((p) => !p.cancelled && p.paidAt?.slice(0, 10) === iso).reduce((s, p) => s + p.amount, 0);
    jours.push({ label: iso.slice(5), valeur });
  }
  return jours;
}

