import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { History, Pencil, Plus, Power, RefreshCw, Tag } from 'lucide-react';
import { AutoTextarea, Badge, Banner, Button, Card, CardHeader, EmptyState, Input, LoadingState, Modal } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { asAppError } from '../../lib/errors';
import { formatDate, formatMoney } from '../../lib/format';
import {
  adminCreatePlan, adminListAuditLogs, adminListPlans, adminSetPlanActive, adminUpdatePlan,
  type AdminPlan,
} from '../../lib/api';
import { AideFonction } from '../../components/HelpHint';

/**
 * Gestion des formules Business Grow — reliée aux RPC admin validées et
 * journalisées (`reelora_admin_create_plan`, `reelora_admin_update_plan`,
 * `reelora_admin_set_plan_active`). Le prix lu par l'affichage et par le
 * système de paiement est celui de la même table `reelora_plans` : les deux
 * restent synchronisés. Une formule désactivée disparaît des offres ; la
 * désactivation est refusée côté serveur tant que des abonnements actifs
 * l'utilisent.
 */
interface PlanForm {
  plan_key: string;
  display_name: string;
  tagline: string;
  priceXof: string;
  monthly_credits: string;
  max_projects: string;
  max_scripts_per_month: string;
  max_prompts_per_month: string;
  max_videos_per_month: string;
  max_avatars: string;
  sort_order: string;
  featuresText: string;
}

const EMPTY_FORM: PlanForm = {
  plan_key: '', display_name: '', tagline: '', priceXof: '0', monthly_credits: '0',
  max_projects: '10', max_scripts_per_month: '50', max_prompts_per_month: '50',
  max_videos_per_month: '10', max_avatars: '2', sort_order: '10', featuresText: '',
};

function toForm(plan: AdminPlan): PlanForm {
  return {
    plan_key: plan.plan_key,
    display_name: plan.display_name,
    tagline: plan.tagline ?? '',
    priceXof: String(plan.monthly_price_minor / 100),
    monthly_credits: String(plan.monthly_credits),
    max_projects: String(plan.max_projects),
    max_scripts_per_month: String(plan.max_scripts_per_month),
    max_prompts_per_month: String(plan.max_prompts_per_month),
    max_videos_per_month: String(plan.max_videos_per_month),
    max_avatars: String(plan.max_avatars),
    sort_order: String(plan.sort_order ?? 10),
    featuresText: (plan.features ?? []).join('\n'),
  };
}

function parseNonNegativeInt(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isSafeInteger(n) ? n : null;
}

const ACTION_LABELS: Record<string, string> = {
  create_plan: 'Création',
  update_plan: 'Modification',
  activate_plan: 'Activation',
  deactivate_plan: 'Désactivation',
};

function friendlyError(error: unknown): string {
  const message = asAppError(error).message;
  const known: Array<[string, string]> = [
    ['plan_has_active_subscriptions', 'Désactivation refusée : des abonnements actifs utilisent encore cette formule. Migrez-les d’abord.'],
    ['plan_key_exists', 'Cette clé de formule existe déjà. Choisissez-en une autre.'],
    ['plan_key_immutable', 'La clé d’une formule ne peut pas être modifiée.'],
    ['use_activation_rpc', 'L’activation se fait via le bouton Activer/Désactiver.'],
    ['currency_not_supported', 'Seule la devise XOF est acceptée par le système de paiement.'],
    ['invalid_', 'Une valeur du formulaire est invalide (contrôle serveur). Vérifiez les montants et les limites : nombres entiers positifs.'],
    ['plan_not_found', 'Formule introuvable. Actualisez la liste.'],
  ];
  for (const [code, label] of known) if (message.includes(code)) return label;
  return message;
}

