import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight, Bell, Brain, CheckCheck, ChevronDown, Coins, CreditCard,
  LogOut, Menu, Search, Settings, Shield, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { asAppError } from '../lib/errors';
import { initials, relativeDate, truncate } from '../lib/format';
import { listNotifications, markAllNotificationsRead, markNotificationRead } from '../lib/api';
import type { AppNotification } from '../lib/types';
import { BrandLockup, BrandSymbol } from './Brand';
import { WorkspaceNav } from '../navigation/WorkspaceNav';
import { useViewportClavier } from '../lib/viewport-clavier';
import { useScrollRestoration } from '../hooks/useScrollRestoration';
import {
  BUSINESS_MOBILE_NAV, STUDIO_MOBILE_NAV, isNavItemActive,
} from '../navigation/config';
import { Badge, Button, cn, LoadingState } from './ui';
import { WorkspaceDock } from './WorkspaceDock';

const ADMIN_NAV = [{ to: '/admin', label: 'Administration', icon: Shield }];

function Logo({ compact = false, to = '/app' }: { compact?: boolean; to?: string }) {
  return (
    <NavLink to={to} aria-label="SORAHNEX, tableau de bord" className="flex min-h-11 min-w-11 items-center gap-2.5">
      {compact ? <BrandSymbol size={36} /> : <BrandLockup />}
    </NavLink>
  );
}

