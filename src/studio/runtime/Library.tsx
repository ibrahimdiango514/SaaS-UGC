/**
 * SORAHNEX Studio — bibliothèque média et continuation vidéo.
 *
 * Cet écran ne calcule aucun prix et n'active aucun modèle :
 *   * la galerie vient de `studio_library_list` (RLS de `vyora_files`) ;
 *   * les modèles de continuation viennent de capacités PROUVÉES en base ;
 *   * le devis vient du fournisseur, les crédits et le prix XOF du serveur.
 *
 * Un résultat n'apparaît ici qu'après son enregistrement réel par le moteur.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Archive, ArrowLeft, Clock, Download, Film, Image as ImageIcon, Music, RefreshCw,
  Scissors, ShieldAlert, Sparkles, Trash2, X,
} from 'lucide-react';
import { AutoTextarea, Banner, Button, Card, EmptyState, ErrorState, LoadingState } from '../../components/ui';
import { HelpHint, AideFonction } from '../../components/HelpHint';
import { useToast } from '../../context/ToastContext';
import { asAppError } from '../../lib/errors';
import {
  archiveRuntimeLibrary, deleteRuntimeLibrary, isTerminalRuntimeStatus, listRuntimeExtensionModels,
  listRuntimeLibrary, newRuntimeRequestKey, quoteRuntimeExtension, readRuntimeJob, startRuntimeExtension,
  type RuntimeExtensionModel, type RuntimeExtensionQuote, type RuntimeLibraryItem,
} from './client';
import {
  humanFieldLabel, runtimeInitialValues, runtimeInputSchema, runtimeNumberBounds, runtimeParams,
  type RuntimeFormSchema, type RuntimeValues,
} from './schema';

const KINDS = [
  { id: '', label: 'Tout' },
  { id: 'image', label: 'Images' },
  { id: 'video', label: 'Vidéos' },
  { id: 'audio', label: 'Audio' },
] as const;

const ORIGINS: Record<string, string> = {
  upload: 'Import',
  generation: 'Génération',
  extension: 'Prolongement',
  thumbnail: 'Miniature',
};

const EXTENSION_LABELS: Record<string, string> = {
  continuation: 'Continuation',
  scene_supplementaire: 'Scène supplémentaire',
  reprise_derniere_image: 'Reprise de la dernière image',
};

const SOURCE_REASONS: Record<string, string> = {
  source_video_required: 'vidéo source requise',
  no_seedance_request: 'vidéo issue d’une génération Seedance 2.0 requise',
  not_seedance_2: 'la source doit être une génération Seedance 2.0 (pas 2.5)',
  source_too_large: 'vidéo trop lourde (max 50 Mo)',
  source_too_long: 'vidéo trop longue (moins de 15 s)',
  source_duration_unknown: 'durée de la vidéo inconnue',
  source_format_unsupported: 'format refusé (MP4 ou MOV requis)',
};

function extensionReason(entry: RuntimeExtensionModel): string | null {
  if (!entry.enabled || !entry.access_confirmed) return 'non disponible';
  if (entry.source_ready === false) return SOURCE_REASONS[entry.source_reason ?? entry.request_reason ?? ''] ?? 'source incompatible';
  return null;
}

function creditLabel(credits: number | null | undefined): string {
  if (credits === null || credits === undefined) return 'Tarif au devis';
  return `${credits} crédit${credits > 1 ? 's' : ''}`;
}

function kindIcon(kind: string) {
  if (kind === 'video') return <Film size={14} />;
  if (kind === 'audio') return <Music size={14} />;
  return <ImageIcon size={14} />;
}

function sizeLabel(bytes: number | null): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

export default function StudioLibrary() {
  const toast = useToast();
  const [items, setItems] = useState<RuntimeLibraryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [kind, setKind] = useState('');
  const [origin, setOrigin] = useState('');
  const [cursor, setCursor] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [extensionModels, setExtensionModels] = useState<RuntimeExtensionModel[]>([]);
  const [extensionError, setExtensionError] = useState('');
  const [extensionLoading, setExtensionLoading] = useState(false);
  const [source, setSource] = useState<RuntimeLibraryItem | null>(null);

  const load = useCallback(async (reset = true) => {
    setLoading(reset);
    setError('');
    try {
      const page = await listRuntimeLibrary({
        kind: kind || undefined,
        origin: origin || undefined,
        before: reset ? undefined : cursor ?? undefined,
        limit: 30,
      });
      setItems((current) => (reset ? page.items : [...current, ...page.items]));
      setCursor(page.next_cursor);
    } catch (e) {
      setError(asAppError(e).message);
    } finally {
      setLoading(false);
    }
    // `cursor` est volontairement hors dépendances : il ne doit pas relancer
    // le premier chargement quand on pagine.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, origin]);

  useEffect(() => { void load(true); }, [load]);

  useEffect(() => {
    let alive = true;
    setExtensionError('');
    setExtensionModels([]);
    setExtensionLoading(true);
    listRuntimeExtensionModels(source?.id)
      .then((models) => { if (alive) setExtensionModels(models); })
      .catch((e) => { if (alive) setExtensionError(asAppError(e).message); })
      .finally(() => { if (alive) setExtensionLoading(false); });
    return () => { alive = false; };
  }, [source?.id]);

  const remove = async (item: RuntimeLibraryItem) => {
    if ((item.extension_count ?? 0) > 0) { void archive(item); return; }
    if (!window.confirm(`Supprimer « ${item.display_name ?? item.original_name ?? 'ce fichier'} » ? Cette action retire aussi le fichier du stockage.`)) return;
    setBusyId(item.id);
    try {
      await deleteRuntimeLibrary(item.id);
      setItems((current) => current.filter((entry) => entry.id !== item.id));
      toast.success('Fichier supprimé de la bibliothèque et du stockage.');
    } catch (e) {
      const error = asAppError(e);
      if (error.code === 'SOURCE_HAS_EXTENSIONS' || error.code === 'SOURCE_EXTENSION_IN_PROGRESS') void load(true);
      toast.error(error.message);
    } finally {
      setBusyId(null);
    }
  };

  const archive = async (item: RuntimeLibraryItem) => {
    const count = item.extension_count ?? 0;
    const plural = count > 1 ? 's' : '';
    if (!window.confirm(`Cette vidéo source possède ${count} prolongement${plural}.\n\nElle ne peut pas être supprimée définitivement. L’archiver la retire de la bibliothèque et conserve ses prolongements, qui restent accessibles et réutilisables.\n\nArchiver cette vidéo source ?`)) return;
    setBusyId(item.id);
    try {
      const result = await archiveRuntimeLibrary(item.id);
      setItems((current) => current.filter((entry) => entry.id !== item.id));
      const kept = result.extension_count || count;
      toast.success(`Vidéo source archivée. ${kept} prolongement${kept > 1 ? 's restent' : ' reste'} accessible${kept > 1 ? 's' : ''} dans la bibliothèque.`);
    } catch (e) {
      toast.error(asAppError(e).message);
    } finally {
      setBusyId(null);
    }
  };

  const counts = useMemo(() => items.reduce<Record<string, number>>((acc, item) => {
    acc[item.kind] = (acc[item.kind] ?? 0) + 1;
    return acc;
  }, {}), [items]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Link to="/app/studio" className="inline-flex items-center gap-1 text-[12px] text-white/50 hover:text-white">
          <ArrowLeft size={13} /> Monteur
        </Link>
        <span className="inline-flex items-center gap-1 text-[10.5px] uppercase tracking-[0.16em] text-white/25">
          <Sparkles size={11} /> SORAHNEX Studio
        </span>
      </div>

      <div>
        <p className="text-[11px] uppercase tracking-[0.18em] text-white/35">Bibliothèque</p>
        <h1 className="text-xl font-semibold text-white">Vos médias et résultats</h1>
        <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-white/45">
          Chaque résultat de génération est enregistré ici après vérification de son fichier.
          Une vidéo de la bibliothèque peut être prolongée avec un modèle compatible (continuation par vidéo source).
        </p>
      </div>

      <HelpHint title="Comprendre la bibliothèque">
        <AideFonction
          utilite="Centraliser tous vos médias et résultats de génération, vérifiés un par un avant d’être conservés."
          probleme="Quand les fichiers s’éparpillent, impossible de savoir quelle version est la bonne ni de retrouver le coût associé."
          usage="Filtrez par type de média, ouvrez un résultat pour le lire ou le télécharger. Une vidéo peut être prolongée uniquement lorsqu’un modèle compatible est réellement disponible pour la continuation."
          limites="Un résultat n’apparaît ici qu’après vérification du fichier ; aucun aperçu fictif n’est affiché pour une génération inachevée."
        />
      </HelpHint>

      <div className="flex flex-wrap items-center gap-2">
        {KINDS.map((entry) => (
          <button
            key={entry.id || 'all'}
            type="button"
            onClick={() => setKind(entry.id)}
            className={`rounded-lg border px-2.5 py-1.5 text-[11.5px] transition ${
              kind === entry.id
                ? 'border-brand-300/40 bg-brand-300/10 text-white'
                : 'border-white/10 bg-white/[0.02] text-white/50 hover:text-white/80'
            }`}
          >
            {entry.label}{entry.id && counts[entry.id] ? ` (${counts[entry.id]})` : ''}
          </button>
        ))}
        <select
          value={origin}
          onChange={(event) => setOrigin(event.target.value)}
          aria-label="Filtrer par provenance"
          className="studio-input ml-auto w-40 text-[11.5px]"
        >
          <option value="">Toutes provenances</option>
          <option value="upload">Imports</option>
          <option value="generation">Générations</option>
          <option value="extension">Prolongements</option>
        </select>
        <Button variant="outline" size="sm" onClick={() => void load(true)} disabled={loading}>
          <RefreshCw size={12} /> Rafraîchir
        </Button>
      </div>

      {error && <ErrorState message={error} onRetry={() => void load(true)} />}

      {loading ? (
        <LoadingState label="Chargement de la bibliothèque…" />
      ) : items.length === 0 ? (
        <EmptyState
          title="Aucun média pour le moment"
          description="Les images, vidéos et fichiers audio importés ou générés apparaîtront ici."
          action={<Link to="/app/studio"><Button>Créer une génération</Button></Link>}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <Card key={item.id} className="overflow-hidden p-0" data-testid="library-item">
              <div className="relative aspect-video bg-black/50">
                {item.kind === 'video' ? (
                  <video
                    src={`${item.url}#t=0.1`}
                    poster={item.thumbnail_url ?? undefined}
                    controls
                    preload="metadata"
                    className="h-full w-full object-contain"
                  />
                ) : item.kind === 'image' ? (
                  <img
                    src={item.thumbnail_url ?? item.url}
                    alt={item.display_name ?? item.original_name ?? 'Média Studio'}
                    loading="lazy"
                    onError={(event) => { event.currentTarget.src = item.url; }}
                    className="h-full w-full object-contain"
                  />
                ) : item.kind === 'audio' ? (
                  <div className="flex h-full flex-col items-center justify-center gap-2 p-3">
                    <Music size={22} className="text-white/40" />
                    <audio src={item.url} controls preload="metadata" className="w-full" />
                  </div>
                ) : (
                  <div className="flex h-full items-center justify-center gap-2 text-[12px] text-white/40">
                    <Download size={16} /> Fichier sans aperçu
                  </div>
                )}
                <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] text-white/80">
                  {kindIcon(item.kind)} {ORIGINS[item.origin] ?? item.origin}
                </span>
              </div>
              <div className="space-y-2 p-3">
                {(item.extension_count ?? 0) > 0 && (
                  <span
                    className="inline-flex items-center gap-1 rounded-md border border-brand-300/25 bg-brand-300/10 px-1.5 py-0.5 text-[10px] text-brand-100"
                    data-testid="source-extensions-badge"
                  >
                    <Scissors size={10} /> Source · {item.extension_count} prolongement{item.extension_count! > 1 ? 's' : ''}
                  </span>
                )}
                <p className="truncate text-[12.5px] font-medium text-white/85" title={item.display_name ?? item.original_name ?? item.id}>
                  {item.display_name ?? item.original_name ?? `Média ${item.id.slice(0, 8)}`}
                </p>
                <p className="text-[10.5px] text-white/35">
                  {new Date(item.created_at).toLocaleString('fr-FR')} · {sizeLabel(item.size_bytes)}
                  {item.duration_s ? ` · ${item.duration_s.toFixed(1)} s` : ''}
                  {item.width && item.height ? ` · ${item.width}×${item.height}` : ''}
                </p>
                <div className="flex items-center gap-2 pt-1">
                  {item.kind === 'video' && extensionModels.some((entry) => entry.enabled && entry.access_confirmed) && (
                    <Button variant="outline" size="sm" onClick={() => setSource(item)}>
                      <Scissors size={12} /> Prolonger
                    </Button>
                  )}
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-white/45 hover:text-white/80"
                  >
                    <Download size={11} /> Ouvrir
                  </a>
                  {(item.extension_count ?? 0) > 0 ? (
                    <button
                      type="button"
                      onClick={() => void archive(item)}
                      disabled={busyId === item.id}
                      className="ml-auto inline-flex items-center gap-1 text-[11px] text-amber-200/70 hover:text-amber-100 disabled:opacity-40"
                      aria-label="Archiver cette vidéo source"
                      data-testid="archive-source"
                    >
                      <Archive size={12} /> Archiver
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void remove(item)}
                      disabled={busyId === item.id}
                      className="ml-auto inline-flex items-center gap-1 text-[11px] text-white/35 hover:text-rose-300 disabled:opacity-40"
                      aria-label="Supprimer ce média"
                    >
                      <Trash2 size={12} /> Supprimer
                    </button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {cursor && items.length > 0 && (
        <div className="flex justify-center">
          <Button variant="outline" onClick={() => void load(false)} disabled={loading}>Charger plus</Button>
        </div>
      )}

      {source && (
        <ExtensionPanel
          source={source}
          models={extensionModels}
          loading={extensionLoading}
          loadError={extensionError}
          onClose={() => setSource(null)}
          onDone={() => { setSource(null); void load(true); }}
        />
      )}
    </div>
  );
}

function ExtensionPanel({ source, models, loading, loadError, onClose, onDone }: {
  source: RuntimeLibraryItem;
  models: RuntimeExtensionModel[];
  loading: boolean;
  loadError: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const [modelId, setModelId] = useState('');
  const [seconds, setSeconds] = useState<string>('5');
  const [prompt, setPrompt] = useState('');
  const [optionValues, setOptionValues] = useState<RuntimeValues>({});
  const [quote, setQuote] = useState<RuntimeExtensionQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [autoQuoting, setAutoQuoting] = useState(false);
  const [starting, setStarting] = useState(false);
  const [status, setStatus] = useState('');
  const [runError, setRunError] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const pollRef = useRef<number | null>(null);
  const autoQuoteSeq = useRef(0);

  const model = useMemo(() => models.find((entry) => entry.model_id === modelId) ?? null, [models, modelId]);
  const usable = useMemo(() => models.filter((entry) => entry.enabled && entry.access_confirmed && entry.source_ready !== false), [models]);
  const minSeconds = Math.max(1, Number(model?.min_extension_seconds) || 1);
  const maxSeconds = Math.max(minSeconds, Number(model?.max_extension_seconds) || quote?.extension.max_extension_seconds || 360);
  const durationAllowed = Boolean(model?.duration_field);
  const secondsValue = durationAllowed ? Math.round(Number(seconds)) : null;
  const secondsValid = !durationAllowed || (
    Number.isFinite(Number(seconds)) && Number.isInteger(Number(seconds))
    && Number(seconds) >= minSeconds && Number(seconds) <= maxSeconds
  );
  const promptValid = !model?.prompt_field || prompt.trim().length > 0;

  const optionSchema = useMemo<RuntimeFormSchema | null>(() => {
    const full = runtimeInputSchema(model?.schema);
    if (!full) return null;
    const excluded = new Set<string>([
      ...(model?.video_fields ?? []),
      ...(model?.prompt_field ? [model.prompt_field] : []),
      ...(model?.duration_field ? [model.duration_field] : []),
      ...(model?.request_field ? [model.request_field] : []),
      'request_id', 'prompt',
    ]);
    const fields = full.fields.filter((field) => !field.media && !excluded.has(field.key) && field.type !== 'array');
    return fields.length ? { fields, required: [] } : null;
  }, [model]);

  const optionParams = useMemo(() => (optionSchema ? runtimeParams(optionSchema.fields, optionValues) : {}), [optionSchema, optionValues]);
  const params = useMemo(() => {
    const result: Record<string, unknown> = { ...optionParams };
    if (model?.prompt_field && prompt.trim()) result[model.prompt_field] = prompt.trim();
    return result;
  }, [model, optionParams, prompt]);
  const paramsKey = useMemo(() => JSON.stringify(params), [params]);
  const optionKey = useMemo(() => JSON.stringify(optionValues), [optionValues]);
  const canQuote = Boolean(model && usable.some((entry) => entry.model_id === model.model_id) && secondsValid && promptValid);
  const quoteExpired = quote ? Date.parse(quote.expires_at) <= now : false;
  const quoteUsable = Boolean(quote && !quoteExpired && canQuote);

  const details = useMemo(() => {
    const list: { label: string; value: string }[] = [];
    if (model) list.push({ label: 'Modèle', value: model.display_name });
    if (model?.duration_field) list.push({ label: 'Durée ajoutée', value: secondsValid ? `${secondsValue} s` : '—' });
    if (optionSchema) {
      for (const field of optionSchema.fields) {
        const raw = params[field.key];
        if (raw === undefined) continue;
        const text = typeof raw === 'boolean' ? (raw ? 'Oui' : 'Non') : String(raw);
        list.push({ label: field.key === 'resolution' ? 'Résolution' : humanFieldLabel(field.key), value: text });
      }
    }
    return list;
  }, [model, optionSchema, params, secondsValue, secondsValid]);

  useEffect(() => () => { if (pollRef.current !== null) window.clearInterval(pollRef.current); }, []);

  useEffect(() => {
    setOptionValues(runtimeInitialValues(optionSchema));
    // Uniquement au changement de modèle : les défauts sont ceux du schéma.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelId]);

  useEffect(() => {
    setQuote(null);
    setStatus('');
    setRunError('');
  }, [modelId, seconds, prompt, optionKey]);

  useEffect(() => {
    if (!quote) return;
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, [quote]);

  const requestQuote = (refresh = false) => {
    if (!model) return Promise.reject(new Error('Modèle manquant.'));
    return quoteRuntimeExtension({
      sourceFileId: source.id,
      modelId: model.model_id,
      extensionSeconds: durationAllowed ? secondsValue : null,
      params,
      refresh,
    });
  };

  // Toute modification d'un paramètre efface l'ancien devis et en redemande un.
  useEffect(() => {
    if (!model || !canQuote) { setAutoQuoting(false); return; }
    const seq = ++autoQuoteSeq.current;
    let alive = true;
    setAutoQuoting(true);
    const timer = window.setTimeout(() => {
      if (!alive || seq !== autoQuoteSeq.current) return;
      requestQuote(false)
        .then((result) => { if (alive && seq === autoQuoteSeq.current) { setQuote(result); setRunError(''); } })
        .catch((e) => { if (alive && seq === autoQuoteSeq.current) { setQuote(null); setRunError(asAppError(e).message); } })
        .finally(() => { if (alive && seq === autoQuoteSeq.current) setAutoQuoting(false); });
    }, 650);
    return () => { alive = false; window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelId, canQuote, paramsKey, seconds]);

  const askQuote = async () => {
    if (!model) return;
    if (model.prompt_field && !prompt.trim()) {
      setRunError('Ce modèle demande une instruction pour prolonger la vidéo.');
      return;
    }
    if (!secondsValid) {
      setRunError(`Durée ajoutée invalide : entre ${minSeconds} et ${maxSeconds} secondes.`);
      return;
    }
    autoQuoteSeq.current += 1;
    setAutoQuoting(false);
    setQuoting(true);
    setQuote(null);
    setRunError('');
    try {
      const result = await requestQuote(false);
      setQuote(result);
      setStatus('');
    } catch (e) {
      setRunError(asAppError(e).message);
    } finally {
      setQuoting(false);
    }
  };

  const launch = async () => {
    const current = quote;
    if (!quoteUsable || !current || !model) return;
    setStarting(true);
    setRunError('');
    try {
      // Revalidation avant débit : si le coût ou la durée facturée change,
      // l'utilisateur doit confirmer explicitement le nouveau devis.
      const fresh = await requestQuote(true);
      setQuote(fresh);
      if (fresh.credits !== current.credits || fresh.pricing?.cost_usd !== current.pricing?.cost_usd
        || fresh.extension.extension_seconds !== current.extension.extension_seconds) {
        setRunError(`Le coût a changé : ${fresh.credits} crédit${fresh.credits > 1 ? 's' : ''}${fresh.pricing ? ` (${fresh.pricing.price_xof} FCFA)` : ''}. Confirmez le nouveau montant pour prolonger.`);
        return;
      }
      const started = await startRuntimeExtension({
        quoteId: fresh.quote_id,
        requestKey: newRuntimeRequestKey(),
        sourceFileId: source.id,
        extensionSeconds: durationAllowed ? secondsValue : null,
      });
      setStatus(started.status || 'queued');
      toast.info('Prolongement lancé. Le suivi continue automatiquement.');
      if (pollRef.current !== null) window.clearInterval(pollRef.current);
      pollRef.current = window.setInterval(async () => {
        try {
          const state = await readRuntimeJob(started.job_id);
          setStatus(state.status);
          if (isTerminalRuntimeStatus(state.status)) {
            if (pollRef.current !== null) { window.clearInterval(pollRef.current); pollRef.current = null; }
            if (state.status === 'succeeded') {
              toast.success('Prolongement terminé : la nouvelle vidéo est dans la bibliothèque.');
              onDone();
            } else {
              setRunError('Le prolongement a échoué. Les crédits réservés ont été restitués.');
            }
          }
        } catch { /* un tick peut échouer sans perdre la tâche */ }
      }, 4000);
    } catch (e) {
      setRunError(asAppError(e).message);
    } finally {
      setStarting(false);
    }
  };

  const active = ['queued', 'submitting', 'processing', 'uncertain'].includes(status);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Prolonger une vidéo">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-white/10 bg-[#0b0614] p-4 sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10.5px] uppercase tracking-[0.16em] text-white/35">Extension vidéo</p>
            <h2 className="text-base font-semibold text-white">Prolonger cette vidéo</h2>
            <p className="mt-0.5 truncate text-[11.5px] text-white/45">{source.display_name ?? source.original_name ?? source.id}</p>
          </div>
          <button type="button" onClick={onClose} className="text-white/40 hover:text-white" aria-label="Fermer">
            <X size={18} />
          </button>
        </div>

        {loadError && <div className="mt-3"><Banner tone="warning" title="Capacités de continuation indisponibles">{loadError}</Banner></div>}

        {loading ? (
          <p className="mt-4 inline-flex items-center gap-1.5 text-[12px] text-white/50">
            <RefreshCw size={12} className="animate-spin" /> Chargement des modèles compatibles…
          </p>
        ) : models.length === 0 ? (
          !loadError && (
            <div className="mt-4">
              <Banner tone="warning" title="Aucun modèle de continuation disponible">
                Aucun modèle publié ne prend en charge la continuation vidéo pour le moment.
              </Banner>
            </div>
          )
        ) : (
          <div className="mt-4 space-y-3">
            <label className="block space-y-1">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-white/45">Modèle de continuation</span>
              <select className="studio-input w-full" value={modelId} onChange={(event) => setModelId(event.target.value)}>
                <option value="">Choisir un modèle</option>
                {models.map((entry) => {
                  const reason = extensionReason(entry);
                  return (
                    <option key={entry.model_id} value={entry.model_id} disabled={Boolean(reason)}>
                      {entry.display_name} — {entry.request_field ? 'Continuation Seedance 2.0' : (EXTENSION_LABELS[entry.extension_kind] ?? entry.extension_kind)}
                      {reason ? ` (${reason})` : ''}
                    </option>
                  );
                })}
              </select>
              {usable.length === 0 && <span className="block text-[10.5px] text-amber-200">Aucun modèle de continuation n’est compatible avec cette vidéo.</span>}
              {models.some((entry) => extensionReason(entry)) && (
                <ul className="mt-1.5 space-y-1 rounded-lg border border-white/[0.06] bg-white/[0.02] p-2" data-testid="extension-incompatible">
                  {models.filter((entry) => extensionReason(entry)).map((entry) => (
                    <li key={entry.model_id} className="text-[10.5px] leading-snug text-white/45">
                      <span className="text-white/65">{entry.display_name}</span> — {extensionReason(entry)}
                    </li>
                  ))}
                </ul>
              )}
            </label>

            {durationAllowed ? (
              <label className="block space-y-1">
                <span className="block text-[11px] font-semibold uppercase tracking-wide text-white/45">Durée ajoutée (secondes, {minSeconds} à {maxSeconds})</span>
                <input
                  type="number"
                  min={minSeconds}
                  max={maxSeconds}
                  step={1}
                  value={seconds}
                  onChange={(event) => setSeconds(event.target.value)}
                  className="studio-input w-full"
                />
                {!secondsValid && <span className="block text-[10.5px] text-amber-200">Choisissez une durée entière entre {minSeconds} et {maxSeconds} secondes.</span>}
              </label>
            ) : (
              <p className="text-[11px] text-white/40">Ce modèle prolonge la vidéo sans paramètre de durée : le fournisseur décide de la durée ajoutée. Le devis reste calculé par le serveur.</p>
            )}

            {model?.prompt_field && (
              <label className="block space-y-1">
                <span className="block text-[11px] font-semibold uppercase tracking-wide text-white/45">Instruction (obligatoire pour ce modèle)</span>
                <AutoTextarea
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  maxLength={2000}
                  className="studio-input min-h-28 w-full" minRows={4} maxRows={10}
                  placeholder="Décrivez la suite de la scène…"
                />
              </label>
            )}

            {optionSchema && optionSchema.fields.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-2" data-testid="extension-options">
                {optionSchema.fields.map((field) => {
                  const value = optionValues[field.key];
                  if (field.type === 'boolean') {
                    return (
                      <label key={field.key} className="flex min-h-11 items-center gap-2 text-[12px] text-white/70">
                        <input type="checkbox" checked={value === true}
                          onChange={(event) => setOptionValues((previous) => ({ ...previous, [field.key]: event.target.checked }))} />
                        {humanFieldLabel(field.key)}
                      </label>
                    );
                  }
                  if (field.enumValues) {
                    return (
                      <label key={field.key} className="block space-y-1">
                        <span className="block text-[11px] font-semibold uppercase tracking-wide text-white/45">{humanFieldLabel(field.key)}</span>
                        <select className="studio-input w-full" value={typeof value === 'string' ? value : ''}
                          onChange={(event) => setOptionValues((previous) => ({ ...previous, [field.key]: event.target.value }))}>
                          <option value="">Par défaut du modèle</option>
                          {field.enumValues.map((option) => <option key={option} value={option}>{option}</option>)}
                        </select>
                      </label>
                    );
                  }
                  if (field.type === 'number' || field.type === 'integer') {
                    const bounds = runtimeNumberBounds(field);
                    return (
                      <label key={field.key} className="block space-y-1">
                        <span className="block text-[11px] font-semibold uppercase tracking-wide text-white/45">{humanFieldLabel(field.key)}</span>
                        <input className="studio-input w-full" type="number" inputMode="decimal"
                          min={bounds.min ?? undefined} max={bounds.max ?? undefined} step={bounds.step}
                          value={typeof value === 'number' || typeof value === 'string' ? value : ''}
                          onChange={(event) => setOptionValues((previous) => ({ ...previous, [field.key]: event.target.value }))} />
                      </label>
                    );
                  }
                  return (
                    <label key={field.key} className="block space-y-1">
                      <span className="block text-[11px] font-semibold uppercase tracking-wide text-white/45">{humanFieldLabel(field.key)}</span>
                      <input className="studio-input w-full" type="text" value={typeof value === 'string' ? value : ''}
                        onChange={(event) => setOptionValues((previous) => ({ ...previous, [field.key]: event.target.value }))} />
                    </label>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3">
              <Button variant="outline" onClick={() => void askQuote()} disabled={!canQuote || quoting || starting || active}>
                {quoting ? 'Calcul du devis…' : 'Calculer le prolongement'}
              </Button>
              {quoteUsable && (
                <Button onClick={() => void launch()} disabled={starting || active || quoting || autoQuoting || quote!.balance < quote!.credits}>
                  {starting ? 'Démarrage…' : `Prolonger · ${creditLabel(quote!.credits)}`}
                </Button>
              )}
              {quote && quoteExpired && <span className="text-[11px] text-amber-200">Devis expiré : relancez le calcul pour obtenir un prix à jour.</span>}
            </div>

            {autoQuoting && !quote && (
              <p className="inline-flex items-center gap-1.5 text-[11.5px] text-white/45"><RefreshCw size={12} className="animate-spin" /> Calcul du devis en cours…</p>
            )}

            {quote && (
              <div className="space-y-1.5 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 text-[12px]">
                {details.map((detail) => (
                  <div key={detail.label} className="flex justify-between gap-3"><span className="text-white/45">{detail.label}</span><span className="max-w-[65%] break-words text-right text-white/80">{detail.value}</span></div>
                ))}
                <div className="flex justify-between border-t border-white/[0.06] pt-1.5"><span className="text-white/45">Coût fournisseur mesuré</span><span className="text-white/80">{quote.pricing ? `${quote.pricing.cost_usd.toFixed(4)} USD` : '—'}</span></div>
                <div className="flex justify-between"><span className="text-white/45">Crédits</span><span className="font-semibold text-white">{creditLabel(quote.credits)}</span></div>
                <div className="flex justify-between"><span className="text-white/45">Prix</span><span className="text-white/80">{quote.pricing ? `${quote.pricing.price_xof} FCFA` : '—'}</span></div>
                <div className="flex justify-between"><span className="text-white/45">Marge avant frais</span><span className="text-white/70">{quote.pricing ? `${(quote.pricing.margin.before_fees * 100).toFixed(1)} %` : '—'}</span></div>
                <div className="flex justify-between"><span className="text-white/45">Valable jusqu’à</span><span className="text-white/60">{new Date(quote.expires_at).toLocaleTimeString('fr-FR')}</span></div>
                {quote.balance < quote.credits && <p className="text-[11px] text-amber-200">Solde insuffisant : rechargez avant de prolonger.</p>}
              </div>
            )}

            {status && (
              <p className="inline-flex items-center gap-1.5 text-[12px] text-white/65">
                <Clock size={13} className={active ? 'animate-pulse text-brand-200' : 'text-white/40'} />
                {active ? 'Prolongement en cours…' : status === 'succeeded' ? 'Terminé' : 'Échec'}
              </p>
            )}
            {runError && <p className="text-[12px] text-rose-200">{runError}</p>}
            <p className="inline-flex items-start gap-1.5 text-[10.5px] leading-relaxed text-white/35">
              <ShieldAlert size={12} className="mt-0.5 shrink-0" />
              Chaque prolongement a son propre devis et sa propre réservation. La vidéo source reste inchangée.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
