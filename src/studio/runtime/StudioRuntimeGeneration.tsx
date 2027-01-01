/**
 * SORAHNEX Studio — écran de génération du moteur unique `studio-runtime`.
 *
 * Ceinture de sécurité volontaire : l'écran n'affiche un bouton de génération
 * que si le SERVEUR déclare le modèle opérationnel (`operational`) et que le
 * devis réel a été obtenu. Aucun prix n'est calculé côté navigateur, aucune
 * activation n'est décidée ici.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, ImagePlus, RefreshCw, ShieldAlert, Sparkles, XCircle } from 'lucide-react';
import { AutoTextarea, Banner, Button, Card, CardHeader, EmptyState, ErrorState, LoadingState, ProgressBar } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { asAppError } from '../../lib/errors';
import LibraryPicker from './LibraryPicker';
import {
  isTerminalRuntimeStatus, listRuntimeJobs, loadRuntimeModels, newRuntimeRequestKey,
  readRuntimeJob, readRuntimeQuotas, requestRuntimeQuote, runtimeOutputUrl, runtimeOutputsOf,
  startRuntimeJob, uploadRuntimeInput,
  type RuntimeOutput, type UniversalStudioJob, type UniversalStudioModel, type UniversalStudioQuote,
} from './client';
import {
  humanFieldLabel, runtimeInitialValues, runtimeInputSchema, runtimeMissing, runtimeNumberBounds,
  runtimeParams, type RuntimeField, type RuntimeValues,
} from './schema';

const TIER_LABELS: Record<string, string> = { economy: 'Économique', standard: 'Standard', premium: 'Premium' };
const BLOCKER_LABELS: Record<string, string> = {
  PROVIDER_UNAVAILABLE: 'Modèle retiré ou indisponible chez le fournisseur.',
  ACCESS_UNCONFIRMED: 'Accès au modèle non confirmé pour ce compte fournisseur.',
  ENDPOINT_UNVERIFIED: 'Point d’entrée du fournisseur non vérifié.',
  SCHEMA_UNSUPPORTED: 'Paramètres du modèle non exploitables.',
  RESPONSE_CONTRACT_UNSUPPORTED: 'Schéma de sortie vide ou non exploitable : activation impossible.',
  OUTPUT_FORMAT_UNSUPPORTED: 'Format de sortie non pris en charge par le Studio.',
  UNSAFE_PARAMETER: 'Le modèle expose un paramètre refusé pour raisons de sécurité.',
  PRICING_REQUIRED: 'Tarif non publié : ce modèle n’est pas facturable.',
  QUOTA_POLICY_PENDING: 'Famille de quota en attente d’arbitrage.',
  QUOTA_POLICY_MISSING: 'Aucune politique de quota approuvée pour cette famille.',
  ESTIMATE_ENDPOINT_UNVERIFIED: 'Devis fournisseur non vérifié.',
  ADAPTER_UNVERIFIED: 'Adaptateur de résultat non vérifié.',
  PAID_VALIDATION_PENDING: 'Test réel réussi requis avant publication et devis.',
  ADMIN_DISABLED: 'Modèle désactivé par l’administration.',
  RUNTIME_DISABLED: 'Exécution Studio fermée (limites globales).',
  PLAN_UNAVAILABLE: 'Modèle non inclus dans votre offre.',
};

const STATUS_LABELS: Record<string, string> = {
  queued: 'En file',
  submitting: 'Envoi au fournisseur',
  processing: 'Génération en cours',
  uncertain: 'Vérification en cours',
  succeeded: 'Terminé',
  failed: 'Échec',
  cancelled: 'Annulé',
  canceled: 'Annulé',
  expired: 'Expiré',
};

function creditLabel(credits: number | null): string {
  if (credits === null) return 'tarif au devis';
  return `${credits} crédit${credits > 1 ? 's' : ''}`;
}

function fieldAccept(field: RuntimeField): string {
  if (field.media === 'image') return 'image/png,image/jpeg,image/webp,image/gif';
  if (field.media === 'video') return 'video/mp4,video/webm';
  if (field.media === 'audio') return 'audio/mpeg,audio/wav,audio/ogg';
  return 'image/*,video/*,audio/*,.zip';
}

function FieldControl({ field, value, workspaceId, disabled, onChange, onPickLibrary }: {
  field: RuntimeField;
  value: string | number | boolean | string[] | undefined;
  workspaceId: string | null;
  disabled: boolean;
  onChange: (key: string, value: string | number | boolean | string[]) => void;
  onPickLibrary: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const upload = useCallback(async (files: FileList | null) => {
    if (!files?.length || !workspaceId) return;
    setBusy(true); setError('');
    try {
      const paths: string[] = [];
      for (const file of Array.from(files).slice(0, 8)) paths.push(await uploadRuntimeInput(workspaceId, file));
      if (field.multiple) {
        const current = Array.isArray(value) ? value : [];
        onChange(field.key, [...current, ...paths].slice(0, 8));
      } else {
        onChange(field.key, paths[0]);
      }
    } catch (e) {
      setError(asAppError(e).message);
    } finally {
      setBusy(false);
    }
  }, [field.key, field.multiple, onChange, value, workspaceId]);

  if (field.media) {
    const paths = field.multiple ? (Array.isArray(value) ? value : []) : (typeof value === 'string' && value ? [value] : []);
    return (
      <div className="space-y-2" data-testid={`runtime-field-${field.key}`}>
        <div className="flex items-center justify-between gap-2">
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-white/45">
            {field.label}{field.required ? ' *' : ''}
          </label>
          {paths.length > 0 && !disabled && (
            <button type="button" className="text-[11px] text-white/40 hover:text-white/70"
              onClick={() => onChange(field.key, field.multiple ? [] : '')}>retirer</button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-white/15 px-3 text-[12px] text-white/60 hover:border-white/25 hover:text-white/80">
            {busy ? <RefreshCw size={14} className="animate-spin" /> : <ImagePlus size={14} />}
            {paths.length ? `${paths.length} fichier${paths.length > 1 ? 's' : ''} importé${paths.length > 1 ? 's' : ''} (privé)` : 'Importer un fichier privé'}
            <input type="file" className="sr-only" accept={fieldAccept(field)} multiple={field.multiple} disabled={disabled || busy}
              onChange={(event) => { void upload(event.target.files); event.target.value = ''; }} />
          </label>
          <button type="button" onClick={onPickLibrary} disabled={disabled || busy}
            className="min-h-11 rounded-lg border border-white/15 px-3 text-[11.5px] text-white/55 hover:border-white/30 hover:text-white/85 disabled:opacity-40">
            Bibliothèque
          </button>
        </div>
        {error && <p className="text-[11px] text-rose-300">{error}</p>}
      </div>
    );
  }

  if (field.type === 'boolean') {
    return (
      <label className="flex min-h-11 items-center gap-2 text-[12.5px] text-white/70" data-testid={`runtime-field-${field.key}`}>
        <input type="checkbox" checked={value === true} disabled={disabled}
          onChange={(event) => onChange(field.key, event.target.checked)} />
        {field.label}{field.required ? ' *' : ''}
      </label>
    );
  }

  if (field.enumValues) {
    return (
      <label className="block space-y-1" data-testid={`runtime-field-${field.key}`}>
        <span className="block text-[11px] font-semibold uppercase tracking-wide text-white/45">{field.label}{field.required ? ' *' : ''}</span>
        <select className="studio-input w-full" value={typeof value === 'string' ? value : ''} disabled={disabled}
          onChange={(event) => onChange(field.key, event.target.value)}>
          <option value="">Par défaut du modèle</option>
          {field.enumValues.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
      </label>
    );
  }

  if (field.type === 'number' || field.type === 'integer') {
    const bounds = runtimeNumberBounds(field);
    return (
      <label className="block space-y-1" data-testid={`runtime-field-${field.key}`}>
        <span className="block text-[11px] font-semibold uppercase tracking-wide text-white/45">{field.label}{field.required ? ' *' : ''}</span>
        <input className="studio-input w-full" type="number" inputMode="decimal"
          min={bounds.min ?? undefined} max={bounds.max ?? undefined} step={bounds.step}
          value={typeof value === 'number' || typeof value === 'string' ? value : ''} disabled={disabled}
          onChange={(event) => onChange(field.key, event.target.value)} />
        {(bounds.min !== null || bounds.max !== null) && (
          <span className="block text-[10.5px] text-white/35">
            {bounds.min !== null ? `min ${bounds.min}` : ''}{bounds.min !== null && bounds.max !== null ? ' · ' : ''}{bounds.max !== null ? `max ${bounds.max}` : ''}
          </span>
        )}
      </label>
    );
  }

  if (field.type === 'array' && !field.media) {
    return (
      <label className="block space-y-1" data-testid={`runtime-field-${field.key}`}>
        <span className="block text-[11px] font-semibold uppercase tracking-wide text-white/45">{field.label}{field.required ? ' *' : ''}</span>
        <AutoTextarea className="studio-input min-h-24 w-full" minRows={4} maxRows={10} disabled={disabled}
          placeholder="Une valeur par ligne"
          value={Array.isArray(value) ? value.join('\n') : typeof value === 'string' ? value : ''}
          onChange={(event) => onChange(field.key, event.target.value)} />
      </label>
    );
  }

  if (field.key === 'prompt') {
    return (
      <label className="block space-y-1" data-testid={`runtime-field-${field.key}`}>
        <span className="block text-[11px] font-semibold uppercase tracking-wide text-white/45">{field.label}{field.required ? ' *' : ''}</span>
        <AutoTextarea className="studio-input min-h-32 w-full" minRows={5} maxRows={14} maxLength={6000} value={typeof value === 'string' ? value : ''} disabled={disabled}
          placeholder="Décrivez la scène, le produit, le ton…"
          onChange={(event) => onChange(field.key, event.target.value)} />
      </label>
    );
  }

  return (
    <label className="block space-y-1" data-testid={`runtime-field-${field.key}`}>
      <span className="block text-[11px] font-semibold uppercase tracking-wide text-white/45">{field.label}{field.required ? ' *' : ''}</span>
      <input className="studio-input w-full" type="text" value={typeof value === 'string' ? value : ''} disabled={disabled}
        onChange={(event) => onChange(field.key, event.target.value)} />
    </label>
  );
}

export default function StudioRuntimeGeneration() {
  const [search] = useSearchParams();
  const modelId = search.get('model') ?? '';
  const promptParam = search.get('prompt') ?? '';
  const toast = useToast();

  const [model, setModel] = useState<UniversalStudioModel | null>(null);
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [values, setValues] = useState<RuntimeValues>({});
  const [quote, setQuote] = useState<UniversalStudioQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [autoQuoting, setAutoQuoting] = useState(false);
  const [starting, setStarting] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [runError, setRunError] = useState('');
  const [outputs, setOutputs] = useState<RuntimeOutput[]>([]);
  const [signed, setSigned] = useState<Record<string, string>>({});
  const [history, setHistory] = useState<UniversalStudioJob[]>([]);
  const [quotaNote, setQuotaNote] = useState('');
  const [pickField, setPickField] = useState<RuntimeField | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const pollRef = useRef<number | null>(null);
  const launchingRef = useRef(false);
  const autoQuoteSeq = useRef(0);

  const schema = useMemo(() => runtimeInputSchema(model?.schema), [model]);
  const missing = useMemo(() => (schema ? runtimeMissing(schema.fields, values) : []), [schema, values]);
  const params = useMemo(() => (schema ? runtimeParams(schema.fields, values) : null), [schema, values]);
  const paramsKey = useMemo(() => (params ? JSON.stringify(params) : ''), [params]);
  const canQuote = Boolean(model?.operational && (model?.blockers ?? []).length === 0 && schema && missing.length === 0);
  const quoteDetails = useMemo(() => {
    if (!schema || !params) return [] as { label: string; value: string }[];
    return schema.fields
      .filter((field) => !field.media && field.key !== 'prompt' && field.key !== 'negative_prompt' && params[field.key] !== undefined)
      .map((field) => {
        const raw = params[field.key];
        const text = typeof raw === 'boolean' ? (raw ? 'Oui' : 'Non')
          : Array.isArray(raw) ? raw.join(', ') : String(raw);
        const label = field.key === 'duration' ? 'Durée vidéo'
          : field.key === 'resolution' ? 'Résolution' : humanFieldLabel(field.key);
        return { label, value: field.key === 'duration' ? `${text} s` : text };
      });
  }, [schema, params]);

  const refreshHistory = useCallback(async () => {
    try {
      const jobs = await listRuntimeJobs();
      setHistory(jobs);
      return jobs;
    } catch { return []; }
  }, []);

  const signOutputs = useCallback(async (list: RuntimeOutput[]) => {
    const urls: Record<string, string> = {};
    for (const output of list) {
      if (output.kind === 'file' && output.path) {
        try { urls[output.path] = await runtimeOutputUrl(output.path); } catch { /* lien expiré, réessayé au clic */ }
      }
    }
    setSigned((previous) => ({ ...previous, ...urls }));
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true); setLoadError(''); setModel(null); setQuote(null); setJobId(null);
    setOutputs([]); setErrorCode(null); setRunError(''); setAutoQuoting(false);
    if (!modelId) { setLoading(false); return () => { alive = false; }; }
    loadRuntimeModels({ query: modelId })
      .then((page) => {
        if (!alive) return;
        setWorkspaceId(page.workspace_id);
        setBalance(page.credits);
        const found = page.items.find((item) => item.model_id === modelId) ?? null;
        setModel(found);
        setValues(runtimeInitialValues(runtimeInputSchema(found?.schema)));
        if (!found) setLoadError('Ce modèle n’est pas présent dans le catalogue du moteur Studio.');
      })
      .catch((e) => { if (alive) setLoadError(asAppError(e).message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [modelId]);

  useEffect(() => {
    if (promptParam) setValues((previous) => ({ ...previous, prompt: promptParam.slice(0, 1500) }));
  }, [promptParam]);

  useEffect(() => { void refreshHistory(); }, [refreshHistory]);

  useEffect(() => () => { if (pollRef.current !== null) window.clearInterval(pollRef.current); }, []);

  const apply = useCallback((key: string, value: string | number | boolean | string[]) => {
    setValues((previous) => ({ ...previous, [key]: value }));
    // Un devis engage un coût précis : changer un paramètre l'annule au lieu de
    // laisser croire que le prix affiché s'applique encore.
    setQuote(null);
    setRunError('');
  }, []);

  useEffect(() => {
    if (!quote) return;
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, [quote]);

  const quoteExpired = quote ? Date.parse(quote.expires_at) <= now : false;
  const quoteUsable = Boolean(quote && !quoteExpired && canQuote);

  const askQuote = async (refresh = false) => {
    if (!model || !schema) return;
    autoQuoteSeq.current += 1;
    setAutoQuoting(false);
    setQuoting(true); setRunError('');
    try {
      const result = await requestRuntimeQuote(model.model_id, runtimeParams(schema.fields, values), refresh);
      setQuote(result);
      setBalance(result.balance);
    } catch (e) {
      setRunError(asAppError(e).message);
    } finally {
      setQuoting(false);
    }
  };

  // Devis affiché en direct dès que le modèle et ses paramètres sont valides.
  // Une modification de paramètre annule l'ancien devis puis en redemande un.
  useEffect(() => {
    if (!model || !canQuote || !params) { setAutoQuoting(false); return; }
    const seq = ++autoQuoteSeq.current;
    let alive = true;
    setAutoQuoting(true);
    const timer = window.setTimeout(() => {
      if (!alive || seq !== autoQuoteSeq.current) return;
      requestRuntimeQuote(model.model_id, params, false)
        .then((result) => { if (alive && seq === autoQuoteSeq.current) { setQuote(result); setBalance(result.balance); setRunError(''); } })
        .catch((e) => { if (alive && seq === autoQuoteSeq.current) { setQuote(null); setRunError(asAppError(e).message); } })
        .finally(() => { if (alive && seq === autoQuoteSeq.current) setAutoQuoting(false); });
    }, 450);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [model, canQuote, paramsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const launch = async () => {
    const current = quote;
    if (!quoteUsable || !current || launchingRef.current || !model || !schema || !canQuote) return;
    launchingRef.current = true;
    setStarting(true); setRunError(''); setErrorCode(null); setOutputs([]);
    try {
      // Revalidation avant débit : le backend remesure le coût fournisseur.
      // Si le montant change, l'utilisateur doit confirmer le nouveau montant.
      const fresh = await requestRuntimeQuote(model.model_id, runtimeParams(schema.fields, values), true);
      setBalance(fresh.balance);
      if (fresh.credits !== current.credits || fresh.pricing?.cost_usd !== current.pricing?.cost_usd) {
        setQuote(fresh);
        setRunError(`Le coût a changé : ${fresh.credits} crédit${fresh.credits > 1 ? 's' : ''}${fresh.pricing ? ` (${fresh.pricing.price_xof} FCFA)` : ''}. Confirmez le nouveau montant pour lancer.`);
        return;
      }
      setQuote(fresh);
      const started = await startRuntimeJob(fresh.quote_id, newRuntimeRequestKey());
      setJobId(started.job_id); setStatus(started.status || 'queued');
      toast.info('Génération lancée. Le suivi continue automatiquement.');
      if (pollRef.current !== null) window.clearInterval(pollRef.current);
      pollRef.current = window.setInterval(async () => {
        try {
          const state = await readRuntimeJob(started.job_id);
          setStatus(state.status);
          setErrorCode(state.error_code);
          if (isTerminalRuntimeStatus(state.status)) {
            if (pollRef.current !== null) { window.clearInterval(pollRef.current); pollRef.current = null; }
            if (state.status === 'succeeded') {
              const jobs = await refreshHistory();
              const job = jobs.find((entry) => entry.id === started.job_id);
              const list = runtimeOutputsOf(job);
              setOutputs(list);
              await signOutputs(list);
              toast.success('Génération terminée.');
            } else {
              setRunError('La génération a échoué. Les crédits réservés ont été restitués.');
            }
            try { const quotas = await readRuntimeQuotas(); const pending = quotas.items.find((item) => item.policy !== 'active'); setQuotaNote(pending ? `Quota ${pending.family} : ${pending.policy}` : ''); } catch { /* information secondaire */ }
          }
        } catch { /* un tick peut échouer sans perdre la tâche */ }
      }, 4000);
    } catch (e) {
      setRunError(asAppError(e).message);
    } finally {
      launchingRef.current = false;
      setStarting(false);
    }
  };

  const reopen = async (job: UniversalStudioJob) => {
    setJobId(job.id); setStatus(job.status); setErrorCode(job.error_code);
    const list = runtimeOutputsOf(job);
    setOutputs(list);
    await signOutputs(list);
  };

  if (!modelId) {
    return (
      <div className="space-y-4">
        <PageTop />
        <EmptyState title="Aucun modèle sélectionné" description="Choisissez un modèle dans le monteur Studio pour lancer une génération."
          action={<Link to="/app/studio"><Button>Retour au monteur</Button></Link>} />
      </div>
    );
  }

  if (loading) return <LoadingState label="Chargement du modèle…" />;

  if (loadError) {
    return (
      <div className="space-y-4">
        <PageTop />
        <ErrorState message={loadError} onRetry={() => window.location.reload()} />
        <Link to="/app/studio" className="inline-flex items-center gap-1 text-[12px] text-white/60 hover:text-white"><ArrowLeft size={13} /> Revenir au monteur</Link>
      </div>
    );
  }

  if (!model) return null;

  const blockers = model.blockers ?? [];
  const canGenerate = model.operational && blockers.length === 0;
  const active = ['queued', 'submitting', 'processing', 'uncertain'].includes(status);

  return (
    <div className="space-y-4">
      <PageTop />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-[0.18em] text-white/35">SORAHNEX Studio · génération</p>
          <h1 className="truncate text-xl font-semibold text-white">{model.display_name}</h1>
          <p className="mt-1 text-[12px] text-white/45">
            Niveau {TIER_LABELS[model.tier ?? ''] ?? 'Standard'} · {model.category} · moteur studio-runtime
          </p>
          {model.description && <p className="mt-1 max-w-2xl text-[11.5px] text-white/35">{model.description}</p>}
        </div>
        <div className="text-right">
          <p className="text-[11px] text-white/35">Solde</p>
          <p className="text-lg font-semibold text-white">{balance === null ? '—' : `${balance} crédits`}</p>
          <Link to="/app/credits" className="text-[11px] text-brand-200 hover:text-brand-100">Recharger</Link>
        </div>
      </div>

      {!canGenerate && (
        <Banner tone="warning" title="Ce modèle n’est pas encore ouvert à la génération">
          <span className="inline-flex items-center gap-1"><ShieldAlert size={13} /> Le serveur bloque la génération tant que les conditions ci-dessous ne sont pas remplies. Rien n’est facturé.</span>
        </Banner>
      )}

      {!canGenerate && blockers.length > 0 && (
        <Card>
          <CardHeader title="Conditions manquantes" description="Codes renvoyés par le moteur, jamais décidés par l’interface." />
          <ul className="space-y-1.5" data-testid="runtime-blockers">
            {blockers.map((code) => (
              <li key={code} className="flex items-start gap-2 text-[12px] text-white/65">
                <XCircle size={13} className="mt-0.5 shrink-0 text-amber-300" />
                <span><span className="text-white/85">{BLOCKER_LABELS[code] ?? 'Condition non remplie.'}</span> <code className="text-[10.5px] text-white/30">{code}</code></span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardHeader title="Paramètres" description="Dérivés du schéma réel du modèle. Les valeurs vides restent au défaut du fournisseur." />
          {schema ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {schema.fields.map((field) => (
                <div key={field.key} className={field.key === 'prompt' || field.media ? 'sm:col-span-2' : ''}>
                  <FieldControl field={field} value={values[field.key]} workspaceId={workspaceId}
                    disabled={!canGenerate || active || quoting || starting} onChange={apply}
                    onPickLibrary={() => setPickField(field)} />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[12px] text-amber-200">Le schéma de ce modèle n’est pas exploitable : la génération reste fermée.</p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3">
            <Button variant="outline" onClick={() => void askQuote(true)} disabled={!canGenerate || !schema || quoting || active || missing.length > 0}>
              {quoting ? 'Calcul du devis…' : 'Recalculer le devis'}
            </Button>
            {missing.length > 0 && <span className="text-[11px] text-white/40">À renseigner : {missing.map((field) => field.label).join(', ')}</span>}
            {quoteUsable && (
              <Button onClick={() => void launch()} disabled={starting || active || quoting || autoQuoting || quote!.balance < quote!.credits}>
                {starting ? 'Démarrage…' : `Générer · ${creditLabel(quote!.credits)}`} <ArrowRight size={14} />
              </Button>
            )}
            {quote && quoteExpired && (
              <span className="text-[11px] text-amber-200">Devis expiré : relancez le calcul pour obtenir un prix à jour.</span>
            )}
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Devis" description="Arrêté par le serveur auprès du fournisseur. Aucun débit avant confirmation." />
            {autoQuoting && !quote ? (
              <p className="inline-flex items-center gap-1.5 text-[12px] text-white/45"><RefreshCw size={13} className="animate-spin" /> Calcul du devis en cours…</p>
            ) : !quote ? (
              <p className="text-[12px] text-white/40">Le devis se calcule automatiquement dès que les paramètres requis sont renseignés.</p>
            ) : (
              <div className="space-y-2 text-[12.5px]">
                <div className="flex items-center justify-between"><span className="text-white/45">Modèle</span><span className="text-white/80">{model.display_name}</span></div>
                <div className="flex items-center justify-between"><span className="text-white/45">Niveau</span><span className="text-white/80">{TIER_LABELS[model.tier ?? ''] ?? 'Standard'}</span></div>
                {quoteDetails.length > 0 && (
                  <div className="space-y-1.5 border-t border-white/[0.06] pt-2">
                    {quoteDetails.map((detail) => (
                      <div key={detail.label} className="flex items-start justify-between gap-3">
                        <span className="text-white/45">{detail.label}</span>
                        <span className="max-w-[65%] break-words text-right text-white/80">{detail.value}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex items-center justify-between border-t border-white/[0.06] pt-2"><span className="text-white/45">Crédits estimés</span><span className="font-semibold text-white">{creditLabel(quote.credits)}</span></div>
                {quote.pricing && (
                  <div className="flex items-center justify-between"><span className="text-white/45">Prix total</span><span className="text-white/80">{quote.pricing.price_xof} FCFA</span></div>
                )}
                <div className="flex items-center justify-between"><span className="text-white/45">Solde après génération</span><span className="text-white/80">{quote.balance - quote.credits} crédits</span></div>
                <div className="flex items-center justify-between"><span className="text-white/45">Source du devis</span><span className="text-white/60">{quote.cache?.hit ? 'cache fournisseur (moins de 5 min)' : 'mesure directe'}</span></div>
                <div className="flex items-center justify-between"><span className="text-white/45">Validité</span><span className="text-white/60">{new Date(quote.expires_at).toLocaleTimeString('fr-FR')}</span></div>
                {quote.balance < quote.credits && <p className="text-[11px] text-amber-200">Solde insuffisant : rechargez avant de générer.</p>}
                {quoteExpired && <p className="text-[11px] text-amber-200">Devis expiré : recalcul nécessaire.</p>}
              </div>
            )}
            {runError && (
              <p role="alert" data-testid="runtime-error" className="mt-2 rounded-lg border border-rose-400/25 bg-rose-400/[0.06] px-3 py-2 text-[12px] text-rose-200">
                {runError}
              </p>
            )}
          </Card>

          <Card>
            <CardHeader title="Suivi" description="État renvoyé par le moteur, rafraîchi toutes les 4 secondes." />
            {!jobId ? (
              <p className="text-[12px] text-white/40">Aucune génération en cours.</p>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-[12.5px] text-white/75">
                  {active ? <Clock size={14} className="animate-pulse text-brand-200" /> : status === 'succeeded' ? <CheckCircle2 size={14} className="text-emerald-300" /> : <XCircle size={14} className="text-rose-300" />}
                  {STATUS_LABELS[status] ?? status}
                </div>
                {active && <ProgressBar value={status === 'processing' ? 60 : 25} max={100} />}
                {errorCode && <p className="text-[11px] text-white/40">Code : <code>{errorCode}</code></p>}
                {quotaNote && <p className="text-[11px] text-white/35">{quotaNote}</p>}
              </div>
            )}
          </Card>

          {outputs.length > 0 && (
            <Card>
              <CardHeader title="Résultat" description="Fichiers privés, liens signés valables 2 heures." />
              <div className="space-y-3">
                {outputs.map((output, index) => output.kind === 'text' ? (
                  <pre key={index} className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-black/30 p-3 text-[12px] text-white/80">{output.text}</pre>
                ) : (
                  <div key={output.path ?? index} className="space-y-2">
                    {signed[output.path ?? ''] ? (
                      <>
                        {(output.mime ?? '').startsWith('video/') ? (
                          <video controls src={signed[output.path ?? '']} className="w-full rounded-lg border border-white/10" />
                        ) : (output.mime ?? '').startsWith('image/') ? (
                          <img src={signed[output.path ?? '']} alt="Résultat généré" className="w-full rounded-lg border border-white/10" />
                        ) : (output.mime ?? '').startsWith('audio/') ? (
                          <audio controls src={signed[output.path ?? '']} className="w-full" />
                        ) : (
                          <a className="text-[12px] text-brand-200 hover:text-brand-100" href={signed[output.path ?? '']} target="_blank" rel="noreferrer">Télécharger le fichier</a>
                        )}
                        <div className="flex flex-wrap items-center gap-3">
                          <a className="inline-block text-[11px] text-white/45 hover:text-white/70" href={signed[output.path ?? '']} target="_blank" rel="noreferrer">Ouvrir dans un onglet</a>
                          {(output.mime ?? '').startsWith('video/') && (
                            <Link to="/app/studio/bibliotheque" className="inline-flex items-center gap-1 text-[11px] text-brand-200 hover:text-brand-100"><Sparkles size={11} /> Prolonger cette vidéo dans la bibliothèque</Link>
                          )}
                        </div>
                      </>
                    ) : <p className="text-[11px] text-white/40">Lien indisponible pour le moment.</p>}
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>

      {pickField && (
        <LibraryPicker
          open
          kind={(pickField.media === 'file' ? 'file' : pickField.media) as 'image' | 'video' | 'audio' | 'file'}
          multiple={pickField.multiple}
          onClose={() => setPickField(null)}
          onPick={(references) => {
            apply(pickField.key, pickField.multiple ? references : references[0]);
            setPickField(null);
          }}
        />
      )}

      <Card>
        <CardHeader title="Mes générations" description="Historique du compte dans le moteur Studio." action={
          <Button variant="outline" size="sm" onClick={() => void refreshHistory()}><RefreshCw size={12} /> Rafraîchir</Button>
        } />
        {history.length === 0 ? (
          <p className="text-[12px] text-white/40">Aucune génération enregistrée.</p>
        ) : (
          <ul className="divide-y divide-white/[0.05]">
            {history.map((job) => (
              <li key={job.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="truncate text-[12.5px] text-white/80">{job.display_name}</p>
                  <p className="text-[10.5px] text-white/35">{new Date(job.created_at).toLocaleString('fr-FR')} · {job.credits} crédit{job.credits > 1 ? 's' : ''}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={job.status === 'succeeded' ? 'text-[11px] text-emerald-300' : job.status === 'failed' ? 'text-[11px] text-rose-300' : 'text-[11px] text-white/50'}>
                    {STATUS_LABELS[job.status] ?? job.status}
                  </span>
                  <Button variant="ghost" size="sm" onClick={() => void reopen(job)}>Détail</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function PageTop() {
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-3">
        <Link to="/app/studio" className="inline-flex items-center gap-1 text-[12px] text-white/50 hover:text-white"><ArrowLeft size={13} /> Monteur</Link>
        <Link to="/app/studio/bibliotheque" className="text-[12px] text-white/45 hover:text-white">Bibliothèque</Link>
      </div>
      <span className="inline-flex items-center gap-1 text-[10.5px] uppercase tracking-[0.16em] text-white/25"><Sparkles size={11} /> SORAHNEX Studio</span>
    </div>
  );
}
