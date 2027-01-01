import {UniversalCatalogHealth} from './admin/UniversalCatalogHealth';
import CommercialCatalog from './admin/CommercialCatalog';
import StudioPricingRules from './admin/StudioPricingRules';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Activity, Brain, Coins, CreditCard, FileClock, RefreshCw, Settings2, Shield, TrendingUp, Users, Video, Zap } from 'lucide-react';
import { AutoTextarea, Card, CardHeader, Button, Input, Select, Badge, Modal, Banner, LoadingState, ErrorState, EmptyState, Tabs, StatCard } from '../components/ui';
import { AdminShell } from './admin/AdminShell';
import { AdminPasswordSection, SocialHealthSection } from './admin/AdminSections';
import { BrandSettingsPanel } from './admin/BrandSettings';
import { PlansManager } from './admin/PlansManager';
import { CreditPacksManager } from './admin/CreditPacksManager';
import { hexToRgbTriple, parseBrandIdentity, parseBrandHistory, type BrandHistoryEntry, type BrandIdentity } from '../lib/brand';
import { HelpHint, AideFonction } from '../components/HelpHint';
import { useToast } from '../context/ToastContext';
import { asAppError } from '../lib/errors';
import { formatDate, formatMoney, statusLabel, truncate } from '../lib/format';
import ProviderBudgetSettings from './admin/ProviderBudgetSettings';
import ProviderBalanceCard from './admin/ProviderBalanceCard';
import CreditManager from './admin/CreditManager';
import { StudioModelCredits } from './admin/StudioModelCredits';
import BusinessGrowSubscriptionManager from './admin/BusinessGrowSubscriptionManager';
import SasPayPanel from './admin/SasPayPanel';
import {
  GrowthActivitySection, KpiSection, ModelsSection, ProvidersSection, RevenueSection, StudioActivitySection, money,
} from './admin/AdminSections';
import {
  adminAckProviderSpendAlert, adminConfirmRecharge, adminCreatePromo, adminListAuditLogs, adminMetrics,
  adminProviderBalance, adminProviderSpendSummary, adminRefreshProviderBalance,
  adminSetProviderSpendCap, adminSetProviderSpendPolicy, adminSetVideoPricing,
  adminVideoCatalog,
  adminListRecharges, adminListSettings, adminListUsers, adminOverview, adminSetAccountStatus,
  adminSetPlan, adminSetRole, adminSetSetting, adminUpdateService, listPlans, listServices,
} from '../lib/api';
import type { AdminMetrics, AdminOverview, AdminProviderBalance, AdminProviderSpendSummary, AdminUser, AdminVideoCatalogResponse, Plan, RechargeOrder, ServiceCatalogItem } from '../lib/types';

type AuditLog = { id: string; action: string; target_type: string | null; target_id: string | null; details: Record<string, unknown>; created_at: string; actor_user_id: string };
type Setting = { setting_key: string; setting_value: Record<string, unknown>; description: string | null };
const formatUsd = (amount: number) => new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', maximumFractionDigits: 6,
}).format(amount);

