/**
 * SORAHNEX Studio — espace de création unifié (refonte UX/UI).
 *
 * Un seul écran de travail, inspiré de la référence :
 *  - bibliothèque verticale de catégories à gauche (Vidéo, Image, Audio…) ;
 *  - rester dans l'espace de création quand on change de catégorie : titre,
 *    explication, modèles, réglages et formulaire s'adaptent sur place ;
 *  - colonne de configuration (modèle, description, références, réglages,
 *    devis en crédits, génération) et grande zone d'aperçu / résultat ;
 *  - historique des créations sous l'aperçu.
 *
 * Le catalogue statique sert de fiche ; seuls les modèles publiés par le
 * serveur (`catalog_published`) sont proposés. Le devis, la réservation, le
 * débit et le suivi passent exclusivement par le moteur `studio-runtime` :
 * aucun prix n'est calculé ici, aucune génération n'est déclenchée en aperçu.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  AlertCircle, ArrowUpRight, Check, ChevronDown, Clock3, Coins, Download,
  ExternalLink, Film, Loader2, Play, RefreshCw, RotateCcw, Scissors, Search, Send,
  ShieldCheck, SlidersHorizontal, Sparkles, Wand2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useOptionalToast } from '../context/ToastContext';
import { asAppError } from '../lib/errors';
import { AutoTextarea, cn } from '../components/ui';
import { HelpHint } from '../components/HelpHint';
import { FileField } from './FileField';
import { envoyerVersReseauxSociaux } from './socialHandoff';
import type { CatalogueFile, CatalogueModel, SelectionFile } from './catalogue/types';
import type { DraftValues, FieldValue } from './catalogue/payload';
import {
  isTerminalRuntimeStatus, listPublishedModels, listRuntimeExtensionModels, listRuntimeJobs,
  listRuntimeLibrary, loadRuntimeModels, newRuntimeRequestKey, readRuntimeJob, requestCatalogQuotes,
  requestRuntimeQuote, runtimeOutputsOf, runtimeOutputUrl, startRuntimeJob,
  type RuntimeExtensionModel, type RuntimeLibraryItem, type RuntimeOutput, type UniversalCatalogQuoteItem,
  type UniversalStudioJob, type UniversalStudioModel, type UniversalStudioQuote,
} from './runtime/client';
import {
  allEntries, buildExtendTools, buildLibrary, buildModelParams, durationControl, durationText, entryForModel,
  exampleQuoteCredits, filterLibrary, formPlan, friendlyLabel, initialDraft, modelSummary,
  optionsOf, promptCopy, requiredMissingLabel,
  type StudioEntry,
} from './workspace/library';
import { ExtendPanel, type ExtendSource } from './workspace/ExtendPanel';
import {
  extractUgcHandoffBriefFromLocationState, formatUgcPromptFromBrief,
} from '../contracts/business-grow';
import {
  listStudioContentRequests, promptForContentRequest, requestSummary,
  updateStudioContentRequest, type StudioContentRequest,
} from './runtime/contentRequests';
import { INSPIRATIONS, PREVIEW_BALANCE, PREVIEW_HISTORY, type DemoJob, type Inspiration } from './workspace/preview';
import {
  ChoiceChips, DurationPicker, ExtraField, ModelCard, ModelStatusBadge, QuotePanel, RailContent, entryIcon,
} from './workspace/parts';

const ACTIVE_STATUSES = ['queued', 'submitting', 'processing', 'uncertain'];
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

const NOOP_TOAST = { success: () => {}, error: () => {}, info: () => {}, warning: () => {} };

function progressFor(status: string): number {
  if (status === 'queued') return 18;
  if (status === 'submitting') return 36;
  if (status === 'processing') return 68;
  if (status === 'uncertain') return 84;
  if (status === 'succeeded') return 100;
  return 0;
}

function statusTone(status: string): string {
  if (status === 'succeeded') return 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300';
  if (status === 'failed' || status === 'cancelled' || status === 'canceled' || status === 'expired') return 'border-rose-400/25 bg-rose-400/10 text-rose-300';
  return 'border-[#22D3EE]/30 bg-[#22D3EE]/10 text-[#A5F3FC]';
}

function statusBadge(status: string): string {
  if (status === 'succeeded') return 'bg-emerald-400/10 text-emerald-200';
  if (status === 'failed' || status === 'cancelled' || status === 'canceled' || status === 'expired') return 'bg-rose-400/10 text-rose-200';
  return 'bg-[#22D3EE]/10 text-[#A5F3FC]';
}

function formatExpiry(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function RuntimeOutputsView({ outputs, signed }: { outputs: RuntimeOutput[]; signed: Record<string, string> }) {
  return (
    <div className="animate-fadeUp w-full max-w-3xl space-y-3">
      {outputs.map((output, index) => {
        if (output.kind === 'text') {
          return (
            <pre key={index} className="max-h-72 overflow-auto whitespace-pre-wrap rounded-2xl border border-white/10 bg-black/40 p-4 text-[12px] leading-relaxed text-white/85">
              {output.text}
            </pre>
          );
        }
        const url = output.path ? signed[output.path] ?? output.url ?? '' : output.url ?? '';
        if (!url) {
          return <p key={index} className="text-center text-[11.5px] text-[#7b8792]">Lien du résultat indisponible pour le moment.</p>;
        }
        const mime = output.mime ?? '';
        if (mime.startsWith('video/')) {
          return <video key={index} controls playsInline preload="metadata" src={url} className="mx-auto max-h-[480px] w-full rounded-2xl border border-white/10 bg-black" />;
        }
        if (mime.startsWith('image/')) {
          return <img key={index} src={url} alt="Résultat généré" className="mx-auto max-h-[480px] w-full rounded-2xl border border-white/10 bg-black object-contain" />;
        }
        if (mime.startsWith('audio/')) {
          return <audio key={index} controls preload="metadata" src={url} className="w-full" />;
        }
        return (
          <a key={index} href={url} target="_blank" rel="noreferrer" className="stx-btn-ghost mx-auto">
            <ExternalLink size={12} /> Ouvrir le fichier généré
          </a>
        );
      })}
    </div>
  );
}

function DemoHistoryCard({ job, onOpen }: { job: DemoJob; onOpen: (job: DemoJob) => void }) {
  return (
    <button type="button" onClick={() => onOpen(job)} className="stx-history flex items-center gap-3 p-2.5 text-left">
      <span className="relative h-14 w-20 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-black/40">
        <img src={job.poster} alt={`Exemple — ${job.title}`} className="h-full w-full object-cover opacity-85" loading="lazy" />
        {job.kind === 'video' && job.status === 'succeeded' && (
          <span className="absolute inset-0 grid place-items-center bg-black/25 text-white"><Play size={16} /></span>
        )}
        <span className="absolute left-1 top-1 rounded bg-black/70 px-1 py-0.5 text-[8px] uppercase tracking-wide text-white/85">Exemple</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12.5px] font-medium text-white">{job.title}</span>
        <span className="mt-0.5 block text-[10.5px] text-[#7b8792]">
          {new Date(job.createdAt).toLocaleString('fr-FR')} · {job.credits} crédit{job.credits > 1 ? 's' : ''}
        </span>
      </span>
      <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium', statusBadge(job.status))}>
        {STATUS_LABELS[job.status] ?? job.status}
      </span>
    </button>
  );
}

export default function MonteurCreation({ preview = false }: { preview?: boolean } = {}) {
  const toast = useOptionalToast() ?? NOOP_TOAST;
  const { quota, refreshQuota } = useAuth();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const previewMode = preview || searchParams.get('apercu') === '1';

  /* ---------------- catalogue, sélection et publication ---------------- */
  const [models, setModels] = useState<CatalogueModel[]>([]);
  const [selection, setSelection] = useState<SelectionFile | null>(null);
  const [publies, setPublies] = useState<Set<string> | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [publicationError, setPublicationError] = useState('');

  /* ---------------- navigation interne ---------------- */
  const [railQuery, setRailQuery] = useState('');
  const [railOpen, setRailOpen] = useState(false);
  const [activeEntryId, setActiveEntryId] = useState('');
  const [selectedModelId, setSelectedModelId] = useState('');
  const [modelQuery, setModelQuery] = useState('');
  const [visibleModels, setVisibleModels] = useState(6);
  const [values, setValues] = useState<DraftValues>({});
  const [showAdvanced, setShowAdvanced] = useState(false);

  /* ---------------- devis et moteur ---------------- */
  const [runtimeModel, setRuntimeModel] = useState<UniversalStudioModel | null>(null);
  const [runtimeLoading, setRuntimeLoading] = useState(false);
  const [runtimeError, setRuntimeError] = useState('');
  const [quote, setQuote] = useState<UniversalStudioQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [balance, setBalance] = useState<number | null>(previewMode ? PREVIEW_BALANCE : null);
  const [now, setNow] = useState(() => Date.now());

  /* ---------------- génération et historique ---------------- */
  const [history, setHistory] = useState<UniversalStudioJob[]>([]);
  const [demoJobs, setDemoJobs] = useState<DemoJob[]>(previewMode ? PREVIEW_HISTORY : []);
  const [jobId, setJobId] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [outputs, setOutputs] = useState<RuntimeOutput[]>([]);
  const [signed, setSigned] = useState<Record<string, string>>({});
  const [runError, setRunError] = useState('');
  const [starting, setStarting] = useState(false);
  const [demoResult, setDemoResult] = useState<DemoJob | null>(null);
  const [demoProgress, setDemoProgress] = useState(0);
  const [demoGenerating, setDemoGenerating] = useState(false);
  const [libraryFiles, setLibraryFiles] = useState<RuntimeLibraryItem[]>([]);
  const [catalogQuotes, setCatalogQuotes] = useState<Record<string, UniversalCatalogQuoteItem>>({});
  const [catalogQuotesLoading, setCatalogQuotesLoading] = useState(false);
  const [extendSource, setExtendSource] = useState<ExtendSource | null>(null);
  const [extendCandidates, setExtendCandidates] = useState<RuntimeExtensionModel[]>([]);
  const [contentRequests, setContentRequests] = useState<StudioContentRequest[]>([]);
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);

  const pollRef = useRef<number | null>(null);
  const demoTimers = useRef<number[]>([]);
  const runtimeCache = useRef<Map<string, UniversalStudioModel | null>>(new Map());
  const initialPromptRef = useRef(searchParams.get('prompt') ?? '');
  const bootstrapped = useRef(false);
  const lastEntryRef = useRef('');
  const lastModelRef = useRef('');

  /* ---------------- chargement ---------------- */
  // L'aperçu comme le Studio réel lisent le catalogue réel et la sélection
  // commerciale réelle : aucune fiche d'exemple limitée.
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [catalogueRes, selectionRes] = await Promise.all([
        fetch('/catalogue/sorahnex-studio.json', { headers: { accept: 'application/json' } }),
        fetch('/catalogue/sorahnex-studio-selection.json', { headers: { accept: 'application/json' } }),
      ]);
      if (!catalogueRes.ok) throw new Error(`HTTP ${catalogueRes.status}`);
      if (!selectionRes.ok) throw new Error(`HTTP ${selectionRes.status}`);
      const data = (await catalogueRes.json()) as CatalogueFile;
      const picked = (await selectionRes.json()) as SelectionFile;
      if (!Array.isArray(data.models)) throw new Error('catalogue illisible');
      if (!Array.isArray(picked.categories) || !Array.isArray(picked.models)) throw new Error('sélection illisible');
      setModels(data.models);
      setSelection(picked);
    } catch {
      setLoadError('Le catalogue n’a pas pu être chargé. Réessayez.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadPublication = useCallback(async () => {
    if (previewMode) {
      // Aucun modèle n'est déclaré opérationnel sans la liste du serveur.
      setPublies(new Set());
      setPublicationError('');
      return;
    }
    setPublicationError('');
    try {
      const list = await listPublishedModels();
      setPublies(new Set(list.map((entry) => entry.model_id)));
    } catch {
      // Une liste inconnue n'autorise rien : sélecteur vide et message explicite.
      setPublies(new Set());
      setPublicationError('La liste des modèles validés n’a pas pu être chargée. Aucun modèle n’est proposé.');
    }
  }, [previewMode]);

  const refreshHistory = useCallback(async () => {
    if (previewMode) return [];
    try {
      const jobs = await listRuntimeJobs();
      setHistory(jobs);
      return jobs;
    } catch {
      return [];
    }
  }, [previewMode]);

  const refreshLibraryFiles = useCallback(async () => {
    if (previewMode) return [];
    try {
      // Le résultat vidéo d’une tâche ancienne doit rester retrouvable pour
      // Extend : on parcourt plusieurs pages (500 médias max) au lieu de la
      // seule première page de 100.
      const items: RuntimeLibraryItem[] = [];
      let before: string | null = null;
      for (let page = 0; page < 5; page += 1) {
        const result = await listRuntimeLibrary({ limit: 100, ...(before ? { before } : {}) });
        const batch = result.items ?? [];
        items.push(...batch);
        before = result.next_cursor ?? null;
        if (!before || batch.length < 100) break;
      }
      setLibraryFiles(items);
      return items;
    } catch {
      return [];
    }
  }, [previewMode]);

  useEffect(() => {
    void load();
    void loadPublication();
    void refreshHistory();
    void refreshLibraryFiles();
  }, [load, loadPublication, refreshHistory, refreshLibraryFiles]);

  // Demandes de contenu reçues par l'API sécurisée (Business Grow → Studio).
  useEffect(() => {
    if (previewMode) { setContentRequests([]); return; }
    let alive = true;
    listStudioContentRequests(20)
      .then((requests) => { if (alive) setContentRequests(requests); })
      .catch(() => { /* aucune demande bloquante : le Studio reste utilisable */ });
    return () => { alive = false; };
  }, [previewMode]);

  const modelsValides = useMemo(
    () => (publies ? models.filter((model) => publies.has(model.id)) : []),
    [models, publies],
  );
  const library = useMemo(() => buildLibrary(models, selection, publies ?? new Set()), [models, selection, publies]);
  const extendTools = useMemo(() => buildExtendTools(models, selection, publies ?? new Set()), [models, selection, publies]);
  const visibleLibrary = useMemo(() => filterLibrary(library, railQuery), [library, railQuery]);
  const entries = useMemo(() => allEntries(library), [library]);
  const activeEntry: StudioEntry | null = useMemo(
    () => entries.find((entry) => entry.id === activeEntryId) ?? entries[0] ?? null,
    [entries, activeEntryId],
  );
  const entryModels = activeEntry?.models ?? [];

  // Premier rendu : respecte un lien profond `?model=` ou `?categorie=`.
  useEffect(() => {
    if (loading || publies === null || selection === null || !entries.length) return;
    if (!bootstrapped.current) {
      bootstrapped.current = true;
      const requestedModel = searchParams.get('model') ?? '';
      const requestedEntry = searchParams.get('categorie') ?? '';
      const byModel = requestedModel ? entryForModel(library, requestedModel) : null;
      const byEntry = requestedEntry ? entries.find((entry) => entry.id === requestedEntry) ?? null : null;
      const initialEntry = byModel ?? byEntry ?? entries[0];
      lastEntryRef.current = initialEntry.id;
      setActiveEntryId(initialEntry.id);
      setSelectedModelId(
        requestedModel && initialEntry.models.some((entryModel) => entryModel.id === requestedModel)
          ? requestedModel
          : initialEntry.models[0]?.id ?? '',
      );
      return;
    }
    if (!entries.some((entry) => entry.id === activeEntryId)) {
      setActiveEntryId(entries[0].id);
    }
  }, [loading, publies, selection, entries, library, activeEntryId, searchParams]);

  // Changer de catégorie garde l'utilisateur dans l'espace et sélectionne un modèle réel.
  useEffect(() => {
    if (!activeEntry) return;
    const changed = lastEntryRef.current !== activeEntry.id;
    lastEntryRef.current = activeEntry.id;
    if (changed || !activeEntry.models.some((entryModel) => entryModel.id === selectedModelId)) {
      setSelectedModelId(activeEntry.models[0]?.id ?? '');
    }
  }, [activeEntry, selectedModelId]);

  useEffect(() => {
    setModelQuery('');
    setVisibleModels(6);
    setShowAdvanced(false);
  }, [activeEntryId]);

  const model = useMemo(
    () => entryModels.find((entryModel) => entryModel.id === selectedModelId) ?? null,
    [entryModels, selectedModelId],
  );
  const plan = useMemo(() => (model ? formPlan(model) : null), [model]);
  const durationCtl = useMemo(() => (model ? durationControl(model) : null), [model]);
  const summary = useMemo(() => (model ? modelSummary(model) : null), [model]);

  /* ---------------- valeurs du formulaire ---------------- */
  useEffect(() => {
    if (!model) {
      lastModelRef.current = '';
      setValues({});
      return;
    }
    if (lastModelRef.current === model.id) return;
    lastModelRef.current = model.id;
    const draft = initialDraft(model);
    const modelPlan = formPlan(model);
    const handedBrief = extractUgcHandoffBriefFromLocationState(location.state);
    const handedPrompt = handedBrief ? formatUgcPromptFromBrief(handedBrief) : '';
    if (handedPrompt && modelPlan.promptParam) {
      draft[modelPlan.promptParam.key] = handedPrompt;
    } else if (initialPromptRef.current && modelPlan.promptParam) {
      draft[modelPlan.promptParam.key] = initialPromptRef.current.slice(0, 4000);
      initialPromptRef.current = '';
    }
    setValues(draft);
    setShowAdvanced(false);
    setRunError('');
    setErrorCode(null);
    if (pollRef.current === null) {
      setJobId(null);
      setStatus('');
      setOutputs([]);
      setSigned({});
      setDemoResult(null);
      setDemoProgress(0);
      setDemoGenerating(false);
    }
  }, [model?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const setValue = useCallback((key: string, value: FieldValue) => {
    setValues((current) => ({ ...current, [key]: value }));
  }, []);

  const applyContentRequest = (request: StudioContentRequest) => {
    const prompt = promptForContentRequest(request);
    if (!prompt) {
      toast.error('Cette demande ne contient pas de brief exploitable.');
      return;
    }
    if (!model || !plan?.promptParam) {
      toast.warning('Choisissez un modèle avec un champ de description pour utiliser cette demande.');
      return;
    }
    setValue(plan.promptParam.key, prompt);
    setActiveRequestId(request.id);
    void updateStudioContentRequest(request.id, request.status === 'submitted' ? 'accepted' : request.status)
      .then((updated) => setContentRequests((previous) => previous.map((item) => item.id === updated.id ? updated : item)))
      .catch(() => { /* la demande reste visible pour être réessayée */ });
    toast.success('Brief chargé dans la description. Aucun crédit n’est débité avant la génération.');
  };

  const ignoreContentRequest = (request: StudioContentRequest) => {
    void updateStudioContentRequest(request.id, 'cancelled')
      .then((updated) => setContentRequests((previous) => previous.map((item) => item.id === updated.id ? updated : item)))
      .catch((error) => toast.error(asAppError(error).message));
  };

  /* ---------------- modèle runtime (serveur) ---------------- */
  useEffect(() => {
    if (previewMode) {
      setRuntimeModel(null);
      setRuntimeLoading(false);
      setRuntimeError('');
      return;
    }
    if (!model) {
      setRuntimeModel(null);
      setRuntimeError('');
      return;
    }
    const id = model.id;
    if (runtimeCache.current.has(id)) {
      const cached = runtimeCache.current.get(id) ?? null;
      setRuntimeModel(cached);
      setRuntimeLoading(false);
      setRuntimeError(cached ? '' : 'Ce modèle n’est pas ouvert dans le moteur Studio.');
      return;
    }
    let alive = true;
    setRuntimeLoading(true);
    setRuntimeError('');
    setRuntimeModel(null);
    loadRuntimeModels({ query: id })
      .then((page) => {
        if (!alive) return;
        const found = (page.items ?? []).find((item) => item.model_id === id) ?? null;
        runtimeCache.current.set(id, found);
        setRuntimeModel(found);
        if (!found) setRuntimeError('Ce modèle n’est pas ouvert dans le moteur Studio.');
        if (typeof page.credits === 'number') setBalance(page.credits);
      })
      .catch((error) => {
        if (!alive) return;
        setRuntimeModel(null);
        setRuntimeError(asAppError(error).message);
      })
      .finally(() => {
        if (alive) setRuntimeLoading(false);
      });
    return () => { alive = false; };
  }, [previewMode, model?.id]);

  useEffect(() => {
    if (previewMode) {
      setBalance(PREVIEW_BALANCE);
      return;
    }
    if (typeof quota?.credits === 'number') setBalance(quota.credits);
  }, [previewMode, quota?.credits]);

  const build = useMemo(
    () => (model ? buildModelParams(model, values) : { ok: false, params: {} as Record<string, unknown>, missing: [] as string[], errors: {} as Record<string, string> }),
    [model, values],
  );
  const paramsKey = useMemo(() => JSON.stringify(build.ok ? build.params : null), [build]);

  /* ---------------- devis serveur par modèle (liste du sélecteur) -------- */
  // Seuls les modèles dont les paramètres par défaut sont complets sont
  // interrogés. Le backend refuse explicitement les autres : aucun montant
  // n'est calculé dans le navigateur.
  useEffect(() => {
    if (previewMode) {
      setCatalogQuotes({});
      setCatalogQuotesLoading(false);
      return;
    }
    const items: Array<{ model_id: string; params: Record<string, unknown> }> = [];
    for (const entryModel of entryModels) {
      const built = buildModelParams(entryModel, initialDraft(entryModel));
      if (built.ok) items.push({ model_id: entryModel.id, params: built.params });
    }
    if (!items.length) {
      setCatalogQuotes({});
      setCatalogQuotesLoading(false);
      return;
    }
    let alive = true;
    setCatalogQuotesLoading(true);
    setCatalogQuotes({});
    const timer = window.setTimeout(() => {
      requestCatalogQuotes(items)
        .then((quotes) => {
          if (!alive) return;
          const map: Record<string, UniversalCatalogQuoteItem> = {};
          for (const item of quotes) map[item.model_id] = item;
          setCatalogQuotes(map);
        })
        .catch(() => {
          if (!alive) return;
          const map: Record<string, UniversalCatalogQuoteItem> = {};
          for (const item of items) map[item.model_id] = { model_id: item.model_id, available: false, reason: 'QUOTE_UNAVAILABLE' };
          setCatalogQuotes(map);
        })
        .finally(() => { if (alive) setCatalogQuotesLoading(false); });
    }, 350);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [previewMode, entryModels]);

  /* ---------------- devis serveur (ou exemple en aperçu) ---------------- */
  useEffect(() => {
    if (!model) {
      setQuote(null);
      setQuoting(false);
      setQuoteError('');
      return;
    }
    if (!build.ok) {
      setQuote(null);
      setQuoting(false);
      setQuoteError('');
      return;
    }
    if (previewMode) {
      setQuoting(false);
      setQuoteError('');
      setQuote({
        quote_id: 'apercu',
        credits: exampleQuoteCredits(model, values),
        expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
        balance: PREVIEW_BALANCE,
        pricing_version: 'apercu',
      });
      return;
    }
    if (runtimeLoading || !runtimeModel || !runtimeModel.operational || (runtimeModel.blockers ?? []).length > 0) {
      setQuote(null);
      setQuoting(false);
      return;
    }
    let alive = true;
    setQuoting(true);
    setQuote(null);
    setQuoteError('');
    const timer = window.setTimeout(() => {
      requestRuntimeQuote(model.id, build.params, false)
        .then((result) => {
          if (!alive) return;
          setQuote(result);
          if (typeof result.balance === 'number') setBalance(result.balance);
        })
        .catch((error) => {
          if (!alive) return;
          setQuote(null);
          setQuoteError(asAppError(error).message);
        })
        .finally(() => {
          if (alive) setQuoting(false);
        });
    }, 400);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [previewMode, model?.id, build.ok, paramsKey, runtimeLoading, runtimeModel?.model_id, runtimeModel?.operational]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!quote) return;
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, [quote]);

  const quoteExpired = Boolean(quote && !previewMode && Date.parse(quote.expires_at) <= now);

  /* ---------------- suivi des tâches ---------------- */
  const active = ACTIVE_STATUSES.includes(status);

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const clearDemoTimers = useCallback(() => {
    for (const timer of demoTimers.current) window.clearTimeout(timer);
    demoTimers.current = [];
  }, []);

  useEffect(() => () => {
    stopPolling();
    clearDemoTimers();
  }, [stopPolling, clearDemoTimers]);

  const signOutputs = useCallback(async (list: RuntimeOutput[]) => {
    const urls: Record<string, string> = {};
    for (const output of list) {
      if (output.kind === 'file' && output.path) {
        try {
          urls[output.path] = output.url || await runtimeOutputUrl(output.path);
        } catch { /* le lien sera retenté au clic */ }
      }
    }
    setSigned((previous) => ({ ...previous, ...urls }));
  }, []);

  const pollOnce = useCallback(async (id: string) => {
    try {
      const state = await readRuntimeJob(id);
      setStatus(state.status);
      setErrorCode(state.error_code);
      if (!isTerminalRuntimeStatus(state.status)) return;
      stopPolling();
      if (state.status === 'succeeded') {
        const jobs = await refreshHistory();
        void refreshLibraryFiles();
        const job = jobs.find((entry) => entry.id === id);
        const list = runtimeOutputsOf(job);
        setOutputs(list);
        await signOutputs(list);
        if (activeRequestId) {
          const requestId = activeRequestId;
          void updateStudioContentRequest(requestId, 'completed', { jobId: id })
            .then((updated) => setContentRequests((previous) => previous.map((request) => request.id === updated.id ? updated : request)))
            .catch(() => { /* l'historique Studio reste la source de vérité */ });
          setActiveRequestId(null);
        }
        toast.success('Génération terminée.');
      } else {
        setRunError('La génération a échoué. Les crédits réservés ont été restitués.');
      }
      try { await refreshQuota(); } catch { /* solde secondaire */ }
    } catch { /* un tick peut échouer sans perdre la tâche */ }
  }, [refreshHistory, refreshLibraryFiles, refreshQuota, signOutputs, stopPolling, toast, activeRequestId]);

  const startPolling = useCallback((id: string) => {
    stopPolling();
    void pollOnce(id);
    pollRef.current = window.setInterval(() => void pollOnce(id), 4000);
  }, [pollOnce, stopPolling]);

  /* ---------------- actions ---------------- */
  const resetResult = useCallback(() => {
    if (pollRef.current !== null) return;
    setJobId(null);
    setStatus('');
    setErrorCode(null);
    setOutputs([]);
    setSigned({});
    setDemoResult(null);
    setDemoProgress(0);
    setRunError('');
  }, []);

  const selectEntry = (entryId: string) => {
    setActiveEntryId(entryId);
    setRailOpen(false);
    setRunError('');
    if (!active && !demoGenerating) {
      setJobId(null);
      setStatus('');
      setOutputs([]);
      setSigned({});
      setDemoResult(null);
      setDemoProgress(0);
    }
  };

  const selectModel = (modelId: string) => {
    setSelectedModelId(modelId);
    setRunError('');
    if (!active && !demoGenerating && pollRef.current === null) {
      setJobId(null);
      setStatus('');
      setOutputs([]);
      setSigned({});
      setDemoResult(null);
      setDemoProgress(0);
    }
  };

  const applyInspiration = (inspiration: Inspiration) => {
    if (!plan?.promptParam) {
      toast.info('Ce modèle n’attend pas de description écrite.');
      return;
    }
    setValue(plan.promptParam.key, inspiration.prompt);
    toast.info('Description d’exemple insérée. Modifiez-la avant de générer.');
  };

  const runDemoGeneration = () => {
    if (!model || !activeEntry) return;
    clearDemoTimers();
    const kind: DemoJob['kind'] = activeEntry.categoryId === 'image-generation' || activeEntry.categoryId === 'image-editing' ? 'image'
      : activeEntry.categoryId === 'audio' ? 'audio' : 'video';
    const poster = kind === 'image' ? '/studio-examples/cosmetique.jpg'
      : kind === 'audio' ? '/studio-examples/ecommerce.jpg' : '/studio-examples/mode.jpg';
    const job: DemoJob = {
      id: `apercu-job-${Date.now()}`,
      title: `${model.name} — ${activeEntry.label}`,
      modelId: model.id,
      status: 'succeeded',
      credits: quote?.credits ?? exampleQuoteCredits(model, values),
      createdAt: new Date().toISOString(),
      poster,
      kind,
    };
    setDemoGenerating(true);
    setDemoProgress(12);
    setDemoResult(null);
    setRunError('');
    demoTimers.current = [
      window.setTimeout(() => setDemoProgress(42), 450),
      window.setTimeout(() => setDemoProgress(74), 1000),
      window.setTimeout(() => {
        setDemoProgress(100);
        setDemoGenerating(false);
        setDemoResult(job);
        setDemoJobs((previous) => [job, ...previous]);
      }, 1700),
    ];
  };

  const issue = useMemo(() => {
    if (!model) return 'Choisissez une catégorie et un modèle pour commencer.';
    if (!previewMode) {
      if (runtimeLoading) return 'Vérification du modèle en cours…';
      if (runtimeError) return runtimeError;
      if (!runtimeModel || !runtimeModel.operational) return 'Ce modèle n’est pas encore ouvert à la génération.';
      if ((runtimeModel.blockers ?? []).length > 0) return 'Le serveur bloque ce modèle pour le moment.';
    }
    if (!build.ok) {
      const missing = build.missing.map((key) => requiredMissingLabel(model, key));
      if (missing.length) {
        if (plan?.promptParam && build.missing.includes(plan.promptParam.key)) {
          return 'Décrivez votre création pour obtenir le devis.';
        }
        return `Complétez : ${missing.join(', ')}.`;
      }
      return 'Certaines valeurs ne respectent pas le type déclaré par le modèle.';
    }
    if (quoting) return 'Calcul du devis en cours…';
    if (quoteError) return quoteError;
    if (!quote) return 'Devis indisponible pour le moment.';
    if (quoteExpired) return 'Devis expiré : relancez le calcul pour obtenir un prix à jour.';
    if ((balance ?? 0) < quote.credits) return 'Crédits insuffisants : rechargez votre solde.';
    if (demoGenerating || active) return 'Une génération est déjà en cours.';
    if (starting) return 'Démarrage en cours…';
    return '';
  }, [model, plan, previewMode, runtimeLoading, runtimeError, runtimeModel, build, quoting, quoteError, quote, quoteExpired, balance, demoGenerating, active, starting]);

  const onGenerate = async () => {
    if (!model || issue) {
      if (issue) toast.warning(issue);
      return;
    }
    if (previewMode) {
      runDemoGeneration();
      return;
    }
    if (!quote || !runtimeModel || !build.ok) return;
    setStarting(true);
    setRunError('');
    setErrorCode(null);
    setOutputs([]);
    setSigned({});
    setDemoResult(null);
    try {
      // Revalidation avant débit : le backend remesure le coût fournisseur.
      const fresh = await requestRuntimeQuote(model.id, build.params, true);
      setQuote(fresh);
      if (typeof fresh.balance === 'number') setBalance(fresh.balance);
      if (fresh.credits !== quote.credits) {
        setQuoteError(`Le coût a changé : ${fresh.credits} crédit${fresh.credits > 1 ? 's' : ''}. Confirmez le nouveau montant pour lancer.`);
        return;
      }
      const started = await startRuntimeJob(fresh.quote_id, newRuntimeRequestKey());
      setJobId(started.job_id);
      setStatus(started.status || 'queued');
      if (activeRequestId) {
        const requestId = activeRequestId;
        void updateStudioContentRequest(requestId, 'in_progress', { jobId: started.job_id })
          .then((updated) => setContentRequests((previous) => previous.map((request) => request.id === updated.id ? updated : request)))
          .catch(() => { /* le rattachement reste secondaire, la génération continue */ });
      }
      toast.info('Génération lancée. Le suivi continue automatiquement.');
      startPolling(started.job_id);
    } catch (error) {
      setRunError(asAppError(error).message);
    } finally {
      setStarting(false);
    }
  };

  const openJob = async (job: UniversalStudioJob) => {
    setJobId(job.id);
    setStatus(job.status);
    setErrorCode(job.error_code);
    setRunError('');
    const list = runtimeOutputsOf(job);
    setOutputs(list);
    await signOutputs(list);
    if (!isTerminalRuntimeStatus(job.status)) startPolling(job.id);
  };

  const openDemoJob = (job: DemoJob) => {
    if (job.status === 'failed') {
      setDemoResult(null);
      setRunError('La génération a échoué. Les crédits réservés ont été restitués.');
      return;
    }
    setDemoResult(job);
    setRunError('');
  };

  const handleExtendDone = async (id: string) => {
    setExtendSource(null);
    const jobs = await refreshHistory();
    void refreshLibraryFiles();
    const job = jobs.find((entry) => entry.id === id);
    if (job) {
      setJobId(job.id);
      setStatus(job.status);
      setErrorCode(job.error_code);
      setRunError('');
      const list = runtimeOutputsOf(job);
      setOutputs(list);
      await signOutputs(list);
    }
    toast.success('Extension terminée : la nouvelle vidéo est dans votre historique.');
  };

  const handlePreviewExtendDone = (result: { title: string; credits: number; modelName: string; sourceTitle: string; poster: string }) => {
    const job: DemoJob = {
      id: `apercu-ext-${Date.now()}`,
      title: result.title,
      modelId: 'extend-apercu',
      status: 'succeeded',
      credits: result.credits,
      createdAt: new Date().toISOString(),
      poster: result.poster,
      kind: 'video',
    };
    setDemoJobs((previous) => [job, ...previous]);
    setDemoResult(job);
    setExtendSource(null);
    toast.info('Prolongement d’exemple ajouté à l’historique.');
  };

  /* ---------------- dérivés d'affichage ---------------- */
  const formatValue = plan?.ratioParam ? String(values[plan.ratioParam.key] ?? '') : '';
  const resolutionValue = plan?.resolutionParam ? String(values[plan.resolutionParam.key] ?? '') : '';
  const promptValue = plan?.promptParam ? String(values[plan.promptParam.key] ?? '') : '';
  const requiredExtras = plan ? plan.extraParams.filter((param) => param.required) : [];
  const optionalBooleans = plan ? plan.extraParams.filter((param) => !param.required && param.type === 'boolean') : [];
  const primaryNumeric = plan ? plan.extraParams.filter((param) => !param.required && (param.type === 'int' || param.type === 'number')) : [];
  const advancedExtras = plan ? plan.extraParams.filter((param) => !param.required && param.type !== 'boolean' && param.type !== 'int' && param.type !== 'number') : [];
  const primaryExtras = [...requiredExtras, ...optionalBooleans, ...primaryNumeric];
  const filteredEntryModels = useMemo(() => {
    const needle = modelQuery.trim().toLocaleLowerCase('fr');
    if (!needle) return entryModels;
    return entryModels.filter((entryModel) => `${entryModel.name} ${entryModel.description} ${entryModel.id}`.toLocaleLowerCase('fr').includes(needle));
  }, [entryModels, modelQuery]);
  const shownModels = filteredEntryModels.slice(0, visibleModels);

  const quoteView = quote;
  const balanceValue = balance ?? 0;
  const creditsLabel = quote ? `${quote.credits} crédit${quote.credits > 1 ? 's' : ''}` : 'devis';
  const showResult = Boolean(demoResult) || (outputs.length > 0 && !active);
  const generatingNow = demoGenerating || active;
  const progress = demoGenerating ? demoProgress : active ? progressFor(status) : 100;
  const primaryOutput = outputs.find((output) => output.kind === 'file' && output.path);
  const signedUrl = primaryOutput?.path ? signed[primaryOutput.path] ?? primaryOutput.url ?? '' : '';
  const StageIcon = activeEntry ? entryIcon(activeEntry) : Sparkles;
  const activeCopy = activeEntry ? promptCopy(activeEntry, model) : null;
  const historyJobs = previewMode ? [] : history;
  const aucunModele = entries.length > 0 && entries.every((entry) => entry.models.length === 0);
  const pendingRequest = previewMode ? null : contentRequests.find((request) => request.status === 'submitted') ?? null;

  /* ---------------- Extend contextuel sur un résultat vidéo ---------------- */
  const resultVideo = outputs.find((output) => output.kind === 'file' && (output.mime ?? '').startsWith('video/') && output.path) ?? null;
  const demoVideo = previewMode && demoResult?.kind === 'video' ? demoResult : null;
  const sourceVideoItem = useMemo(
    () => (resultVideo?.path ? libraryFiles.find((file) => file.storage_path === resultVideo.path) ?? null : null),
    [resultVideo?.path, libraryFiles],
  );
  useEffect(() => {
    if (previewMode || !resultVideo?.path || !sourceVideoItem) {
      setExtendCandidates([]);
      return;
    }
    let alive = true;
    listRuntimeExtensionModels(sourceVideoItem.id)
      .then((list) => { if (alive) setExtendCandidates(list); })
      .catch(() => { if (alive) setExtendCandidates([]); });
    return () => { alive = false; };
  }, [previewMode, resultVideo?.path, sourceVideoItem?.id]);
  const usableExtend = extendCandidates.filter((entry) => entry.enabled && entry.access_confirmed && entry.source_ready !== false);
  const canExtendResult = previewMode
    ? Boolean(demoVideo && extendTools.length > 0)
    : Boolean(resultVideo && sourceVideoItem && usableExtend.length > 0);

  const openExtend = () => {
    if (previewMode) {
      if (!demoVideo) return;
      setExtendSource({ preview: true, title: demoVideo.title, poster: demoVideo.poster, modelId: demoVideo.modelId });
      return;
    }
    if (!resultVideo || !sourceVideoItem) return;
    const title = history.find((job) => job.id === jobId)?.display_name ?? 'Vidéo générée';
    setExtendSource({ preview: false, fileId: sourceVideoItem.id, title });
  };

  const quoteInfoFor = (entryModel: CatalogueModel): { label: string; state: 'idle' | 'loading' | 'ready' | 'unavailable' } => {
    const draft = initialDraft(entryModel);
    const built = buildModelParams(entryModel, draft);
    if (!built.ok) return { label: 'Devis après saisie des champs requis', state: 'idle' };
    if (previewMode) {
      const credits = exampleQuoteCredits(entryModel, draft);
      return { label: `Exemple · ${credits} crédit${credits > 1 ? 's' : ''}`, state: 'ready' };
    }
    const item = catalogQuotes[entryModel.id];
    if (item?.available && typeof item.credits === 'number') {
      const control = durationControl(entryModel);
      const suffix = control ? ` pour ${durationText(entryModel, draft)}` : '';
      return { label: `${item.credits} crédit${item.credits > 1 ? 's' : ''}${suffix}`, state: 'ready' };
    }
    if (item && !item.available) {
      const reason = item.reason === 'MODEL_NOT_OPERATIONAL' ? 'modèle non vérifié'
        : item.reason === 'PARAMETER_INVALID' ? 'paramètres non pris en charge'
          : item.reason === 'PRIVATE_UPLOAD_REQUIRED' ? 'fichier requis'
            : 'devis indisponible';
      return { label: `Devis indisponible (${reason})`, state: 'unavailable' };
    }
    if (catalogQuotesLoading) return { label: 'Calcul du devis…', state: 'loading' };
    return { label: 'Devis indisponible', state: 'unavailable' };
  };

  if (loading || publies === null || selection === null) {
    return (
      <div className="stx min-h-[80dvh]" data-testid="studio-workspace">
        <div className="mx-auto flex max-w-4xl flex-col items-center justify-center gap-3 px-4 py-24 text-center">
          <span className="h-7 w-7 animate-spin rounded-full border-2 border-[#22D3EE]/25 border-t-[#22D3EE]" />
          <p className="text-[13px] text-[#8c99a4]">Préparation du Studio…</p>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'stx flex flex-col min-h-dvh lg:min-h-0 lg:overflow-hidden',
        previewMode ? 'lg:h-dvh' : 'lg:h-[calc(100dvh-4rem)]',
      )}
      data-testid="studio-workspace"
    >
      {previewMode && (
        <div className="stx-banner-preview flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-[11px] text-[#A5F3FC] sm:px-6">
          <p className="flex items-center gap-2">
            <span className="grid h-6 w-6 place-items-center rounded-lg border border-[#22D3EE]/30 bg-[#22D3EE]/10"><Sparkles size={12} /></span>
            <span><b className="font-semibold text-white">Aperçu visuel du Studio</b> · catalogue commercial réel, aucune génération réelle, aucun débit.</span>
          </p>
          <span className="rounded-full border border-white/10 bg-black/20 px-2.5 py-1 text-[10px] text-[#c6f6ff]">SORAHNEX · refonte UX/UI</span>
        </div>
      )}

      {railOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm lg:hidden" onMouseDown={() => setRailOpen(false)}>
          <aside
            className="flex h-full w-[min(88vw,300px)] flex-col overflow-hidden border-r border-white/10 bg-[#06090b] px-3 py-4"
            onMouseDown={(event) => event.stopPropagation()}
            data-testid="studio-rail-mobile"
          >
            <RailContent
              entries={visibleLibrary}
              activeId={activeEntry?.id ?? ''}
              onSelect={selectEntry}
              query={railQuery}
              onQuery={setRailQuery}
              balance={balance}
              preview={previewMode}
            />
          </aside>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {/* Bibliothèque verticale de catégories */}
        <aside
          data-testid="monteur-selecteur"
          aria-label="Bibliothèque de catégories"
          className="stx-rail stx-scroll hidden w-[248px] shrink-0 flex-col overflow-y-auto px-3 py-4 lg:flex"
        >
          <RailContent
            entries={visibleLibrary}
            activeId={activeEntry?.id ?? ''}
            onSelect={selectEntry}
            query={railQuery}
            onQuery={setRailQuery}
            balance={balance}
            preview={previewMode}
          />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Barre mobile : catégories, modèle courant, solde */}
          <div className="flex items-center gap-2 border-b border-white/[0.06] bg-[#06090b]/90 px-3 py-2.5 backdrop-blur lg:hidden">
            <button
              type="button"
              onClick={() => setRailOpen(true)}
              className="stx-btn-ghost min-h-10 shrink-0 px-3"
              aria-label="Ouvrir les catégories"
              aria-expanded={railOpen}
              data-testid="monteur-basculer-categories"
            >
              <SlidersHorizontal size={14} /> Catégories
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12px] font-medium text-white">{activeEntry?.label ?? 'Studio'}</p>
              <p className="truncate text-[10px] text-[#7b8792]">{model?.name ?? 'Choisissez un modèle'}</p>
            </div>
            <span className="stx-chip stx-chip-cyan shrink-0"><Coins size={11} /> {balanceValue}</span>
          </div>

          <div className="stx-scroll min-w-0 flex-1 lg:overflow-y-auto">
            <div className="mx-auto w-full max-w-[1500px] px-4 pb-36 pt-4 sm:px-6 sm:pb-10 lg:pb-10 lg:pt-6">
              {/* En-tête de catégorie : titre + explication courte */}
              <header className="flex flex-wrap items-end justify-between gap-4">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.2em] text-[#67E8F9]/80">
                    <Sparkles size={12} /> Studio{activeEntry?.videoMode ? ' · Vidéo' : ''}
                  </p>
                  <h1 className="mt-2 text-[28px] font-semibold leading-tight tracking-[-0.03em] text-white sm:text-[34px]">
                    {activeEntry?.label ?? 'Créer'}
                  </h1>
                  <p className="mt-2 max-w-2xl text-[12.5px] leading-relaxed text-[#8c99a4]">
                    {activeEntry?.description ?? 'Choisissez une catégorie dans la bibliothèque de gauche pour afficher ses modèles et ses réglages.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {activeEntry && (
                    <span className="stx-chip stx-chip-cyan" data-testid="studio-category-count">
                      {activeEntry.models.length} modèle{activeEntry.models.length > 1 ? 's' : ''} sélectionné{activeEntry.models.length > 1 ? 's' : ''}
                    </span>
                  )}
                  {activeEntry && (
                    <span
                      className={cn('stx-chip', activeEntry.preparing && 'stx-chip-warn')}
                      data-testid="studio-category-state"
                    >
                      {activeEntry.preparing ? 'Sélection en préparation' : 'Sélection commerciale'}
                    </span>
                  )}
                  {previewMode ? (
                    <span className="stx-chip">Aperçu visuel</span>
                  ) : (
                    <>
                      <span className="stx-chip" data-testid="studio-operational-count">
                        <ShieldCheck size={11} /> {modelsValides.length} opérationnel{modelsValides.length > 1 ? 's' : ''}
                      </span>
                      <Link to="/app/studio/boutique" className="stx-btn-ghost min-h-8 px-3 text-[11px]">
                        <Film size={11} /> Catalogue complet
                      </Link>
                    </>
                  )}
                </div>
              </header>

              <div className="mt-4">
                <HelpHint title="Comment créer une vidéo avec le Studio">
                  <p><strong className="text-white">1. Choisissez une catégorie</strong> dans la bibliothèque (à gauche sur ordinateur, bouton « Catégories » sur mobile), puis <strong className="text-white">un modèle</strong> : seuls les modèles validés techniquement sont marqués « opérationnels » et utilisables.</p>
                  <p className="mt-2"><strong className="text-white">2. Décrivez votre création</strong> et réglez les paramètres proposés (format, durée, fichiers de référence…). Le <strong className="text-white">devis en crédits</strong> s’affiche avant tout lancement : aucun crédit n’est débité sans votre confirmation.</p>
                  <p className="mt-2"><strong className="text-white">3. Confirmez</strong>, puis suivez l’avancement ici même. Le résultat terminé se retrouve dans <strong className="text-white">Projets → Créations enregistrées</strong>, où vous pourrez le lire, le télécharger et le continuer.</p>
                  <p className="mt-2">Si un modèle n’est pas encore vérifié, il reste visible dans le catalogue mais ne peut pas être lancé : c’est une protection, pas un blocage — votre solde n’est jamais débité pour une génération impossible.</p>
                </HelpHint>
              </div>

              {pendingRequest && (
                <section
                  data-testid="studio-content-request"
                  aria-label="Demande de contenu reçue"
                  className="mt-5 rounded-2xl border border-violet-400/25 bg-violet-400/[0.06] px-4 py-3 text-[12px] leading-relaxed text-violet-100"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-violet-200/80">
                        Demande de contenu · {pendingRequest.source === 'business_grow' ? 'SORAHNEX Grow' : 'Studio'}
                      </p>
                      <p className="mt-1 text-[12.5px] font-semibold text-white">Brief reçu par l’API sécurisée</p>
                      <p className="mt-1 line-clamp-2 text-[11.5px] text-violet-100/80">
                        {requestSummary(pendingRequest) || 'Brief sans résumé.'}
                      </p>
                      <p className="mt-1 text-[10.5px] text-violet-200/70">
                        Aucun débit automatique : le devis et la validation restent dans Studio.
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <button type="button" onClick={() => applyContentRequest(pendingRequest)} className="stx-btn-ghost min-h-9 px-3 text-[11px]">
                        <Check size={12} /> Utiliser le brief
                      </button>
                      <button type="button" onClick={() => ignoreContentRequest(pendingRequest)} className="stx-btn-ghost min-h-9 px-3 text-[11px]">
                        Ignorer
                      </button>
                    </div>
                  </div>
                </section>
              )}

              {activeEntry?.preparing && (
                <div
                  role="status"
                  data-testid="studio-selection-insuffisante"
                  className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-amber-400/25 bg-amber-400/[0.06] px-4 py-3 text-[12px] leading-relaxed text-amber-200"
                >
                  <AlertCircle size={14} className="shrink-0" />
                  <span>
                    <b className="font-semibold text-amber-100">Sélection en préparation</b> — {activeEntry.models.length} modèle{activeEntry.models.length > 1 ? 's' : ''} réel{activeEntry.models.length > 1 ? 's' : ''} sur {activeEntry.minimum} minimum{activeEntry.minimum > 1 ? 's' : ''}.
                    {activeEntry.totalInventory > activeEntry.models.length ? ` Inventaire réel : ${activeEntry.totalInventory} modèles.` : ''} Aucun modèle fictif n’est ajouté.
                  </span>
                </div>
              )}

              {loadError && (
                <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-400/25 bg-rose-400/[0.06] px-4 py-3 text-[12px] text-rose-200">
                  <span>{loadError}</span>
                  <button type="button" onClick={() => void load()} className="stx-btn-ghost min-h-8"><RefreshCw size={12} /> Réessayer</button>
                </div>
              )}

              {publicationError && (
                <div role="alert" data-testid="monteur-publication-erreur" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/25 bg-amber-400/[0.06] px-4 py-3 text-[12px] leading-relaxed text-amber-200">
                  <span>{publicationError}</span>
                  <button type="button" onClick={() => void loadPublication()} className="stx-btn-ghost min-h-8"><RefreshCw size={12} /> Réessayer</button>
                </div>
              )}

              {aucunModele && !loadError && !publicationError && (
                <div role="status" data-testid="monteur-catalogue-vide" className="mt-5 rounded-2xl border border-[#22D3EE]/20 bg-[#22D3EE]/[0.04] p-5 text-center">
                  <p className="text-[13px] font-semibold text-white">Catalogue en préparation</p>
                  <p className="mx-auto mt-1.5 max-w-lg text-[11.5px] leading-relaxed text-[#8c99a4]">
                    La sélection commerciale n’est pas encore disponible. Aucun modèle n’est proposé et aucune
                    génération n’est possible pour le moment.
                  </p>
                </div>
              )}

              {activeEntry && (
                <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(300px,340px)] xl:grid-cols-[minmax(0,1fr)_minmax(340px,380px)]">
                  {/* Zone centrale : description, références importées (l'aperçu suit dans la scène) */}
                  <div className="order-1 min-w-0 space-y-4 lg:col-start-1 lg:row-start-1" data-testid="studio-creation">
                    {model && plan && (
                      <>
                        {/* Description / instruction adaptée à la catégorie */}
                        {plan.promptParam ? (
                          <section className="stx-panel stx-prompt p-4 sm:p-5" data-testid="studio-prompt">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <label htmlFor={`studio-${plan.promptParam.key}`} className="flex items-center gap-1.5 text-[13.5px] font-semibold text-white">
                                  {activeCopy?.title}
                                  {plan.promptParam.required ? <span className="text-[#67E8F9]">*</span> : null}
                                </label>
                                <p className="mt-1 text-[11.5px] leading-relaxed text-[#8c99a4]">{activeCopy?.help}</p>
                              </div>
                              <span className="shrink-0 text-[10.5px] tabular-nums text-[#7b8792]">{promptValue.length}/4000</span>
                            </div>
                            <AutoTextarea
                              id={`studio-${plan.promptParam.key}`}
                              data-testid="monteur-prompt"
                              minRows={6} maxRows={14}
                              maxLength={4000}
                              value={promptValue}
                              disabled={starting}
                              onChange={(event) => setValue(plan.promptParam!.key, event.target.value)}
                              placeholder={activeCopy?.placeholder}
                              className="stx-input stx-prompt-zone mt-3 min-h-[148px] text-base leading-relaxed sm:text-[13.5px]"
                            />
                            {activeEntry.videoMode && (
                              <div className="mt-3.5">
                                <p className="stx-label">Exemples de prompts</p>
                                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                                  {INSPIRATIONS.map((inspiration) => (
                                    <button
                                      key={inspiration.label}
                                      type="button"
                                      data-testid={`studio-inspiration-${inspiration.label}`}
                                      onClick={() => applyInspiration(inspiration)}
                                      className="group relative overflow-hidden rounded-xl border border-white/[0.08] bg-black/40 text-left transition hover:border-[#22D3EE]/40"
                                    >
                                      <img
                                        src={inspiration.src}
                                        alt={`Exemple ${inspiration.label} — image de démonstration`}
                                        loading="lazy"
                                        className="h-16 w-full object-cover opacity-80 transition group-hover:opacity-100"
                                      />
                                      <span className="absolute left-1.5 top-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[8.5px] uppercase tracking-wide text-white/80">Démo</span>
                                      <span className="block px-2 py-1.5 text-[11px] font-medium text-white/85">{inspiration.label}</span>
                                    </button>
                                  ))}
                                </div>
                                <p className="mt-2 text-[10.5px] leading-relaxed text-[#6f7c87]">Un clic insère un exemple de description. Modifiez-le avant de générer.</p>
                              </div>
                            )}
                          </section>
                        ) : (
                          <p className="rounded-2xl border border-dashed border-white/[0.08] px-4 py-3 text-[11.5px] text-[#7b8792]">
                            Ce modèle fonctionne sans description écrite.
                          </p>
                        )}

                        {/* Références importées et liens publics déclarés par la fiche */}
                        {(plan.mediaParams.length > 0 || plan.publicLinkParams.length > 0) && (
                          <section className="stx-panel p-4 sm:p-4.5" data-testid="monteur-entree-media">
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <h2 className="text-[13px] font-semibold text-white">
                                  {plan.publicLinkParams.length > 0 ? 'Lien public requis'
                                    : plan.mediaParams.some((entry) => entry.kind === 'video') ? 'Vidéo source'
                                      : plan.mediaParams.some((entry) => entry.kind === 'audio') ? 'Audio de référence'
                                        : 'Images de référence'}
                                </h2>
                                <p className="mt-0.5 text-[11px] text-[#7b8792]">
                                  {plan.publicLinkParams.length > 0
                                    ? 'Le fournisseur attend une archive HTTPS publique ; SORAHNEX ne la télécharge pas.'
                                    : 'Vos fichiers restent privés. Aucune URL à saisir.'}
                                </p>
                              </div>
                            </div>
                            {plan.mediaParams.length > 0 && (
                              <div className={cn('mt-3 grid gap-2.5', plan.mediaParams.length > 1 && 'sm:grid-cols-2')}>
                                {plan.mediaParams.map(({ param, label }) => {
                                  const raw = values[param.key];
                                  const fileValue = Array.isArray(raw) ? raw.map(String) : typeof raw === 'string' ? raw : undefined;
                                  return (
                                    <FileField
                                      key={param.key}
                                      param={{ ...param, label }}
                                      value={fileValue}
                                      multiple={param.type === 'array'}
                                      onChange={(next) => setValue(param.key, next)}
                                      error={build.errors[param.key]}
                                    />
                                  );
                                })}
                              </div>
                            )}
                            {plan.publicLinkParams.length > 0 && (
                              <div className={cn('mt-3 space-y-3', plan.mediaParams.length > 0 && 'border-t border-white/[0.06] pt-3')}>
                                {plan.publicLinkParams.map((param) => {
                                  const label = /^(?:dataset|data)$/i.test(param.key) ? 'URL ZIP du jeu de données' : friendlyLabel(param);
                                  return (
                                    <label key={param.key} className="block" data-testid={`monteur-public-link-${param.key}`}>
                                      <span className="stx-label">{label}{param.required ? ' *' : ''}</span>
                                      <input
                                        type="text"
                                        inputMode="url"
                                        autoComplete="off"
                                        spellCheck={false}
                                        className="stx-input mt-1.5 min-h-11 py-2.5"
                                        placeholder="https://…/archive.zip"
                                        value={typeof values[param.key] === 'string' ? String(values[param.key]) : ''}
                                        disabled={starting || active}
                                        onChange={(event) => setValue(param.key, event.target.value)}
                                      />
                                      <p className="mt-1 text-[10.5px] leading-snug text-[#7b8792]">
                                        Lien HTTPS public direct vers une archive ZIP (hôte public, sans identifiant ni port).
                                      </p>
                                      {build.errors[param.key] ? (
                                        <p role="alert" className="mt-1 text-[11px] text-rose-300">{build.errors[param.key]}</p>
                                      ) : null}
                                    </label>
                                  );
                                })}
                              </div>
                            )}
                          </section>
                        )}
                      </>
                    )}
                  </div>

                  {/* Colonne de droite : modèle actif, modèles, paramètres, devis et génération */}
                  <div className="order-3 flex flex-col gap-3.5 lg:sticky lg:top-4 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:max-h-[calc(100dvh-14rem)] lg:min-h-0 lg:self-start" data-testid="studio-composer">
                    <div className="stx-scroll min-h-0 space-y-3.5 lg:flex-1 lg:overflow-y-auto lg:pr-1.5">
                    {/* Modèle sélectionné, clairement identifiable */}
                    {model && (
                      <section className="stx-panel p-3.5" data-testid="studio-modele-actif">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="stx-label text-[#A5F3FC]/80">Modèle sélectionné</p>
                            <p className="mt-1 truncate text-[14px] font-semibold leading-tight text-white">{model.name}</p>
                          </div>
                          <ModelStatusBadge status={model.commercialStatus} className="shrink-0" />
                        </div>
                        {model.description ? (
                          <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-[#8c99a4]">{model.description}</p>
                        ) : null}
                        {summary && (
                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            <span className="stx-chip"><Clock3 size={10} /> {summary.duration}</span>
                            {summary.formats.slice(0, 3).map((format) => <span key={format} className="stx-chip">{format}</span>)}
                            {summary.formats.length > 3 && <span className="stx-chip">+{summary.formats.length - 3}</span>}
                            {summary.resolutions.slice(0, 2).map((resolution) => <span key={resolution} className="stx-chip">{resolution}</span>)}
                            {summary.inputs.filter((input) => input !== 'prompt').map((input) => (
                              <span key={input} className="stx-chip stx-chip-cyan">
                                {input === 'image' ? 'Image' : input === 'video' ? 'Vidéo' : 'Audio'}
                              </span>
                            ))}
                          </div>
                        )}
                      </section>
                    )}

                    {/* 1. Sélection du modèle */}
                    <section className="stx-panel p-4" data-testid="studio-modeles">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h2 className="text-[13px] font-semibold text-white">Modèle</h2>
                          <p className="mt-0.5 text-[11px] text-[#7b8792]">Choisissez le moteur adapté à votre création.</p>
                        </div>
                        <span className="stx-chip shrink-0">{activeEntry.models.length}</span>
                      </div>
                      {activeEntry.models.length > 6 && (
                        <label className="relative mt-3 block">
                          <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#5f6c77]" />
                          <input
                            value={modelQuery}
                            onChange={(event) => { setModelQuery(event.target.value); setVisibleModels(6); }}
                            placeholder="Filtrer les modèles…"
                            aria-label="Filtrer les modèles"
                            className="stx-input min-h-11 py-2.5 pl-8 text-base sm:text-[12px]"
                          />
                        </label>
                      )}
                      <div className="mt-3 grid grid-cols-1 gap-1.5">
                        {shownModels.map((entryModel) => {
                          const quoteInfo = quoteInfoFor(entryModel);
                          return (
                            <ModelCard
                              key={entryModel.id}
                              model={entryModel}
                              active={entryModel.id === model?.id}
                              onSelect={selectModel}
                              quoteLabel={quoteInfo.label}
                              quoteState={quoteInfo.state}
                            />
                          );
                        })}
                        {filteredEntryModels.length === 0 && (
                          <p className="rounded-xl border border-dashed border-white/10 px-3 py-4 text-[11.5px] leading-relaxed text-[#7b8792]" data-testid="studio-category-vide">
                            {activeEntry.models.length === 0
                              ? 'Sélection en préparation : aucun modèle réel n’est encore retenu pour cette catégorie.'
                              : 'Aucun modèle ne correspond à ce filtre.'}
                          </p>
                        )}
                      </div>
                      {filteredEntryModels.length > visibleModels && (
                        <button type="button" onClick={() => setVisibleModels((count) => count + 8)} className="stx-btn-ghost mt-3 w-full text-[11.5px]">
                          Afficher plus de modèles ({filteredEntryModels.length - visibleModels})
                        </button>
                      )}
                    </section>

                    {model && plan && (
                      <>
                        {/* 2. Réglages propres au modèle */}
                        {(durationCtl || plan.ratioParam || plan.resolutionParam || plan.extraParams.length > 0) && (
                          <section className="stx-panel p-4" data-testid="studio-reglages">
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <h2 className="text-[13px] font-semibold text-white">Réglages du modèle</h2>
                                <p className="mt-0.5 text-[11px] text-[#7b8792]">Uniquement les options prises en charge par ce modèle.</p>
                              </div>
                              <SlidersHorizontal size={14} className="shrink-0 text-[#5f6c77]" />
                            </div>
                            <div className="mt-4 space-y-4">
                              {durationCtl && (
                                <DurationPicker
                                  control={durationCtl}
                                  value={values[durationCtl.field]}
                                  disabled={starting || active}
                                  onChange={(next) => setValue(durationCtl.field, next)}
                                />
                              )}
                              {plan.resolutionParam && (
                                <ChoiceChips
                                  testId="studio-resolution"
                                  label={friendlyLabel(plan.resolutionParam)}
                                  options={optionsOf(plan.resolutionParam)}
                                  value={resolutionValue}
                                  disabled={starting || active}
                                  onChange={(next) => setValue(plan.resolutionParam!.key, next)}
                                />
                              )}
                              {plan.ratioParam && (
                                <ChoiceChips
                                  testId="studio-format"
                                  label={friendlyLabel(plan.ratioParam)}
                                  options={optionsOf(plan.ratioParam)}
                                  value={formatValue}
                                  disabled={starting || active}
                                  onChange={(next) => setValue(plan.ratioParam!.key, next)}
                                />
                              )}
                              {primaryExtras.map((param) => (
                                <ExtraField
                                  key={param.key}
                                  param={param}
                                  value={values[param.key]}
                                  error={build.errors[param.key]}
                                  disabled={starting || active}
                                  onChange={(next) => setValue(param.key, next)}
                                />
                              ))}
                              {advancedExtras.length > 0 && (
                                <div>
                                  <button
                                    type="button"
                                    onClick={() => setShowAdvanced((open) => !open)}
                                    aria-expanded={showAdvanced}
                                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5 text-left text-[12px] font-medium text-[#c3ccd4] transition hover:border-[#22D3EE]/30 hover:text-white"
                                  >
                                    <span>Options avancées ({advancedExtras.length})</span>
                                    <ChevronDown size={14} className={cn('transition', showAdvanced && 'rotate-180')} />
                                  </button>
                                  {showAdvanced && (
                                    <div className="mt-3 space-y-3">
                                      {advancedExtras.map((param) => (
                                        <ExtraField
                                          key={param.key}
                                          param={param}
                                          value={values[param.key]}
                                          error={build.errors[param.key]}
                                          disabled={starting || active}
                                          onChange={(next) => setValue(param.key, next)}
                                        />
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </section>
                        )}

                      </>
                    )}
                    </div>

                    {/* 5-6. Devis exact en crédits et génération : épinglés en bas de la colonne, sans masquer les réglages */}
                    {model && plan && (
                      <div className="shrink-0 space-y-2.5 lg:rounded-2xl lg:border lg:border-white/[0.06] lg:bg-[#050607]/95 lg:p-2.5">
                          <QuotePanel
                            preview={previewMode}
                            quoting={quoting}
                            quote={quoteView}
                            error={quoteError}
                            modelName={model.name}
                            duration={durationText(model, values)}
                            format={formatValue}
                            resolution={resolutionValue}
                            balance={balanceValue}
                            expiresAt={quote && !previewMode ? formatExpiry(quote.expires_at) : ''}
                          />

                          {quoteError && quote && (
                            <p role="alert" className="rounded-xl border border-amber-400/25 bg-amber-400/[0.06] px-3 py-2 text-[11.5px] leading-relaxed text-amber-200">
                              {quoteError}
                            </p>
                          )}

                          <div className="space-y-2">
                            <button
                              type="button"
                              data-testid="monteur-generer"
                              className="stx-btn-primary"
                              disabled={Boolean(issue)}
                              onClick={() => void onGenerate()}
                            >
                              {starting || demoGenerating
                                ? <Loader2 size={17} className="animate-spin" />
                                : <Wand2 size={16} />}
                              {starting || demoGenerating ? 'Préparation…' : `Générer · ${creditsLabel}`}
                            </button>
                            {issue && (
                              <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-[#b7c2cb]" data-testid="studio-issue">
                                <AlertCircle size={12} className="mt-0.5 shrink-0 text-[#67E8F9]/80" /> {issue}
                              </p>
                            )}
                            <p className="text-center text-[10.5px] leading-relaxed text-[#5f6c77]">
                              {previewMode
                                ? 'Aperçu visuel : aucune génération réelle, aucun débit.'
                                : 'Aucun débit avant confirmation du devis.'}
                            </p>
                          </div>
                      </div>
                    )}
                  </div>

                  {/* Grande zone d'aperçu et résultat (l'historique suit sur mobile) */}
                  <div className="order-2 min-w-0 space-y-5 lg:col-start-1 lg:row-start-2" data-testid="studio-stage">
                    <section className="stx-stage" data-testid="monteur-apercu" aria-label="Aperçu de la création">
                      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3 sm:px-5">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="h-2 w-2 shrink-0 rounded-full bg-[#22D3EE] shadow-[0_0_12px_rgba(34,211,238,0.9)]" />
                          <p className="truncate text-[12.5px] font-medium text-white">{model ? model.name : 'Espace de création'}</p>
                          {activeEntry && <span className="stx-chip hidden sm:inline-flex">{activeEntry.label}</span>}
                        </div>
                        <div className="flex items-center gap-1.5">
                          {model && <span className="stx-chip">{formatValue || 'Format modèle'}</span>}
                          {model && durationCtl && <span className="stx-chip">{durationText(model, values)}</span>}
                        </div>
                      </div>

                      <div className="stx-stage-grid relative flex min-h-[340px] items-center justify-center p-4 sm:min-h-[440px] sm:p-6 xl:min-h-[500px]">
                        {generatingNow && (
                          <div className="animate-fadeUp w-full max-w-xl text-center">
                            <div className="relative mx-auto mb-5 grid h-20 w-20 place-items-center">
                              <span className="absolute inset-0 rounded-full border border-[#22D3EE]/20" />
                              <span className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-[#22D3EE]" />
                              <Wand2 size={26} className="text-[#67E8F9]" />
                            </div>
                            <h2 className="text-[20px] font-semibold text-white">
                              {previewMode ? 'Aperçu de la génération' : 'Génération en cours'}
                            </h2>
                            <p className="mx-auto mt-2 max-w-md text-[12.5px] leading-relaxed text-[#8c99a4]">
                              {previewMode
                                ? 'Simulation visuelle pour l’aperçu : aucune génération réelle, aucun débit.'
                                : 'Le suivi se poursuit côté serveur, même si vous fermez cette page.'}
                            </p>
                            <div className="mx-auto mt-5 max-w-md">
                              <div className="flex items-center justify-between text-[11px] text-[#8c99a4]">
                                <span>{previewMode ? 'Aperçu' : (STATUS_LABELS[status] ?? (status || 'Préparation'))}</span>
                                <span className="tabular-nums">{progress}%</span>
                              </div>
                              <div className="stx-progress mt-2"><div className="stx-progress-bar" style={{ width: `${progress}%` }} /></div>
                              <div className="mt-3 grid grid-cols-4 gap-2 text-[10px]">
                                {['Mise en file', 'Préparation', 'Génération', 'Résultat'].map((label, index) => (
                                  <span
                                    key={label}
                                    className={cn(
                                      'rounded-lg border px-1.5 py-1.5 text-center transition',
                                      progress >= (index + 1) * 25
                                        ? 'border-[#22D3EE]/30 bg-[#22D3EE]/10 text-[#A5F3FC]'
                                        : 'border-white/[0.06] text-[#5f6c77]',
                                    )}
                                  >
                                    {label}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}

                        {!generatingNow && showResult && (
                          demoResult ? (
                            <div className="animate-fadeUp w-full max-w-3xl">
                              <div className="relative mx-auto overflow-hidden rounded-2xl border border-white/10 bg-black">
                                <img
                                  src={demoResult.poster}
                                  alt={`Exemple de résultat — ${demoResult.title}`}
                                  className="mx-auto max-h-[440px] w-full object-cover"
                                />
                                {demoResult.kind === 'video' && (
                                  <span className="absolute inset-0 grid place-items-center bg-gradient-to-t from-black/60 via-black/10 to-transparent">
                                    <span className="grid h-16 w-16 place-items-center rounded-full border border-white/30 bg-black/50 text-white backdrop-blur">
                                      <Play size={24} />
                                    </span>
                                  </span>
                                )}
                                <span className="stx-chip stx-chip-cyan absolute left-3 top-3">Exemple · aperçu</span>
                              </div>
                              <p className="mt-3 text-center text-[11px] text-[#7b8792]">
                                {demoResult.title} · {demoResult.credits} crédit{demoResult.credits > 1 ? 's' : ''} · résultat d’exemple
                              </p>
                            </div>
                          ) : (
                            <RuntimeOutputsView outputs={outputs} signed={signed} />
                          )
                        )}

                        {!generatingNow && !showResult && runError && (
                          <div className="animate-fadeUp mx-auto max-w-md text-center" role="alert" data-testid="studio-error">
                            <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-rose-400/25 bg-rose-400/10 text-rose-300">
                              <AlertCircle size={24} />
                            </span>
                            <h2 className="mt-4 text-[18px] font-semibold text-white">Génération interrompue</h2>
                            <p className="mt-2 text-[12.5px] leading-relaxed text-rose-200">{runError}</p>
                            {errorCode && <p className="mt-1 text-[10.5px] text-[#7b8792]">Code : {errorCode}</p>}
                            <button type="button" className="stx-btn-ghost mx-auto mt-4" onClick={resetResult}>
                              <RotateCcw size={12} /> Réessayer
                            </button>
                          </div>
                        )}

                        {!generatingNow && !showResult && !runError && (
                          <div className="animate-fadeUp w-full max-w-2xl text-center">
                            <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl border border-[#22D3EE]/25 bg-[#22D3EE]/[0.08] text-[#67E8F9]">
                              <StageIcon size={26} />
                            </span>
                            <p className="mt-4 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#67E8F9]/75">
                              {activeEntry ? activeEntry.label : 'SORAHNEX Studio'}
                            </p>
                            <h2 className="mt-2 text-[24px] font-semibold leading-tight tracking-tight text-white sm:text-[28px]">
                              {model
                                ? (summary?.inputs.includes('audio') && !summary.inputs.includes('image') && !summary.inputs.includes('video')
                                  ? 'Votre audio apparaîtra ici'
                                  : activeEntry?.videoMode ? 'Votre vidéo apparaîtra ici' : 'Votre création apparaîtra ici')
                                : 'Choisissez une catégorie et un modèle'}
                            </h2>
                            <p className="mx-auto mt-2.5 max-w-md text-[12.5px] leading-relaxed text-[#8c99a4]">
                              {model
                                ? 'Complétez la description et les réglages, vérifiez le devis puis lancez la génération.'
                                : 'Sélectionnez une fonction dans la bibliothèque de gauche pour afficher ses modèles et ses réglages.'}
                            </p>
                            {!model && <p className="mt-4 text-[12px] text-[#9aa7b2]">Choisissez un modèle</p>}
                          </div>
                        )}
                      </div>

                      {!generatingNow && showResult && (
                        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] bg-black/20 px-4 py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            {demoResult ? (
                              <span className="stx-chip stx-chip-cyan"><Check size={11} /> Résultat d’exemple</span>
                            ) : (
                              <>
                                {signedUrl && (
                                  <a href={signedUrl} download={`sorahnex-${jobId?.slice(0, 8) ?? 'creation'}`} className="stx-btn-ghost">
                                    <Download size={12} /> Télécharger
                                  </a>
                                )}
                                {signedUrl && (
                                  <a href={signedUrl} target="_blank" rel="noreferrer" className="stx-btn-ghost">
                                    <ExternalLink size={12} /> Ouvrir
                                  </a>
                                )}
                                {signedUrl && (
                                  <button type="button" className="stx-btn-ghost" onClick={() => envoyerVersReseauxSociaux('', signedUrl)}>
                                    <Send size={12} /> Publier sur les réseaux
                                  </button>
                                )}
                              </>
                            )}
                            <button type="button" className="stx-btn-ghost" onClick={resetResult}>
                              <RotateCcw size={12} /> Réutiliser les réglages
                            </button>
                            {canExtendResult && (
                              <button type="button" data-testid="studio-extend-action" className="stx-btn-ghost" onClick={openExtend}>
                                <Scissors size={12} /> Étendre la vidéo
                              </button>
                            )}
                          </div>
                          {!previewMode && (
                            <Link to="/app/studio/bibliotheque" className="text-[11px] text-[#67E8F9] hover:text-white">
                              Ouvrir la bibliothèque
                            </Link>
                          )}
                        </div>
                      )}
                    </section>
                  </div>

                  {/* 9. Historique des créations (sous l'aperçu sur grand écran, après la configuration sur mobile) */}
                  <section className="order-4 min-w-0 space-y-3 lg:col-start-1 lg:row-start-3" data-testid="studio-history">
                      <div className="flex flex-wrap items-end justify-between gap-2">
                        <div>
                          <h2 className="text-[14px] font-semibold text-white">Historique</h2>
                          <p className="mt-0.5 text-[11.5px] text-[#7b8792]">Vos dernières créations et leur résultat.</p>
                        </div>
                        <div className="flex items-center gap-2">
                          {!previewMode && (
                            <button type="button" className="stx-btn-ghost min-h-8 text-[11px]" onClick={() => void refreshHistory()}>
                              <RefreshCw size={12} /> Rafraîchir
                            </button>
                          )}
                          {!previewMode && (
                            <Link to="/app/projets?vue=generations" className="stx-btn-ghost min-h-8 text-[11px]">
                              Tout voir <ArrowUpRight size={12} />
                            </Link>
                          )}
                        </div>
                      </div>

                      {previewMode ? (
                        <div className="grid gap-3 sm:grid-cols-2">
                          {demoJobs.map((job) => <DemoHistoryCard key={job.id} job={job} onOpen={openDemoJob} />)}
                        </div>
                      ) : historyJobs.length === 0 ? (
                        <p className="stx-panel px-4 py-6 text-center text-[12px] text-[#7b8792]">
                          Aucune génération enregistrée pour le moment.
                        </p>
                      ) : (
                        <div className="grid gap-3 sm:grid-cols-2">
                          {historyJobs.slice(0, 8).map((job) => (
                            <button
                              key={job.id}
                              type="button"
                              data-testid="studio-history-item"
                              onClick={() => void openJob(job)}
                              className="stx-history flex items-center gap-3 p-3 text-left"
                            >
                              <span className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-xl border', statusTone(job.status))}>
                                <Film size={17} />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-[12.5px] font-medium text-white">{job.display_name}</span>
                                <span className="mt-0.5 block text-[10.5px] text-[#7b8792]">
                                  {new Date(job.created_at).toLocaleString('fr-FR')} · {job.credits} crédit{job.credits > 1 ? 's' : ''}
                                </span>
                              </span>
                              <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium', statusBadge(job.status))}>
                                {STATUS_LABELS[job.status] ?? job.status}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </section>
                </div>
              )}


            </div>
          </div>
        </div>
      </div>

      {extendSource && (
        <ExtendPanel
          source={extendSource}
          previewModels={extendTools}
          previewBalance={balanceValue}
          onClose={() => setExtendSource(null)}
          onDone={(id) => { void handleExtendDone(id); }}
          onPreviewDone={handlePreviewExtendDone}
        />
      )}

      {/* Barre de génération mobile : devis + bouton, au-dessus de la navigation basse */}
      {activeEntry && model && (
        <div
          className={cn(
            'fixed inset-x-0 z-30 border-t border-white/10 bg-[#06090b]/95 px-3 py-2 backdrop-blur-xl lg:hidden',
            previewMode ? 'bottom-0' : 'bottom-[var(--nav-basse-hauteur)]',
          )}
          data-testid="monteur-barre-basse"
        >
          <div className="mx-auto flex max-w-[1500px] items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-medium text-white">{model.name}</p>
              <p className="truncate text-[10px] text-[#67E8F9] tabular-nums">
                {quote ? `${creditsLabel} · solde ${balanceValue}` : quoting ? 'Calcul du devis…' : 'Devis en attente'}
              </p>
            </div>
            <button
              type="button"
              data-testid="monteur-generer-mobile"
              className="stx-btn-primary min-h-10 w-auto min-w-[120px] shrink-0 px-5 text-[12.5px]"
              disabled={Boolean(issue)}
              onClick={() => void onGenerate()}
            >
              {starting || demoGenerating ? <Loader2 size={15} className="animate-spin" /> : <Wand2 size={14} />}
              Générer
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