export default function Layout() {
  // Le clavier Android réduit la vue : la place réelle est publiée en CSS
  // (--clavier-hauteur) pour que modales et formulaires restent utilisables.
  useViewportClavier();
  const { user, profile, quota, isAdmin, loading, logout, refreshQuota } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  // Chaque navigation repart en haut, chaque retour arrière retrouve sa place.
  useScrollRestoration();
  const isHub = location.pathname === '/app';
  // L'espace de création du Studio possède sa propre bibliothèque de catégories
  // à gauche : la barre latérale globale est masquée sur cette route.
  const isStudioWorkspace = location.pathname === '/app/studio' || location.pathname === '/app/studio/generation';
  const isBusiness = location.pathname === '/app/business' || location.pathname.startsWith('/app/business/');
  // Le Growth OS possède sa propre sidebar : la masquer évite une double
  // navigation identique à l'écran. Les routes catalogue/abonnement gardent
  // la navigation globale de l'application.
  const isGrowthOs = isBusiness && !/^\/app\/business\/(?:modules|abonnement)/.test(location.pathname);
  /*
   * L'espace Agent IA a sa propre coquille et sa propre navigation : la barre
   * basse de l'application y ferait doublon et volerait la place de la zone de
   * saisie. Comme le Growth OS, il fournit sa navigation.
   */
  const isAgentSpace = location.pathname === '/app/agent' || location.pathname.startsWith('/app/agent/');
  // Périmètre visuel : chaque espace possède sa propre identité chromatique,
  // héritée par toute l'arborescence via `data-vy-scope` (variables CSS).
  const scope: 'studio' | 'business' | 'hub' | 'admin' = isAdmin ? 'admin' : isHub ? 'hub' : isBusiness ? 'business' : 'studio';
  const mobileNav = isAdmin
    ? ADMIN_NAV
    : isHub
      ? []
      : isBusiness
        ? BUSINESS_MOBILE_NAV
        : STUDIO_MOBILE_NAV;
  const mobileItemActive = (item: { to: string; label: string; icon: typeof Shield }) =>
    isNavItemActive({ to: item.to, label: item.label, description: '', icon: item.icon }, location.pathname, location.search);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notificationsError, setNotificationsError] = useState<string | null>(null);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [markingNotificationId, setMarkingNotificationId] = useState<string | null>(null);
  const [markingAllNotifications, setMarkingAllNotifications] = useState(false);
  const [quotaRefreshing, setQuotaRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const notifRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);

  const notificationItems = Array.isArray(notifications) ? notifications : [];
  const unread = notificationItems.filter((n) => !n.read_at).length;

  const loadNotifications = useCallback(async (showLoading = false) => {
    if (showLoading) setNotificationsLoading(true);
    try {
      const result = await listNotifications();
      if (!Array.isArray(result)) throw new Error('Réponse de notifications invalide.');
      setNotifications(result);
      setNotificationsError(null);
    } catch (error) {
      setNotificationsError(asAppError(error, 'Impossible de charger les notifications.').message);
    } finally {
      if (showLoading) setNotificationsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    void loadNotifications(true);
    const id = window.setInterval(() => void loadNotifications(), 60000);
    return () => window.clearInterval(id);
  }, [user, loadNotifications]);

  useEffect(() => { setDrawerOpen(false); setNotifOpen(false); setUserOpen(false); }, [location.pathname]);

  // Tiroir mobile : verrouille le défilement de la page derrière et se ferme
  // avec Échap (clavier Android inclus).
  useEffect(() => {
    if (!drawerOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawerOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = previous; document.removeEventListener('keydown', onKey); };
  }, [drawerOpen]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (userRef.current && !userRef.current.contains(e.target as Node)) setUserOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const onMarkRead = async (n: AppNotification) => {
    if (markingNotificationId || markingAllNotifications) return;
    setMarkingNotificationId(n.id);
    try {
      const marked = await markNotificationRead(n.id);
      if (!marked) throw new Error('Impossible de marquer cette notification comme lue.');
      setNotifications((list) => list.map((x) => x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x));
    } catch (error) { toast.error(asAppError(error).message); }
    finally { setMarkingNotificationId(null); }
  };

  const onMarkAll = async () => {
    if (markingAllNotifications || markingNotificationId || unread === 0) return;
    setMarkingAllNotifications(true);
    try {
      await markAllNotificationsRead();
      setNotifications((list) => list.map((x) => ({ ...x, read_at: x.read_at ?? new Date().toISOString() })));
    } catch (error) { toast.error(asAppError(error).message); }
    finally { setMarkingAllNotifications(false); }
  };

  const onRefreshQuota = async () => {
    if (quotaRefreshing) return;
    setQuotaRefreshing(true);
    try {
      if (await refreshQuota()) toast.success('Solde actualisé.');
      else toast.error('Impossible d’actualiser le solde. Réessayez.');
    } finally {
      setQuotaRefreshing(false);
    }
  };

  const onLogout = async () => {
    try { await logout(); navigate('/'); toast.success('Vous êtes déconnecté.'); }
    catch (error) { toast.error(asAppError(error).message); }
  };

  if (loading) return <div className="grid min-h-screen place-items-center"><LoadingState label="Préparation de votre espace…" /></div>;

  const displayName = profile?.display_name || user?.email?.split('@')[0] || 'Mon compte';

  return (
    <div
      className={cn('min-h-screen overflow-x-hidden lg:flex', scope === 'business' && 'vy-scope-business', scope === 'studio' && 'vy-scope-studio')}
      data-vy-scope={scope === 'admin' ? 'admin' : scope}
    >
      {/* Desktop sidebar — masquée sur le canvas immersif du Studio. */}
      <aside className={cn('relative sticky top-0 hidden h-screen w-[252px] shrink-0 flex-col overflow-hidden border-r border-white/[0.06] bg-[#070310]/95 px-3 py-5 backdrop-blur-2xl lg:flex', (isHub || isGrowthOs || isAgentSpace || isStudioWorkspace) && 'lg:hidden')}>
        <div aria-hidden="true" className="pointer-events-none absolute -left-24 -top-24 h-64 w-64 rounded-full bg-brand-400/[0.10] blur-[80px]" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -right-16 h-64 w-64 rounded-full bg-violet-500/[0.10] blur-[80px]" />
        {/* Liseré d'identité : cyan en Studio, violet en SORAHNEX Grow. */}
        {!isHub && (
          <div
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-y-0 left-0 w-[2px] bg-gradient-to-b from-transparent to-transparent',
              isBusiness ? 'via-violet-400/70' : 'via-brand-400/70',
            )}
          />
        )}
        <div className="relative px-2 pb-4">
          <Logo to={isAdmin ? '/admin' : '/app'} />
        </div>
        {isAdmin ? (
          <nav className="relative flex-1">
            {ADMIN_NAV.map((item) => (
              <NavLink key={item.to} to={item.to} className="nav-link min-h-11">
                <item.icon size={17} /> {item.label}
              </NavLink>
            ))}
          </nav>
        ) : (
          <div className="relative mt-1 flex min-h-0 flex-1 flex-col">
            <WorkspaceDock scope={isBusiness ? 'business' : 'studio'} currentPath={location.pathname} />
            <WorkspaceNav scope={isBusiness ? 'business' : 'studio'} />
          </div>
        )}
        {!isAdmin && !isBusiness && !isHub && <div className="relative mt-4 overflow-hidden rounded-2xl border border-brand-300/15 bg-gradient-to-br from-brand-400/[0.10] via-panel/70 to-violet-500/[0.05] p-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-brand-100"><Coins size={14} /> Crédits Studio</div>
          <p className="mt-1 text-2xl font-bold tracking-tight text-white">{quota?.credits ?? 0}</p>
          {/* Studio : achat de crédits uniquement, aucun abonnement ni quota mensuel. */}
          <p className="mt-1.5 text-[11px] text-gris-400">1 crédit = 100 FCFA · achat unique, sans prélèvement</p>
          <Button variant="outline" size="sm" className="mt-3 w-full" onClick={() => navigate('/app/credits')}>Acheter des crédits</Button>
        </div>}
        {!isAdmin && isBusiness && (
          <div className="relative mt-4 overflow-hidden rounded-2xl border border-violet-300/15 bg-gradient-to-br from-violet-400/[0.10] via-panel/70 to-brand-400/[0.04] p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-violet-100"><Brain size={14} /> Espace SORAHNEX Grow</div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-gris-400">Données métier isolées. Aucun accès aux crédits ni aux fichiers Studio.</p>
            <Button variant="outline" size="sm" className="mt-3 w-full" onClick={() => navigate('/app/business')}>Ouvrir les modules métier</Button>
          </div>
        )}
      </aside>

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className={cn('sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-white/[0.06] bg-[#050208]/80 px-4 backdrop-blur-2xl sm:px-6')}>
          <button className="btn btn-ghost btn-icon lg:hidden" onClick={() => setDrawerOpen(true)} aria-label="Ouvrir le menu"><Menu size={20} /></button>
          <div className="lg:hidden"><Logo compact to={isAdmin ? '/admin' : '/app'} /></div>
          {/* Repère d'espace permanent : l'utilisateur sait toujours dans quel
              univers il se trouve, quel que soit l'écran (le dock latéral est
              masqué sur les espaces à navigation propre). */}
          <Link
            to={isAdmin ? '/admin' : '/app'}
            data-testid="espace-courant"
            title={isHub ? 'Sélecteur d’espaces' : 'Espace courant — cliquer pour changer d’espace'}
            className={cn(
              'ml-1 hidden min-h-9 items-center gap-2 rounded-full border px-3 text-[11px] font-semibold transition hover:text-white sm:inline-flex',
              isBusiness
                ? 'border-violet-300/30 bg-violet-400/10 text-violet-100'
                : isAdmin
                  ? 'border-white/20 bg-white/[0.06] text-white'
                  : 'border-cyan-300/30 bg-cyan-400/10 text-cyan-100',
            )}
          >
            <span aria-hidden="true" className={cn('h-1.5 w-1.5 rounded-full', isBusiness ? 'bg-violet-300' : isAdmin ? 'bg-white' : 'bg-cyan-300')} />
            {isAdmin ? 'Administration' : isHub ? 'Tous les espaces' : isBusiness ? 'Grow' : 'Studio'}
          </Link>

          {!isAdmin && !isBusiness && !isHub && <form className="hidden max-w-md flex-1 items-center gap-2 rounded-xl border border-line bg-white/[0.025] px-3 py-2 md:flex"
            onSubmit={(e) => { e.preventDefault(); navigate(`/app/projets?q=${encodeURIComponent(search)}`); }}>
            <Search size={16} className="text-gris-500" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un projet…"
              className="w-full bg-transparent text-sm text-white outline-none placeholder:text-gris-500" />
          </form>}

          <div className="ml-auto flex items-center gap-1.5 sm:gap-3">
            {!isAdmin && !isBusiness && !isHub && <button onClick={() => void onRefreshQuota()} disabled={quotaRefreshing}
              className="hidden items-center gap-1.5 rounded-xl border border-line bg-white/[0.04] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50 sm:flex" title="Actualiser le solde">
              <Coins size={15} className="text-amber-300" /> {quota?.credits ?? 0}
            </button>}

            <div className="relative" ref={notifRef}>
              <button onClick={() => { setNotifOpen((v) => !v); setUserOpen(false); }} className="btn btn-ghost btn-icon relative" aria-label="Notifications">
                <Bell size={19} />
                {unread > 0 && <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-brand-500 px-1 text-[10px] font-bold text-white">{unread > 9 ? '9+' : unread}</span>}
              </button>
              {notifOpen && (
                <div className="absolute right-0 top-12 z-40 w-[min(92vw,360px)] overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl">
                  <div className="flex items-center justify-between border-b border-line px-4 py-3">
                    <p className="text-sm font-semibold text-white">Notifications</p>
                    <button onClick={() => void onMarkAll()} disabled={markingAllNotifications || markingNotificationId !== null || unread === 0} className="flex items-center gap-1 text-xs text-brand-300 hover:text-brand-200 disabled:cursor-not-allowed disabled:opacity-50"><CheckCheck size={14} /> Tout lire</button>
                  </div>
                  <div className="max-h-[360px] overflow-y-auto">
                    {notificationsLoading && <p className="px-4 py-8 text-center text-sm text-gris-400" role="status">Chargement des notifications…</p>}
                    {!notificationsLoading && notificationsError && (
                      <div className="space-y-3 px-4 py-6 text-center" role="alert">
                        <p className="text-sm text-rose-200">{notificationsError}</p>
                        <button type="button" onClick={() => void loadNotifications(true)} className="text-xs text-brand-300 underline">Réessayer</button>
                      </div>
                    )}
                    {!notificationsLoading && !notificationsError && notificationItems.length === 0 && <p className="px-4 py-8 text-center text-sm text-gris-500">Aucune notification.</p>}
                    {!notificationsLoading && !notificationsError && notificationItems.map((n) => (
                      <button key={n.id} onClick={() => { void onMarkRead(n); if (n.href) navigate(n.href); }} disabled={markingAllNotifications || markingNotificationId !== null}
                        className={cn('block w-full border-b border-white/[0.06] px-4 py-3 text-left hover:bg-white/5', !n.read_at && 'bg-brand-500/5')}>
                        <div className="flex items-start gap-2">
                          {!n.read_at && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-400" />}
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-white">{n.title}</p>
                            <p className="mt-0.5 text-xs text-gris-400">{truncate(n.body, 110)}</p>
                            <p className="mt-1 text-[11px] text-gris-600">{relativeDate(n.created_at)}</p>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="relative" ref={userRef}>
              <button onClick={() => { setUserOpen((v) => !v); setNotifOpen(false); }} className="flex items-center gap-2 rounded-xl border border-line bg-white/[0.04] px-2 py-1.5">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-brand-400 to-brand-700 text-xs font-bold text-white">{initials(displayName, user?.email)}</span>
                <span className="hidden max-w-[130px] truncate text-sm font-medium text-white sm:block">{displayName}</span>
                <ChevronDown size={14} className="hidden text-gris-400 sm:block" />
              </button>
              {userOpen && (
                <div className="absolute right-0 top-12 z-40 w-56 rounded-2xl border border-line bg-panel p-2 shadow-2xl">
                  <div className="border-b border-line px-3 py-2">
                    <p className="truncate text-sm font-semibold text-white">{displayName}</p>
                    <p className="truncate text-xs text-gris-500">{user?.email}</p>
                    {isAdmin && <Badge tone="info" >Administrateur</Badge>}
                  </div>
                  {isAdmin
                    ? <button onClick={() => navigate('/admin')} className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-gris-300 hover:bg-white/5"><Shield size={15} /> Console d’administration</button>
                    : <>
                      <button onClick={() => navigate('/app/parametres')} className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-gris-300 hover:bg-white/5"><Settings size={15} /> Paramètres</button>
                      {!isBusiness && <button onClick={() => navigate('/app/credits')} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-gris-300 hover:bg-white/5"><CreditCard size={15} /> Crédits Studio</button>}
                      {isBusiness && <button onClick={() => navigate('/app/business/abonnement')} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-gris-300 hover:bg-white/5"><CreditCard size={15} /> Formules SORAHNEX Grow</button>}
                      {!isHub && <button onClick={() => navigate('/app')} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-gris-300 hover:bg-white/5"><ArrowLeftRight size={15} /> Tous les espaces</button>}
                    </>}
                  <button onClick={() => void onLogout()} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-rose-300 hover:bg-rose-500/10"><LogOut size={15} /> Déconnexion</button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className={cn('relative flex-1', isStudioWorkspace ? 'px-0 pb-24 pt-0 lg:pb-0 lg:pt-0' : 'px-4 pb-28 pt-6 sm:px-6 lg:pb-10 lg:pt-8')}>
          {!isStudioWorkspace && <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_50%_-20%,rgba(139,43,255,0.07),transparent_70%)]" />}
          <div className={cn('relative mx-auto w-full', isStudioWorkspace ? '' : 'max-w-[1400px]')}><Outlet /></div>
        </main>
      </div>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm lg:hidden" onMouseDown={() => setDrawerOpen(false)}>
          <div className="flex h-full w-[min(88vw,300px)] max-w-full flex-col overflow-y-auto overscroll-contain border-r border-line bg-panel px-3 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-5" onMouseDown={(e) => e.stopPropagation()}>
            <div className="mb-6 flex items-center justify-between px-2"><Logo to={isAdmin ? '/admin' : '/app'} /><button onClick={() => setDrawerOpen(false)} className="btn btn-ghost btn-icon"><X size={18} /></button></div>
            {!isAdmin && (
              <div className="mb-3 space-y-2" onClick={() => setDrawerOpen(false)}>
                <Link to="/app" className="flex min-h-11 items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs font-semibold text-gris-300">
                  <ArrowLeftRight size={14} className="text-gris-400" /> Tous les espaces
                </Link>
              </div>
            )}
            {isAdmin ? (
              <nav className="flex-1">
                {ADMIN_NAV.map((item) => (
                  <NavLink key={item.to} to={item.to} onClick={() => setDrawerOpen(false)} className="nav-link min-h-11">
                    <item.icon size={17} /> {item.label}
                  </NavLink>
                ))}
              </nav>
            ) : (
              <>
              <WorkspaceDock scope={isBusiness ? 'business' : 'studio'} currentPath={location.pathname} />
              <WorkspaceNav
                scope={isBusiness ? 'business' : 'studio'}
                onNavigate={() => setDrawerOpen(false)}
                onRequestClose={() => setDrawerOpen(false)}
              />
              </>
            )}
            {!isAdmin && !isBusiness && !isHub && <div className="mt-6 rounded-2xl border border-brand-300/15 bg-brand-400/[0.06] p-3 text-sm">
              <p className="text-xs text-gris-400">Crédits Studio UGC</p>
              <p className="text-xl font-bold text-white">{quota?.credits ?? 0}</p>
            </div>}
          </div>
        </div>
      )}

      {/* Mobile bottom nav */}
      {/* Sur tablette, le Growth OS affiche déjà sa barre latérale : garder la
          barre basse donnerait deux navigations identiques à l'écran. */}
      <nav className={cn('safe-bottom fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-white/[0.07] bg-[#070310]/95 px-1 pt-2 backdrop-blur-2xl', (isHub || isAgentSpace) ? 'hidden' : isGrowthOs ? 'md:hidden' : 'lg:hidden')}>
        {mobileNav.map((item) => {
          const itemClass =
            'flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1 text-[10px] font-medium transition';
          // « Plus » n'est pas une destination : il ouvre le tiroir complet, sans
          // jamais rester marqué actif (sinon il volerait l'état de l'écran courant).
          if ('opensDrawer' in item && item.opensDrawer) {
            return (
              <button key={item.label} type="button" onClick={() => setDrawerOpen(true)}
                aria-label="Plus d’options" aria-expanded={drawerOpen}
                className={cn(itemClass, 'text-gris-500')}>
                <item.icon size={19} /> <span className="truncate">{item.label}</span>
              </button>
            );
          }
          const active = mobileItemActive(item);
          return (
            <Link key={item.to} to={item.to}
              aria-current={active ? 'page' : undefined}
              className={cn(itemClass, active ? 'bg-brand-400/[0.08] text-brand-200' : 'text-gris-500')}>
              <item.icon size={19} /> <span className="truncate">{item.label.split(' ')[0]}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