export function PlansManager() {
  const toast = useToast();
  const [plans, setPlans] = useState<AdminPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<AdminPlan | 'new' | null>(null);
  const [form, setForm] = useState<PlanForm>(EMPTY_FORM);
  const [historyPlan, setHistoryPlan] = useState<AdminPlan | null>(null);
  const [historyLogs, setHistoryLogs] = useState<Array<{ id: string; action: string; details: unknown; created_at: string }>>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setPlans(await adminListPlans()); }
    catch (err) { setError(friendlyError(err)); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const openCreate = () => { setForm({ ...EMPTY_FORM, sort_order: String((plans.length + 1) * 10) }); setEditing('new'); };
  const openEdit = (plan: AdminPlan) => { setForm(toForm(plan)); setEditing(plan); };

  const setField = (key: keyof PlanForm) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const isCreate = editing === 'new';
    const priceXof = Number(form.priceXof.replace(',', '.'));
    const ints = {
      monthly_credits: parseNonNegativeInt(form.monthly_credits),
      max_projects: parseNonNegativeInt(form.max_projects),
      max_scripts_per_month: parseNonNegativeInt(form.max_scripts_per_month),
      max_prompts_per_month: parseNonNegativeInt(form.max_prompts_per_month),
      max_videos_per_month: parseNonNegativeInt(form.max_videos_per_month),
      max_avatars: parseNonNegativeInt(form.max_avatars),
      sort_order: parseNonNegativeInt(form.sort_order),
    };
    if (!Number.isFinite(priceXof) || priceXof < 0 || Object.values(ints).some((v) => v === null || !Number.isFinite(v))) {
      toast.warning('Vérifiez les montants : prix et limites doivent être des nombres entiers positifs ou nuls.');
      return;
    }
    if (!form.display_name.trim()) { toast.warning('Le nom de la formule est requis.'); return; }
    if (isCreate && !/^[a-z][a-z0-9_]{1,39}$/.test(form.plan_key.trim())) {
      toast.warning('La clé doit commencer par une lettre minuscule et ne contenir que lettres minuscules, chiffres et tirets bas (2 à 40 caractères).');
      return;
    }
    const payload = {
      display_name: form.display_name.trim(),
      tagline: form.tagline.trim(),
      monthly_price_minor: Math.round(priceXof * 100),
      currency: 'XOF',
      monthly_credits: ints.monthly_credits as number,
      max_projects: ints.max_projects as number,
      max_scripts_per_month: ints.max_scripts_per_month as number,
      max_prompts_per_month: ints.max_prompts_per_month as number,
      max_videos_per_month: ints.max_videos_per_month as number,
      max_avatars: ints.max_avatars as number,
      features: form.featuresText.split('\n').map((l) => l.trim()).filter(Boolean),
      sort_order: ints.sort_order as number,
    };

    if (!isCreate && editing && typeof editing !== 'string') {
      const oldPrice = editing.monthly_price_minor;
      if (oldPrice !== payload.monthly_price_minor
        && !window.confirm(`Changer le prix de « ${editing.display_name} » de ${formatMoney(oldPrice, editing.currency)} à ${formatMoney(payload.monthly_price_minor, 'XOF')} par mois ?\n\nLe nouveau prix s’applique aux nouvelles souscriptions. Les abonnements existants conservent leur formule ; leur facturation suit les règles du système de paiement.`)) return;
    }
    if (isCreate
      && !window.confirm(`Créer la formule « ${payload.display_name} » (clé ${form.plan_key.trim()}) à ${formatMoney(payload.monthly_price_minor, 'XOF')} par mois ?\n\nElle sera créée inactive : activez-la ensuite seulement quand elle est prête à être commercialisée.`)) return;

    setBusy('save');
    try {
      if (isCreate) {
        await adminCreatePlan({ plan_key: form.plan_key.trim(), ...payload });
        toast.success('Formule créée (inactive). Activez-la quand elle est prête.');
      } else if (editing && typeof editing !== 'string') {
        await adminUpdatePlan(editing.plan_key, payload);
        toast.success('Formule mise à jour.');
      }
      setEditing(null);
      await load();
    } catch (err) { toast.error(friendlyError(err)); }
    finally { setBusy(null); }
  };

  const onToggleActive = async (plan: AdminPlan) => {
    const target = !plan.active;
    const message = target
      ? `Activer la formule « ${plan.display_name} » (${formatMoney(plan.monthly_price_minor, plan.currency)}/mois) ?\n\nElle deviendra visible dans les offres et souscriptible.`
      : `Désactiver la formule « ${plan.display_name} » ?\n\nElle ne sera plus proposée aux nouveaux abonnements${plan.active_subscriptions > 0 ? `. Attention : ${plan.active_subscriptions} abonnement(s) actif(s) l’utilisent — le serveur refusera si c’est le cas.` : '.'}`;
    if (!window.confirm(message)) return;
    setBusy(`toggle-${plan.plan_key}`);
    try {
      await adminSetPlanActive(plan.plan_key, target);
      toast.success(target ? 'Formule activée.' : 'Formule désactivée.');
      await load();
    } catch (err) { toast.error(friendlyError(err)); }
    finally { setBusy(null); }
  };

  const openHistory = async (plan: AdminPlan) => {
    setHistoryPlan(plan);
    setHistoryLoading(true);
    try {
      const logs = await adminListAuditLogs();
      setHistoryLogs(logs.filter((l) => l.target_type === 'plan' && l.target_id === plan.plan_key));
    } catch (err) { toast.error(friendlyError(err)); setHistoryLogs([]); }
    finally { setHistoryLoading(false); }
  };

  if (loading && plans.length === 0) return <LoadingState label="Chargement des formules…" />;
  if (error && plans.length === 0) {
    return <Banner tone="danger" title="Formules indisponibles">{error}<div className="mt-3"><Button size="sm" variant="outline" onClick={() => void load()}>Réessayer</Button></div></Banner>;
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Formules Business Grow"
          description="Prix, limites et avantages lus par l'affichage et le paiement depuis cette même table : modifier ici met à jour les deux côtés. Toute modification est confirmée et journalisée."
          action={(
            <div className="flex items-center gap-2">
              <Button size="sm" variant="ghost" icon={<RefreshCw size={13} />} loading={loading} onClick={() => void load()}>Actualiser</Button>
              <Button size="sm" icon={<Plus size={14} />} onClick={openCreate}>Nouvelle formule</Button>
            </div>
          )}
        />
        {error && <div className="px-5 pb-3"><Banner tone="danger" title="Lecture incomplète">{error}</Banner></div>}
        {plans.length === 0 ? (
          <EmptyState icon={<Tag size={22} />} title="Aucune formule" description="Créez une première formule Business Grow." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Formule</th><th>Prix mensuel</th><th>Limites principales</th><th>Abonnements actifs</th><th>Statut</th><th>Actions</th></tr></thead>
              <tbody>
                {plans.map((plan) => (
                  <tr key={plan.plan_key}>
                    <td>
                      <p className="font-medium text-white">{plan.display_name}</p>
                      <p className="text-[11px] text-gris-500">{plan.plan_key}{plan.tagline ? ` · ${plan.tagline}` : ''}</p>
                    </td>
                    <td className="whitespace-nowrap font-semibold text-white">{formatMoney(plan.monthly_price_minor, plan.currency)}<span className="text-gris-500 font-normal"> /mois</span></td>
                    <td className="text-xs text-gris-400">
                      {plan.monthly_credits} crédits · {plan.max_projects} projets · {plan.max_videos_per_month} vidéos/mois · {plan.max_avatars} avatars
                      <span className="block text-[11px] text-gris-600">{(plan.features ?? []).length} avantage(s) listé(s)</span>
                    </td>
                    <td>{plan.active_subscriptions}</td>
                    <td><Badge tone={plan.active ? 'success' : 'warning'}>{plan.active ? 'Active' : 'Inactive'}</Badge></td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        <Button size="sm" variant="outline" icon={<Pencil size={12} />} onClick={() => openEdit(plan)}>Modifier</Button>
                        <Button size="sm" variant="outline" icon={<History size={12} />} onClick={() => void openHistory(plan)}>Historique</Button>
                        <Button size="sm" variant={plan.active ? 'ghost' : 'outline'} icon={<Power size={12} />} loading={busy === `toggle-${plan.plan_key}`} onClick={() => void onToggleActive(plan)}>
                          {plan.active ? 'Désactiver' : 'Activer'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="border-t border-white/[0.06] p-5">
          <AideFonction
            utilite="Créer et ajuster les formules vendues aux entreprises sur Business Grow : prix mensuel, crédits inclus, limites d’usage et liste d’avantages affichée."
            probleme="Sans ce pilotage, un changement de prix imposait une modification de code, avec le risque d’un écart entre le prix affiché et le prix facturé."
            usage="Créez la formule (elle naît inactive), ajustez prix et limites, puis activez-la quand elle est prête. Les modifications de prix demandent confirmation et sont journalisées avec les anciennes valeurs ; la désactivation est refusée tant que des abonnements actifs utilisent la formule."
            limites="Le prix est lu en direct par le système de paiement : un changement s’applique aux nouvelles souscriptions. La devise est fixée à XOF, celle du paiement actuel."
          />
        </div>
      </Card>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Créer une formule' : `Modifier « ${(editing as AdminPlan)?.display_name ?? ''} »`}
        description="Validation et journalisation côté serveur à chaque enregistrement."
        footer={<>
          <Button type="button" variant="ghost" onClick={() => setEditing(null)}>Annuler</Button>
          <Button type="submit" form="plan-form" loading={busy === 'save'}>{editing === 'new' ? 'Créer la formule' : 'Enregistrer'}</Button>
        </>}
      >
        <form id="plan-form" onSubmit={(e) => void onSubmit(e)} className="space-y-4">
          {editing === 'new' && (
            <Input label="Clé de la formule" hint="Identifiant serveur : minuscules, chiffres et underscores (ex. business_plus)." value={form.plan_key} onChange={(e) => setField('plan_key')(e.target.value.toLowerCase())} placeholder="business_plus" required />
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Nom affiché" value={form.display_name} onChange={(e) => setField('display_name')(e.target.value)} placeholder="Business Plus" required />
            <Input label="Prix mensuel (FCFA)" hint="Prix mensuel affiché aux clients, en FCFA." type="number" min="0" step="1" value={form.priceXof} onChange={(e) => setField('priceXof')(e.target.value)} required />
          </div>
          <Input label="Accroche commerciale (optionnel)" value={form.tagline} onChange={(e) => setField('tagline')(e.target.value)} placeholder="Pour les équipes qui vendent chaque jour" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Crédits inclus / mois" hint="Crédits ajoutés chaque mois aux abonnés de cette formule." type="number" min="0" value={form.monthly_credits} onChange={(e) => setField('monthly_credits')(e.target.value)} />
            <Input label="Projets maximum" type="number" min="0" value={form.max_projects} onChange={(e) => setField('max_projects')(e.target.value)} />
            <Input label="Scripts / mois" type="number" min="0" value={form.max_scripts_per_month} onChange={(e) => setField('max_scripts_per_month')(e.target.value)} />
            <Input label="Prompts / mois" type="number" min="0" value={form.max_prompts_per_month} onChange={(e) => setField('max_prompts_per_month')(e.target.value)} />
            <Input label="Vidéos / mois" type="number" min="0" value={form.max_videos_per_month} onChange={(e) => setField('max_videos_per_month')(e.target.value)} />
            <Input label="Avatars maximum" type="number" min="0" value={form.max_avatars} onChange={(e) => setField('max_avatars')(e.target.value)} />
          </div>
          <Input label="Ordre d’affichage" type="number" min="0" value={form.sort_order} onChange={(e) => setField('sort_order')(e.target.value)} />
          <label className="field">
            <span className="field-label">Avantages affichés (un par ligne)</span>
            <AutoTextarea className="input min-h-[140px]" minRows={5} value={form.featuresText} onChange={(e) => setField('featuresText')(e.target.value)} placeholder={'Agent IA complet\nCentre de pilotage\nSupport prioritaire'} />
            <span className="field-hint">30 lignes maximum, chacune fait foi côté serveur.</span>
          </label>
          {editing === 'new' && <p className="text-[11px] leading-relaxed text-gris-500">La formule sera créée <strong className="text-gris-300">inactive</strong> : elle ne sera ni affichée ni souscriptible tant que vous ne l’activez pas depuis la liste.</p>}
        </form>
      </Modal>

      <Modal
        open={Boolean(historyPlan)}
        onClose={() => setHistoryPlan(null)}
        title={`Historique — ${historyPlan?.display_name ?? ''}`}
        description="Modifications journalisées côté serveur (prix avant/après inclus)."
      >
        {historyLoading ? <LoadingState label="Chargement de l’historique…" /> : historyLogs.length === 0 ? (
          <p className="text-sm text-gris-400">Aucune modification journalisée pour cette formule.</p>
        ) : (
          <div className="max-h-[50vh] space-y-2 overflow-y-auto pr-1">
            {historyLogs.map((log) => {
              const details = (log.details ?? {}) as { before?: { monthly_price_minor?: number; currency?: string }; after?: { monthly_price_minor?: number; currency?: string } };
              return (
                <div key={log.id} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge tone="info">{ACTION_LABELS[log.action] ?? log.action}</Badge>
                    <span className="text-[11px] text-gris-500">{formatDate(log.created_at, true)}</span>
                  </div>
                  {details.before?.monthly_price_minor !== undefined && details.after?.monthly_price_minor !== undefined && (
                    <p className="mt-2 text-xs text-gris-300">
                      Prix : {formatMoney(details.before.monthly_price_minor, details.before.currency ?? 'XOF')} → {formatMoney(details.after.monthly_price_minor, details.after.currency ?? 'XOF')}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Modal>
    </div>
  );
}
