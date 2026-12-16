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
  ArrowLeft, Clock, Download, Film, Image as ImageIcon, Music, RefreshCw,
  Scissors, ShieldAlert, Sparkles, Trash2, X,
} from 'lucide-react';
import { Banner, Button, Card, EmptyState, ErrorState, LoadingState } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { asAppError } from '../../lib/errors';
import {
  deleteRuntimeLibrary, isTerminalRuntimeStatus, listRuntimeExtensionModels, listRuntimeLibrary,
  newRuntimeRequestKey, quoteRuntimeExtension, readRuntimeJob, startRuntimeExtension,
  type RuntimeExtensionModel, type RuntimeExtensionQuote, type RuntimeLibraryItem,
} from './client';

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
    setExtensionError('');
    listRuntimeExtensionModels(source?.id)
      .then(setExtensionModels)
      .catch((e) => setExtensionError(asAppError(e).message));
  }, [source?.id]);

  const remove = async (item: RuntimeLibraryItem) => {
    if (!window.confirm(`Supprimer « ${item.display_name ?? item.original_name ?? 'ce fichier'} » ? Cette action retire aussi le fichier du stockage.`)) return;
    setBusyId(item.id);
    try {
      await deleteRuntimeLibrary(item.id);
      setItems((current) => current.filter((entry) => entry.id !== item.id));
      toast.success('Fichier supprimé de la bibliothèque et du stockage.');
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
                  <button
                    type="button"
                    onClick={() => void remove(item)}
                    disabled={busyId === item.id}
                    className="ml-auto inline-flex items-center gap-1 text-[11px] text-white/35 hover:text-rose-300 disabled:opacity-40"
                    aria-label="Supprimer ce média"
                  >
                    <Trash2 size={12} /> Supprimer
                  </button>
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
          loadError={extensionError}
          onClose={() => setSource(null)}
          onDone={() => { setSource(null); void load(true); }}
        />
      )}
    </div>
  );
}

function ExtensionPanel({ source, models, loadError, onClose, onDone }: {
  source: RuntimeLibraryItem;
  models: RuntimeExtensionModel[];
  loadError: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const [modelId, setModelId] = useState('');
  const [seconds, setSeconds] = useState<string>('5');
  const [prompt, setPrompt] = useState('');
  const [quote, setQuote] = useState<RuntimeExtensionQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [starting, setStarting] = useState(false);
  const [status, setStatus] = useState('');
  const [runError, setRunError] = useState('');
  const pollRef = useRef<number | null>(null);

  const model = useMemo(() => models.find((entry) => entry.model_id === modelId) ?? null, [models, modelId]);
  const usable = useMemo(() => models.filter((entry) => entry.enabled && entry.access_confirmed && entry.source_ready !== false), [models]);
  const maxSeconds = model?.max_extension_seconds ?? quote?.extension.max_extension_seconds ?? 360;
  const durationAllowed = Boolean(model?.duration_field);

  useEffect(() => () => { if (pollRef.current !== null) window.clearInterval(pollRef.current); }, []);

  useEffect(() => {
    setQuote(null);
    setStatus('');
    setRunError('');
  }, [modelId, seconds, prompt]);

  const askQuote = async () => {
    if (!model) return;
    if (model.prompt_field && !prompt.trim()) {
      setRunError('Ce modèle demande une instruction pour prolonger la vidéo.');
      return;
    }
    const value = durationAllowed ? Number(seconds) : null;
    if (value !== null && (!Number.isFinite(value) || value < 1 || value > maxSeconds)) {
      setRunError(`Durée ajoutée invalide : entre 1 et ${maxSeconds} secondes.`);
      return;
    }
    setQuoting(true);
    setRunError('');
    try {
      const result = await quoteRuntimeExtension({
        sourceFileId: source.id,
        modelId: model.model_id,
        extensionSeconds: value === null ? null : Math.round(value),
        params: model.prompt_field && prompt.trim() ? { [model.prompt_field]: prompt.trim() } : {},
      });
      setQuote(result);
      setStatus('');
    } catch (e) {
      setRunError(asAppError(e).message);
    } finally {
      setQuoting(false);
    }
  };

  const launch = async () => {
    if (!quote || !model) return;
    setStarting(true);
    setRunError('');
    try {
      const started = await startRuntimeExtension({
        quoteId: quote.quote_id,
        requestKey: newRuntimeRequestKey(),
        sourceFileId: source.id,
        extensionSeconds: durationAllowed ? Math.round(Number(seconds)) : null,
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

        {models.length === 0 ? (
          <div className="mt-4">
            <Banner tone="warning" title="Aucun modèle de continuation disponible">
              Aucun modèle publié ne prend en charge la continuation vidéo pour le moment.
            </Banner>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <label className="block space-y-1">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-white/45">Modèle de continuation</span>
              <select className="studio-input w-full" value={modelId} onChange={(event) => setModelId(event.target.value)}>
                <option value="">Choisir un modèle</option>
                {models.map((entry) => (
                  <option key={entry.model_id} value={entry.model_id} disabled={!entry.enabled || !entry.access_confirmed || entry.source_ready === false}>
                    {entry.display_name} — {entry.request_field ? 'Continuation Seedance 2.0' : (EXTENSION_LABELS[entry.extension_kind] ?? entry.extension_kind)}
                    {!entry.enabled || !entry.access_confirmed
                      ? ' (non disponible)'
                      : entry.source_ready === false
                        ? ' (vidéo Seedance 2.0 générée requise)'
                        : ''}
                  </option>
                ))}
              </select>
              {usable.length === 0 && <span className="block text-[10.5px] text-amber-200">Aucun modèle de continuation n’est encore activé.</span>}
            </label>

            {durationAllowed ? (
              <label className="block space-y-1">
                <span className="block text-[11px] font-semibold uppercase tracking-wide text-white/45">Durée ajoutée (secondes, max {maxSeconds})</span>
                <input
                  type="number"
                  min={1}
                  max={maxSeconds}
                  step={1}
                  value={seconds}
                  onChange={(event) => setSeconds(event.target.value)}
                  className="studio-input w-full"
                />
              </label>
            ) : (
              <p className="text-[11px] text-white/40">Ce modèle prolonge la vidéo sans paramètre de durée : le fournisseur décide de la durée ajoutée. Le devis reste calculé par le serveur.</p>
            )}

            {model?.prompt_field && (
              <label className="block space-y-1">
                <span className="block text-[11px] font-semibold uppercase tracking-wide text-white/45">Instruction (obligatoire pour ce modèle)</span>
                <textarea
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  maxLength={2000}
                  className="studio-input min-h-20 w-full"
                  placeholder="Décrivez la suite de la scène…"
                />
              </label>
            )}

            <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3">
              <Button variant="outline" onClick={() => void askQuote()} disabled={!model || quoting || starting || active}>
                {quoting ? 'Calcul du devis…' : 'Calculer le prolongement'}
              </Button>
              {quote && (
                <Button onClick={() => void launch()} disabled={starting || active || quote.balance < quote.credits}>
                  {starting ? 'Démarrage…' : `Prolonger · ${creditLabel(quote.credits)}`}
                </Button>
              )}
            </div>

            {quote && (
              <div className="space-y-1.5 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 text-[12px]">
                <div className="flex justify-between"><span className="text-white/45">Coût fournisseur mesuré</span><span className="text-white/80">{quote.pricing ? `${quote.pricing.cost_usd.toFixed(4)} USD` : '—'}</span></div>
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