export default function Admin() {
  const toast = useToast();
  const [tab, setTab] = useState('overview');
  const [brand, setBrand] = useState<BrandIdentity | null>(null);
  const [brandHistory, setBrandHistory] = useState<BrandHistoryEntry[]>([]);
  const [settingsSection, setSettingsSection] = useState('provider-budget');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [recharges, setRecharges] = useState<RechargeOrder[]>([]);
  const [services, setServices] = useState<ServiceCatalogItem[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [settings, setSettings] = useState<Setting[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [creditsModal, setCreditsModal] = useState<AdminUser | null>(null);
  const [businessGrowModal, setBusinessGrowModal] = useState<AdminUser | null>(null);
  const [promoCode, setPromoCode] = useState('');
  const [promoCredits, setPromoCredits] = useState(25);
  const [promoMax, setPromoMax] = useState(100);
  const [editingService, setEditingService] = useState<ServiceCatalogItem | null>(null);
  const [serviceCost, setServiceCost] = useState(0);
  const [serviceActive, setServiceActive] = useState(true);
  const [editingSetting, setEditingSetting] = useState<Setting | null>(null);
  const [settingValue, setSettingValue] = useState('{}');
  const [videoPricing, setVideoPricing] = useState({
    usdToXof: '', creditValueXof: '', markupPercent: '110', additionalCostUsd: '', enabled: false,
  });
  const [videoCatalog, setVideoCatalog] = useState<AdminVideoCatalogResponse | null>(null);
  const [videoCatalogLoading, setVideoCatalogLoading] = useState(false);
  const [videoCatalogError, setVideoCatalogError] = useState('');
  const [providerSpend, setProviderSpend] = useState<AdminProviderSpendSummary | null>(null);
  const [providerSpendError, setProviderSpendError] = useState('');
  const [providerSpendCapDraft, setProviderSpendCapDraft] = useState('0');
  const [providerBalance, setProviderBalance] = useState<AdminProviderBalance | null>(null);
  const [providerBalanceError, setProviderBalanceError] = useState('');
  const [providerBalanceBusy, setProviderBalanceBusy] = useState(false);
  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [metricsLoading, setMetricsLoading] = useState(false);
  const [metricsError, setMetricsError] = useState('');
  const [metricsMonths, setMetricsMonths] = useState(12);

  const loadMetrics = useCallback(async (months: number) => {
    setMetricsLoading(true); setMetricsError('');
    try { setMetrics(await adminMetrics(months)); }
    catch (err) { setMetricsError(asAppError(err).message); }
    finally { setMetricsLoading(false); }
  }, []);

  useEffect(() => { void loadMetrics(metricsMonths); }, [loadMetrics, metricsMonths]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    setProviderSpendError('');
    try {
      const [o, u, r, s, p, st, l, spend] = await Promise.all([
        adminOverview(), adminListUsers(), adminListRecharges(), listServices(), listPlans(), adminListSettings(), adminListAuditLogs(),
        adminProviderSpendSummary().catch((err) => {
          setProviderSpendError(asAppError(err).message);
          return null;
        }),
      ]);
      // Solde fournisseur : lecture seule du dernier relevé serveur (aucune
      // resynchronisation automatique à chaque affichage de la page).
      try { setProviderBalance(await adminProviderBalance()); setProviderBalanceError(''); }
      catch (err) { setProviderBalance(null); setProviderBalanceError(asAppError(err).message); }
      setOverview(o); setUsers(Array.isArray(u) ? u : []); setRecharges(r); setServices(s); setPlans(p); setSettings(st); setLogs(l as AuditLog[]);
      const brandRaw = st.find((setting) => setting.setting_key === 'brand_identity')?.setting_value;
      setBrand(parseBrandIdentity(brandRaw));
      setBrandHistory(parseBrandHistory(brandRaw));
      setProviderSpend(spend);
      if (spend) setProviderSpendCapDraft(String(spend.max_usd));
      const savedPricing = st.find((setting) => setting.setting_key === 'video_pricing_config')?.setting_value;
      if (savedPricing) setVideoPricing({
        usdToXof: typeof savedPricing.usd_to_xof === 'number' ? String(savedPricing.usd_to_xof) : '',
        creditValueXof: typeof savedPricing.credit_value_xof === 'number' ? String(savedPricing.credit_value_xof) : '',
        markupPercent: typeof savedPricing.markup_percent === 'number' ? String(savedPricing.markup_percent) : '110',
        additionalCostUsd: typeof savedPricing.additional_cost_usd === 'number' ? String(savedPricing.additional_cost_usd) : '',
        enabled: savedPricing.enabled === true,
      });
    } catch (err) { setError(asAppError(err).message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const run = async (key: string, fn: () => Promise<unknown>, success: string) => {
    setBusy(key);
    try { await fn(); toast.success(success); await load(); }
    catch (err) { toast.error(asAppError(err).message); }
    finally { setBusy(null); }
  };


  const onPromo = async (e: FormEvent) => {
    e.preventDefault();
    if (!promoCode.trim()) { toast.warning('Renseignez un code.'); return; }
    await run('promo', () => adminCreatePromo(promoCode.trim(), promoCredits, promoMax), 'Code promotionnel créé.');
    setPromoCode('');
  };

  const onService = async (e: FormEvent) => {
    e.preventDefault(); if (!editingService) return;
    await run('service', () => adminUpdateService(editingService.service_key, serviceCost, serviceActive), 'Service mis à jour.');
    setEditingService(null);
  };

  const onSetting = async (e: FormEvent) => {
    e.preventDefault(); if (!editingSetting) return;
    let parsed: Record<string, unknown>;
    try { parsed = JSON.parse(settingValue) as Record<string, unknown>; } catch { toast.error('JSON invalide.'); return; }
    await run('setting', () => adminSetSetting(editingSetting.setting_key, parsed), 'Paramètre enregistré.');
    setEditingSetting(null);
  };

  const onVideoPricing = async (e: FormEvent) => {
    e.preventDefault();
    const usdToXof = Number(videoPricing.usdToXof);
    const creditValueXof = Number(videoPricing.creditValueXof);
    const markupPercent = Number(videoPricing.markupPercent);
    const additionalCostUsd = Number(videoPricing.additionalCostUsd);
    if (![usdToXof, creditValueXof, markupPercent, additionalCostUsd].every(Number.isFinite)
      || usdToXof <= 0 || creditValueXof <= 0 || markupPercent < 0 || additionalCostUsd < 0) {
      toast.warning('Renseignez un taux USD/FCFA, une valeur de crédit, une majoration et des coûts additionnels valides.');
      return;
    }
    if (videoPricing.enabled && videoCatalog?.catalog.account.key_valid !== true) {
      toast.warning('Vérifiez d’abord le catalogue réel. Les tarifs resteront non publiés.');
      return;
    }
    await run('video-pricing', () => adminSetVideoPricing({
      usd_to_xof: usdToXof,
      credit_value_xof: creditValueXof,
      markup_percent: markupPercent,
      additional_cost_usd: additionalCostUsd,
      enabled: videoPricing.enabled,
    }), videoPricing.enabled ? 'Tarification vidéo publiée.' : 'Tarification enregistrée sans publication.');
  };

  const onSaveProviderSpendCap = async (e: FormEvent) => {
    e.preventDefault();
    const maxUsd = Number(providerSpendCapDraft);
    if (!Number.isFinite(maxUsd) || maxUsd < 0 || maxUsd > 1000000) {
      toast.warning('Le plafond doit être compris entre 0 et 1 000 000 USD.');
      return;
    }
    if (maxUsd > (providerSpend?.max_usd ?? 0)
      && !window.confirm(`Confirmer l’augmentation du plafond fournisseur à ${formatUsd(maxUsd)} ?`)) return;
    await run('provider-spend', () => adminSetProviderSpendCap(maxUsd, providerSpend?.enabled ?? false), 'Plafond fournisseur enregistré.');
  };

  const onEnableProviderSpend = async () => {
    const maxUsd = providerSpend?.max_usd ?? Number(providerSpendCapDraft);
    if (!Number.isFinite(maxUsd) || maxUsd <= 0) {
      toast.warning('Définissez un plafond strictement supérieur à 0 USD avant d’autoriser les tests.');
      return;
    }
    if (!window.confirm(`Autoriser des générations payantes dans la limite globale de ${formatUsd(maxUsd)} ?`)) return;
    await run('provider-spend', () => adminSetProviderSpendCap(maxUsd, true), 'Tests payants autorisés dans la limite configurée.');
  };

  const onDisableProviderSpend = async () => {
    await run('provider-spend', () => adminSetProviderSpendCap(providerSpend?.max_usd ?? 0, false), 'Tests payants désactivés immédiatement.');
  };

  const onSaveProviderSpendPolicy = async (alertPercent: number, providerCaps: Record<string, number>) => {
    const maxUsd = providerSpend?.max_usd ?? Number(providerSpendCapDraft);
    await run('provider-policy', () => adminSetProviderSpendPolicy(
      maxUsd, providerSpend?.enabled ?? false, alertPercent, providerCaps,
    ), 'Politique de budget fournisseur enregistrée.');
  };

  const onRefreshProviderBalance = async () => {
    setProviderBalanceBusy(true);
    setProviderBalanceError('');
    try {
      const fresh = await adminRefreshProviderBalance();
      setProviderBalance(fresh);
      if (fresh.status !== 'ok') {
        setProviderBalanceError(fresh.error_message ?? 'La lecture du solde MuAPI a échoué.');
      }
      setProviderSpend(await adminProviderSpendSummary());
    } catch (err) {
      setProviderBalanceError(asAppError(err).message);
    } finally {
      setProviderBalanceBusy(false);
    }
  };

  const onAckProviderSpendAlert = async (alertId: string) => {
    await run('provider-alert', () => adminAckProviderSpendAlert(alertId), 'Alerte de budget prise en compte.');
  };

  const onSaveBrand = async (next: BrandIdentity) => {
    // L'historique (5 dernières identités) voyage dans la même clé : restaurer
    // une identité précédente reste possible depuis le panneau, sans code.
    const previous: BrandHistoryEntry[] = brand
      ? [{ ...brand, at: new Date().toISOString() }, ...brandHistory].slice(0, 5)
      : brandHistory;
    await run('brand', () => adminSetSetting('brand_identity', {
      primary: next.primary,
      secondary: next.secondary,
      logo_url: next.logoUrl ?? null,
      favicon_url: next.faviconUrl ?? null,
      history: previous,
    }), 'Identité de marque enregistrée et appliquée au prochain chargement des pages.');
    setBrand(next);
    setBrandHistory(previous);
  };

  const selectSection = (id: string) => {
    if (id === 'settings-budget') { setTab('settings'); setSettingsSection('provider-budget'); return; }
    if (id === 'settings-general') { setTab('settings'); setSettingsSection('general'); return; }
    setTab(id);
  };
  const activeShell = tab === 'settings' ? (settingsSection === 'provider-budget' ? 'settings-budget' : 'settings-general') : tab;
  const pendingAlerts = providerSpend?.alerts.filter((a) => !a.acknowledged_at).length ?? 0;
  const brandVars = brand
    ? { ['--vy-accent' as string]: hexToRgbTriple(brand.primary), ['--vy-accent-2' as string]: hexToRgbTriple(brand.secondary) }
    : undefined;

  const refreshVideoCatalog = async () => {
    setVideoCatalogLoading(true);
    setVideoCatalogError('');
    try { setVideoCatalog(await adminVideoCatalog()); }
    catch (err) { setVideoCatalogError(asAppError(err).message); }
    finally { setVideoCatalogLoading(false); }
  };

  const filteredUsers = users.filter((u) => `${u.email} ${u.display_name ?? ''}`.toLowerCase().includes(search.toLowerCase()));
  const genericSettings = settings.filter((setting) => !['video_pricing_config', 'provider_spend_cap', 'brand_identity'].includes(setting.setting_key));

  if (loading && !overview) return <LoadingState label="Chargement de l’administration…" />;
  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <AdminShell
      active={activeShell}
      onSelect={selectSection}
      badges={{ users: users.length, recharges: overview?.pending_recharges ?? 0, alerts: pendingAlerts }}
      brandVars={brandVars}
    >
      {providerSpend && pendingAlerts > 0 && (
        <div className="mb-5">
          <Banner tone="warning" title="Alertes de budget en attente">
            {pendingAlerts} alerte(s) fournisseur non acquittée(s). Consultez « Budgets, seuils & alertes » dans Coûts & fournisseurs pour les détails et les seuils configurables.
          </Banner>
        </div>
      )}
      {tab === 'overview' && overview && (
        <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Santé globale de la plateforme">
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gris-400">Utilisateurs inscrits</p>
            <p className="mt-1 text-xl font-semibold text-white">{overview.users}</p>
            <p className="mt-0.5 text-[11px] text-gris-500">{users.filter((u) => u.roles.includes('admin')).length} administrateur(s) dans la liste chargée</p>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gris-400">Revenus encaissés</p>
            <p className="mt-1 text-xl font-semibold text-emerald-200">{metrics ? money(metrics.revenue.collected_total_minor, metrics.revenue.currency) : '—'}</p>
            <p className="mt-0.5 text-[11px] text-gris-500">{metrics ? `${metrics.revenue.collected_orders} commande(s) payée(s) · détail dans Revenus & finances` : 'Métriques en cours de chargement ou indisponibles'}</p>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gris-400">Recharges en attente</p>
            <p className="mt-1 text-xl font-semibold text-amber-200">{overview.pending_recharges}</p>
            <p className="mt-0.5 text-[11px] text-gris-500">À traiter dans Revenus & finances</p>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gris-400">Dépenses fournisseurs suivies</p>
            <p className="mt-1 text-xl font-semibold text-white">{providerSpend ? formatUsd(providerSpend.actual_spent_usd) : '—'}</p>
            <p className="mt-0.5 text-[11px] text-gris-500">{providerSpend ? `Plafond global ${formatUsd(providerSpend.max_usd)} · coûts réels uniquement` : 'Suivi indisponible — aucune estimation affichée'}</p>
          </div>
        </div>
      )}
      {tab === 'overview' && (
      <div className="mb-5"><HelpHint title="Lire ce centre de contrôle">
        <AideFonction
          utilite="Vue générale & KPI pour le pilotage, Revenus & finances pour l’argent encaissé, Coûts & fournisseurs pour les dépenses réelles, Studio et Business Grow pour l’activité de chaque espace, Utilisateurs pour les comptes et les rôles, Contrôle & paramètres pour les seuils, le journal d’audit et la configuration."
          probleme="Sans cette séparation, les montants encaissés, les montants en attente et les estimations se mélangent — et les décisions se prennent sur de mauvais chiffres."
          usage="Commencez par la bande de santé en haut de page, puis ouvrez le domaine concerné dans le menu latéral. Les seuils d’alerte et les plafonds fournisseurs se règlent dans Coûts & fournisseurs ; toute action sensible demande une confirmation et est journalisée."
          limites="Les revenus nets ne sont affichés que lorsque les frais sont réellement connus ; les soldes fournisseurs ne sont jamais simulés — quand une API ne fournit pas l’information, la zone l’indique explicitement."
        />
      </HelpHint></div>
      )}

      {tab === 'studio-catalog' && <CommercialCatalog />}
      {tab === 'studio-pricing' && <StudioPricingRules />}

      {tab === 'overview' && <UniversalCatalogHealth onInspect={()=>setTab('models')} />}
      {tab === 'overview' && overview && (
        <>
          <div className="mb-5 grid gap-2 sm:grid-cols-2 xl:grid-cols-4" aria-label="Accès rapides du centre de contrôle">
            {[
              { id: 'studio-catalog', label: 'Catalogue Studio', detail: 'Modèles publiés et états réels' },
              { id: 'settings-budget', label: 'Budgets & seuils', detail: 'Plafonds fournisseurs et alertes' },
              { id: 'revenues', label: 'Revenus & encaissements', detail: 'Montants réellement payés' },
              { id: 'brand', label: 'Identité de marque', detail: 'Couleurs principales du SaaS' },
            ].map((action) => (
              <button key={action.id} type="button" onClick={() => selectSection(action.id)}
                className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 text-left transition hover:border-brand-300/35 hover:bg-brand-400/[0.06]">
                <span className="block text-sm font-semibold text-white">{action.label}</span>
                <span className="mt-0.5 block text-[11px] text-gris-400">{action.detail}</span>
              </button>
            ))}
          </div>
          <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Revenus encaissés" value={metrics ? money(metrics.revenue.collected_total_minor, metrics.revenue.currency) : '—'} icon={<CreditCard size={19} />} hint={metrics ? `${metrics.revenue.collected_orders} commande(s) payée(s)` : undefined} tone="emerald" />
            <StatCard label="MRR" value={metrics ? money(metrics.mrr.current_minor, metrics.mrr.currency) : '—'} icon={<TrendingUp size={19} />} hint={metrics ? `${metrics.mrr.active_recurring_subscriptions} abonnement(s) récurrent(s)` : undefined} tone="amber" />
            <StatCard label="Période exploitable" value={metrics ? metrics.history.months_of_history : '—'} icon={<Activity size={19} />} hint={metrics ? `depuis ${metrics.history.exploitable_from}` : undefined} tone="cyan" />
            <StatCard label="Vidéos historiques uniquement" value={metrics ? metrics.models.total : '—'} icon={<Video size={19} />} hint="Sous-catalogue conservé, pas le total MuAPI" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Utilisateurs" value={overview.users} icon={<Users size={19} />} />
            <StatCard label="Projets" value={overview.projects} icon={<Shield size={19} />} tone="cyan" />
            <StatCard label="Vidéos réussies" value={overview.jobs_succeeded} icon={<Zap size={19} />} hint={`${overview.jobs_failed} échec(s)`} tone="emerald" />
            <StatCard label="Crédits en circulation" value={overview.credits_available} icon={<Coins size={19} />} hint={`${overview.credits_charged} consommés`} tone="amber" />
          </div>
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <Card><CardHeader title="Tâches par statut" />
              <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3">{Object.entries(overview.jobs_by_status ?? {}).length === 0 ? <p className="col-span-full text-sm text-gris-500">Aucune tâche.</p> : Object.entries(overview.jobs_by_status).map(([k, v]) => (
                <div key={k} className="rounded-xl border border-line bg-white/[0.03] p-3"><Badge status={k}>{statusLabel(k)}</Badge><p className="mt-2 text-xl font-bold text-white">{v}</p></div>
              ))}</div>
            </Card>
            <Card><CardHeader title="Usage du mois" description={`${overview.pending_recharges} recharge(s) en attente · ${overview.assets} fichier(s) stocké(s)`} />
              <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3">{Object.entries(overview.usage_this_month ?? {}).length === 0 ? <p className="col-span-full text-sm text-gris-500">Aucune consommation ce mois.</p> : Object.entries(overview.usage_this_month).map(([k, v]) => (
                <div key={k} className="rounded-xl border border-line bg-white/[0.03] p-3"><p className="text-xs text-gris-500">{k}</p><p className="mt-1 text-xl font-bold text-white">{v}</p></div>
              ))}</div>
            </Card>
          </div>
          <div className="mt-5"><Banner tone="info" title="Demandes de formule">Les demandes de changement de formule apparaissent dans les notifications des administrateurs et se traitent depuis l’onglet Utilisateurs.</Banner></div>
        </>
      )}

      {tab === 'revenues' && (
        metricsError
          ? <Banner tone="danger" title="Métriques indisponibles">{metricsError}</Banner>
          : <RevenueSection metrics={metrics} loading={metricsLoading} months={metricsMonths} onMonths={setMetricsMonths} />
      )}

      {tab === 'kpis' && (
        metricsError
          ? <Banner tone="danger" title="Métriques indisponibles">{metricsError}</Banner>
          : <KpiSection metrics={metrics} loading={metricsLoading} />
      )}

      {tab === 'models' && <ModelsSection />}

      {tab === 'providers' && (<><ProvidersSection metrics={metrics} /><SocialHealthSection /></>)}


      {tab === 'studio-activity' && <StudioActivitySection metrics={metrics} loading={metricsLoading} />}

      {tab === 'growth-activity' && <GrowthActivitySection metrics={metrics} loading={metricsLoading} />}

      {tab === 'users' && (
        <Card><CardHeader title="Utilisateurs & rôles" description="Actions réelles sur les tables Supabase, journalisées." action={<Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher…" className="max-w-xs" />} />
          {filteredUsers.length === 0 ? <EmptyState icon={<Users size={22} />} title="Aucun utilisateur" /> : (
            <div className="table-wrap"><table className="table"><thead><tr><th>Utilisateur</th><th>Formule</th><th>Statut</th><th>Crédits</th><th>Rôle</th><th>Actions</th></tr></thead>
              <tbody>{filteredUsers.map((u) => (
                <tr key={u.id}>
                  <td><p className="font-medium text-white">{u.display_name || u.email.split('@')[0]}</p><p className="text-xs text-gris-500">{u.email}</p><p className="text-[10px] text-gris-600">{formatDate(u.created_at)} · {u.projects} projets · {u.videos} vidéos</p></td>
                  <td><Select value={u.plan_key ?? 'free'} onChange={(e) => void run(`plan-${u.id}`, () => adminSetPlan(u.id, e.target.value), 'Formule modifiée.')} className="w-auto min-w-[110px]">{plans.map((p) => <option key={p.plan_key} value={p.plan_key}>{p.display_name}</option>)}</Select></td>
                  <td><Badge status={u.subscription_status ?? 'active'}>{statusLabel(u.subscription_status)}</Badge></td>
                  <td className="font-semibold text-amber-300">{u.credits}</td>
                  <td><Badge tone={u.roles.includes('admin') ? 'success' : 'neutral'}>{u.roles.includes('admin') ? 'admin' : 'user'}</Badge></td>
                  <td><div className="flex flex-wrap gap-1">
                    <Button size="sm" variant="outline" icon={<Coins size={12} />} onClick={() => setCreditsModal(u)}>Crédits</Button>
                    {!u.roles.includes('admin') && (
                      <Button size="sm" variant="outline" icon={<Brain size={12} />} onClick={() => setBusinessGrowModal(u)} title="Attribution manuelle d’une formule SORAHNEX Grow (journalisée)">SORAHNEX Grow</Button>
                    )}
                    <Button size="sm" variant="ghost" loading={busy === `role-${u.id}`} onClick={() => void run(`role-${u.id}`, () => adminSetRole(u.id, u.roles.includes('admin') ? 'user' : 'admin'), 'Rôle modifié.')}>{u.roles.includes('admin') ? 'Retirer admin' : 'Promouvoir'}</Button>
                    <Button size="sm" variant="ghost" loading={busy === `status-${u.id}`} onClick={() => void run(`status-${u.id}`, () => adminSetAccountStatus(u.id, u.subscription_status === 'suspended' ? 'active' : 'suspended'), 'Statut modifié.')}>{u.subscription_status === 'suspended' ? 'Réactiver' : 'Suspendre'}</Button>
                  </div></td>
                </tr>
              ))}</tbody></table></div>
          )}
        </Card>
      )}

      {tab === 'recharges' && (
        <>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card><CardHeader title="Commandes de recharge" description="Confirmer crédite réellement le portefeuille de l’utilisateur." />
              {recharges.length === 0 ? <EmptyState icon={<CreditCard size={22} />} title="Aucune commande" /> : (
                <div className="divide-y divide-white/[0.06]">{recharges.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <div><p className="text-sm font-semibold text-white">{formatMoney(r.amount_minor, r.currency)} → {r.credits_to_grant} crédits</p><p className="text-[11px] text-gris-500">{formatDate(r.created_at, true)} · {r.country_code} · {r.provider}</p></div>
                    <div className="flex items-center gap-2"><Badge status={r.status}>{statusLabel(r.status)}</Badge>
                      {/* Une commande SasPay n'est jamais validée à la main : seule une vérification SasPay la règle. */}
                      {r.provider === 'saspay' && ['pending', 'processing'].includes(r.status) && <span className="text-[11px] text-gris-500">Vérification SasPay</span>}
                      {r.provider !== 'saspay' && ['pending', 'processing'].includes(r.status) && <Button size="sm" variant="outline" loading={busy === `confirm-${r.id}`} onClick={() => void run(`confirm-${r.id}`, () => adminConfirmRecharge(r.id, `Manuel ${new Date().toISOString()}`), 'Recharge confirmée.')}>Confirmer</Button>}
                    </div>
                  </div>
                ))}</div>
              )}
            </Card>
            <Card><CardHeader title="Créer un code promotionnel" />
              <form onSubmit={(e) => void onPromo(e)} className="space-y-4 p-5">
                <Input label="Code" value={promoCode} onChange={(e) => setPromoCode(e.target.value.toUpperCase())} placeholder="NOUVEAU2026" />
                <div className="grid grid-cols-2 gap-3"><Input label="Crédits offerts" type="number" min={1} max={10000} value={promoCredits} onChange={(e) => setPromoCredits(Number(e.target.value))} /><Input label="Utilisations max" type="number" min={1} max={100000} value={promoMax} onChange={(e) => setPromoMax(Number(e.target.value))} /></div>
                <Button type="submit" loading={busy === 'promo'} icon={<Zap size={15} />}>Créer le code</Button>
              </form>
            </Card>
          </div>
        </>
      )}

      {tab === 'saspay' && <SasPayPanel />}

      {tab === 'services' && (
        <Card><CardHeader title="Catalogue des services" description="Coût en crédits et disponibilité de chaque opération." />
          <div className="table-wrap"><table className="table"><thead><tr><th>Service</th><th>Coût</th><th>Statut</th><th>Action</th></tr></thead>
            <tbody>{services.map((s) => <tr key={s.service_key}><td><p className="font-medium text-white">{s.display_name}</p><p className="text-[11px] text-gris-500">{s.service_key} · {truncate(s.description, 80)}</p></td><td>{s.credits_cost} crédits</td><td><Badge tone={s.active ? 'success' : 'danger'}>{s.active ? 'Actif' : 'Inactif'}</Badge></td><td><Button size="sm" variant="outline" onClick={() => { setEditingService(s); setServiceCost(s.credits_cost); setServiceActive(s.active); }}>Modifier</Button></td></tr>)}</tbody></table></div>
        </Card>
      )}

      {tab === 'video-pricing' && (
        <div className="space-y-5">
          <Card>
            <CardHeader title="Tarification interne — SORAHNEX Studio" description="Les coûts fournisseur et les conversions restent visibles uniquement dans cette console." />
            <form onSubmit={(e) => void onVideoPricing(e)} className="space-y-4 p-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <Input label="Taux USD → FCFA (XOF)" hint="Conversion des coûts fournisseur libellés en USD." type="number" min="0.0001" step="0.0001" required
                  value={videoPricing.usdToXof} onChange={(e) => setVideoPricing((v) => ({ ...v, usdToXof: e.target.value }))} />
                <Input label="Valeur d’un crédit (FCFA)" hint="Prix d’un crédit Studio dans la grille affichée aux clients." type="number" min="0.0001" step="0.0001" required
                  value={videoPricing.creditValueXof} onChange={(e) => setVideoPricing((v) => ({ ...v, creditValueXof: e.target.value }))} />
                <Input label="Majoration (%)" hint="Marge appliquée sur le coût fournisseur, en pourcent." type="number" min="0" max="10000" step="0.01" required
                  value={videoPricing.markupPercent} onChange={(e) => setVideoPricing((v) => ({ ...v, markupPercent: e.target.value }))} />
                <Input label="Coût additionnel par génération (USD)" hint="Frais fixes ajoutés à chaque génération, en USD." type="number" min="0" step="0.000001" required
                  value={videoPricing.additionalCostUsd} onChange={(e) => setVideoPricing((v) => ({ ...v, additionalCostUsd: e.target.value }))} />
              </div>
              <label className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm">
                <input type="checkbox" className="mt-1 accent-brand-400" checked={videoPricing.enabled}
                  onChange={(e) => setVideoPricing((v) => ({ ...v, enabled: e.target.checked }))} />
                <span><span className="font-semibold text-white">Publier les tarifs et autoriser les nouvelles générations</span>
                  <span className="mt-1 block text-xs text-gris-400">Désactivé par défaut. L’activation exige une vérification récente du catalogue réel.</span></span>
              </label>
              {!videoPricing.enabled && <Banner tone="warning" title="Tarification non publiée">Les devis et réservations vidéo restent bloqués tant que la configuration n’est pas validée et activée ici.</Banner>}
              <Button type="submit" loading={busy === 'video-pricing'} icon={<Coins size={15} />}>Enregistrer la tarification</Button>
            </form>
          </Card>

          <Card>
            <CardHeader title="Catalogue réel et vérification" description="Les coûts, identifiants techniques et états du compte sont réservés aux administrateurs."
              action={<Button size="sm" variant="outline" loading={videoCatalogLoading} icon={<RefreshCw size={13} />} onClick={() => void refreshVideoCatalog()}>Vérifier maintenant</Button>} />
            {videoCatalogError && <div className="px-5 pb-3"><Banner tone="danger" title="Vérification impossible">{videoCatalogError}</Banner></div>}
            {!videoCatalog && !videoCatalogError && <div className="px-5 pb-5"><EmptyState icon={<Video size={22} />} title="Catalogue non vérifié" description="Lancez une vérification réelle avant d’activer de nouveaux tarifs." /></div>}
            {videoCatalog && (
              <>
                <div className="grid gap-3 px-5 pb-4 sm:grid-cols-3">
                  <div className="rounded-xl border border-line bg-white/[0.03] p-3"><p className="text-xs text-gris-500">Accès validé</p><p className="mt-1 font-semibold text-white">{videoCatalog.catalog.account.key_valid ? 'Oui' : 'Non'}</p></div>
                  <div className="rounded-xl border border-line bg-white/[0.03] p-3"><p className="text-xs text-gris-500">Modèles observés</p><p className="mt-1 font-semibold text-white">{videoCatalog.catalog.detected_video}</p></div>
                  <div className="rounded-xl border border-line bg-white/[0.03] p-3"><p className="text-xs text-gris-500">Dernière vérification</p><p className="mt-1 font-semibold text-white">{formatDate(videoCatalog.catalog.fetched_at, true)}</p></div>
                </div>
                {videoCatalog.catalog.error && <div className="px-5 pb-4"><Banner tone="warning" title="Catalogue partiellement vérifié">{videoCatalog.catalog.error}</Banner></div>}
                <div className="table-wrap"><table className="table"><thead><tr><th>Modèle interne</th><th>Identifiant</th><th>Coût réel communiqué</th><th>Statut</th><th>Synchronisé</th></tr></thead>
                  <tbody>{videoCatalog.models.map((model) => <tr key={model.model_id}>
                    <td><p className="font-medium text-white">{model.display_name}</p><p className="text-[11px] text-gris-500">{model.category}</p></td>
                    <td className="font-mono text-[11px]">{model.model_id}</td>
                    <td>{model.cost_usd === null || model.cost_usd === undefined ? 'Non communiqué' : `${model.cost_usd} ${model.cost_currency ?? 'USD'}`}</td>
                    <td><Badge tone={model.reelora_status === 'active' ? 'success' : 'warning'}>{model.reelora_status ?? 'non vérifié'}</Badge></td>
                    <td className="text-xs text-gris-500">{model.synced_at ? formatDate(model.synced_at, true) : 'Jamais'}</td>
                  </tr>)}</tbody></table></div>
              </>
            )}
          </Card>

          <StudioModelCredits />

          <Card>
            <CardHeader title="Historique de tarification" description="Chaque changement conserve les valeurs précédentes et nouvelles." />
            {logs.filter((log) => log.action === 'set_video_pricing').length === 0
              ? <div className="p-5"><EmptyState icon={<FileClock size={22} />} title="Aucun changement enregistré" /></div>
              : <div className="divide-y divide-white/[0.06]">{logs.filter((log) => log.action === 'set_video_pricing').map((log) => (
                <div key={log.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3">
                  <div><p className="text-sm font-medium text-white">{log.details.enabled === true ? 'Tarification activée' : 'Configuration modifiée'}</p>
                    <p className="mt-1 font-mono text-[11px] text-gris-500">{JSON.stringify(log.details)}</p></div>
                  <p className="text-xs text-gris-500">{formatDate(log.created_at, true)}</p>
                </div>
              ))}</div>}
          </Card>
        </div>
      )}

      {tab === 'plans' && <PlansManager />}

      {tab === 'credit-packs' && <CreditPacksManager />}

      {tab === 'brand' && (
        <BrandSettingsPanel initial={brand} history={brandHistory} busy={busy === 'brand'} onSave={(next) => void onSaveBrand(next)} />
      )}

      {tab === 'settings' && (
        <div className="space-y-5">
          <Tabs active={settingsSection} onChange={setSettingsSection} tabs={[
            { id: 'provider-budget', label: 'Budget et fournisseurs IA', icon: <Coins size={14} /> },
            { id: 'general', label: 'Paramètres généraux', icon: <Settings2 size={14} /> },
          ]} />
          {settingsSection === 'provider-budget'
            ? <div className="space-y-5">
              <ProviderBalanceCard
                balance={providerBalance}
                summary={providerSpend}
                loading={providerBalanceBusy}
                error={providerBalanceError}
                onRefresh={() => void onRefreshProviderBalance()}
              />
              <ProviderBudgetSettings
                summary={providerSpend}
                error={providerSpendError}
                capDraft={providerSpendCapDraft}
                busy={busy === 'provider-spend'}
                onCapDraftChange={setProviderSpendCapDraft}
                onSave={(event) => void onSaveProviderSpendCap(event)}
                onEnable={() => void onEnableProviderSpend()}
                onDisable={() => void onDisableProviderSpend()}
                onSavePolicy={onSaveProviderSpendPolicy}
                onAckAlert={onAckProviderSpendAlert}
              />
            </div>
            : <Card><CardHeader title="Paramètres de la plateforme" description="Valeurs JSON réellement utilisées par le backend." />
              {genericSettings.length === 0 ? <EmptyState icon={<Settings2 size={22} />} title="Aucun paramètre" /> : (
                <div className="divide-y divide-white/[0.06]">{genericSettings.map((s) => (
                  <div key={s.setting_key} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1"><p className="text-sm font-medium text-white">{s.setting_key}</p><p className="truncate font-mono text-[11px] text-gris-500">{JSON.stringify(s.setting_value)}</p></div>
                    <Button size="sm" variant="outline" onClick={() => { setEditingSetting(s); setSettingValue(JSON.stringify(s.setting_value, null, 2)); }}>Modifier</Button>
                  </div>
                ))}</div>
              )}
            </Card>}
        </div>
      )}

      {tab === 'admin-password' && <AdminPasswordSection />}

      {tab === 'audit' && (
        <Card><CardHeader title="Journal d’audit" description="100 dernières actions administratives et remboursements de quota." />
          {logs.length === 0 ? <EmptyState icon={<FileClock size={22} />} title="Aucune entrée" /> : (
            <div className="table-wrap"><table className="table"><thead><tr><th>Date</th><th>Action</th><th>Cible</th><th>Détails</th></tr></thead>
              <tbody>{logs.map((l) => <tr key={l.id}><td className="whitespace-nowrap text-xs">{formatDate(l.created_at, true)}</td><td><Badge tone="info">{l.action}</Badge></td><td className="text-xs">{l.target_type ?? '—'} {l.target_id ? truncate(l.target_id, 12) : ''}</td><td className="max-w-xs truncate font-mono text-[11px] text-gris-500">{JSON.stringify(l.details)}</td></tr>)}</tbody></table></div>
          )}
        </Card>
      )}

      <CreditManager
        user={creditsModal ? { id: creditsModal.id, email: creditsModal.email } : null}
        onClose={() => setCreditsModal(null)}
        onApplied={() => { void load(); }}
      />

      <BusinessGrowSubscriptionManager
        user={businessGrowModal ? { id: businessGrowModal.id, email: businessGrowModal.email } : null}
        onClose={() => setBusinessGrowModal(null)}
        onApplied={() => { void load(); }}
      />

      <Modal open={Boolean(editingService)} onClose={() => setEditingService(null)} title="Modifier le service" description={editingService?.display_name}
        footer={<><Button variant="ghost" onClick={() => setEditingService(null)}>Annuler</Button><Button type="submit" form="service-form" loading={busy === 'service'}>Enregistrer</Button></>}>
        <form id="service-form" onSubmit={(e) => void onService(e)} className="space-y-4">
          <Input label="Coût en crédits" hint="Crédits débités au client à chaque utilisation de ce service." type="number" min={0} max={100000} value={serviceCost} onChange={(e) => setServiceCost(Number(e.target.value))} />
          <Select label="Disponibilité" value={serviceActive ? 'active' : 'inactive'} onChange={(e) => setServiceActive(e.target.value === 'active')}><option value="active">Actif</option><option value="inactive">Inactif</option></Select>
        </form>
      </Modal>

      <Modal open={Boolean(editingSetting)} onClose={() => setEditingSetting(null)} title="Modifier le paramètre" description={editingSetting?.setting_key}
        footer={<><Button variant="ghost" onClick={() => setEditingSetting(null)}>Annuler</Button><Button type="submit" form="setting-form" loading={busy === 'setting'}>Enregistrer</Button></>}>
        <form id="setting-form" onSubmit={(e) => void onSetting(e)} className="space-y-4">
          <label className="field"><span className="field-label">Valeur JSON</span><AutoTextarea value={settingValue} onChange={(e) => setSettingValue(e.target.value)} minRows={7} maxRows={18} className="input min-h-[180px] font-mono text-base leading-relaxed sm:text-xs" /></label>
        </form>
      </Modal>
    </AdminShell>
  );
}
