/**
 * SORAHNEX Studio — panneau contextuel « Étendre la vidéo » (Extend).
 *
 * Le panneau est lié à UNE vidéo déjà présente dans l'historique :
 *  - en réel, `extension_candidates` renvoie seulement les modèles compatibles
 *    avec cette vidéo source, et la source est associée automatiquement ;
 *  - le devis en crédits vient exclusivement de `extension_quote` (backend) ;
 *  - en aperçu, les durées viennent des fiches réelles et le montant est
 *    explicitement étiqueté « Exemple ».
 *
 * Aucun modèle incompatible n'est proposé. Aucune URL n'est demandée.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, Clock3, Loader2, Scissors, X } from 'lucide-react';
import { AutoTextarea, cn } from '../../components/ui';
import { asAppError } from '../../lib/errors';
import {
  isTerminalRuntimeStatus, listRuntimeExtensionModels, newRuntimeRequestKey,
  quoteRuntimeExtension, readRuntimeJob, startRuntimeExtension,
  type RuntimeExtensionModel, type RuntimeExtensionQuote,
} from '../runtime/client';
import {
  humanFieldLabel, runtimeInitialValues, runtimeInputSchema, runtimeNumberBounds,
  runtimeParams, type RuntimeField, type RuntimeFormSchema, type RuntimeValues,
} from '../runtime/schema';
import type { CatalogueModel, ModelStatus } from '../catalogue/types';
import {
  durationControl, exampleQuoteCredits, formPlan, friendlyLabel, initialDraft, modelStatusLabel,
  type DurationControl,
} from './library';

export interface ExtendSource {
  preview: boolean;
  /** Identifiant `vyora_files` de la vidéo source (mode réel). */
  fileId?: string;
  title: string;
  poster?: string;
  modelId?: string;
}

interface ExtendOption {
  key: string;
  /** Identifiant UUID du runtime (mode réel). */
  runtimeId: string | null;
  providerId: string;
  name: string;
  status: ModelStatus | null;
  promptField: string | null;
  durationField: string | null;
  duration: DurationControl | null;
  durationValues: number[];
  minSeconds: number;
  maxSeconds: number;
  options: RuntimeFormSchema | null;
  extensionKind: string | null;
  catalogue: CatalogueModel | null;
}

function durationFromSchema(
  model: RuntimeExtensionModel,
): { field: string | null; control: DurationControl | null } {
  if (!model.duration_field) return { field: null, control: null };
  const schema = runtimeInputSchema(model.schema);
  const field = schema?.fields.find((entry) => entry.key === model.duration_field) ?? null;
  const min = Math.max(1, Number(field?.min ?? model.min_extension_seconds ?? 1) || 1);
  const max = Math.max(min, Number(field?.max ?? model.max_extension_seconds ?? 360) || 360);
  const numericEnum = (field?.enumValues ?? []).map((value) => Number(value)).filter((value) => Number.isFinite(value));
  if (numericEnum.length) {
    const values = [...new Set(numericEnum)].sort((a, b) => a - b);
    return {
      field: model.duration_field,
      control: {
        field: model.duration_field, label: friendlyLabel({ key: model.duration_field, label: 'Durée ajoutée' }),
        kind: 'select', options: values, min: values[0], max: values[values.length - 1], step: 1,
        defaultValue: values[0], capped: false, unit: 's',
      },
    };
  }
  const step = field?.step ?? 1;
  const defaults = Number(field?.defaultValue);
  return {
    field: model.duration_field,
    control: {
      field: model.duration_field, label: friendlyLabel({ key: model.duration_field, label: 'Durée ajoutée' }),
      kind: 'range', options: [], min, max, step,
      defaultValue: Number.isFinite(defaults) ? Math.min(Math.max(defaults, min), max) : min,
      capped: false, unit: 's',
    },
  };
}

function realOption(model: RuntimeExtensionModel): ExtendOption {
  const { field, control } = durationFromSchema(model);
  const schema = runtimeInputSchema(model.schema);
  const excluded = new Set<string>([
    ...(model.video_fields ?? []),
    ...(model.prompt_field ? [model.prompt_field] : []),
    ...(model.duration_field ? [model.duration_field] : []),
    ...(model.request_field ? [model.request_field] : []),
    ...(model.last_frame_fields ?? []),
    'request_id',
  ]);
  const fields = (schema?.fields ?? []).filter((entry) => !entry.media && !excluded.has(entry.key) && entry.type !== 'array' && entry.type !== 'object');
  const options: RuntimeFormSchema | null = fields.length ? { fields, required: [] } : null;
  const values = control?.options ?? [];
  return {
    key: model.model_id,
    runtimeId: model.model_id,
    providerId: model.provider_model_id,
    name: model.display_name,
    status: null,
    promptField: model.prompt_field ?? null,
    durationField: field,
    duration: control,
    durationValues: values,
    minSeconds: control?.min ?? 1,
    maxSeconds: control?.max ?? 360,
    options,
    extensionKind: model.extension_kind,
    catalogue: null,
  };
}

function previewOption(model: CatalogueModel): ExtendOption {
  const control = durationControl(model);
  const plan = formPlan(model);
  const promptField = plan.promptParam && /^(prompt|instruction|instructions|text|texte)$/i.test(plan.promptParam.key)
    ? plan.promptParam.key
    : null;
  const fields: RuntimeField[] = [];
  if (plan.resolutionParam) {
    fields.push({
      key: plan.resolutionParam.key, label: friendlyLabel(plan.resolutionParam), type: 'string',
      required: false, itemType: null,
      enumValues: (plan.resolutionParam.options ?? []).map(String), min: null, max: null, step: null,
      defaultValue: plan.resolutionParam.default !== undefined ? String(plan.resolutionParam.default) : null,
      media: null, multiple: false,
    });
  }
  const options: RuntimeFormSchema | null = fields.length ? { fields, required: [] } : null;
  return {
    key: model.id,
    runtimeId: null,
    providerId: model.id,
    name: model.name,
    status: model.commercialStatus ?? 'verification',
    promptField,
    durationField: control?.field ?? null,
    duration: control,
    durationValues: control?.options ?? [],
    minSeconds: control?.min ?? 1,
    maxSeconds: control?.max ?? 360,
    options,
    extensionKind: null,
    catalogue: model,
  };
}

function extensionKindLabel(kind: string | null): string {
  if (kind === 'continuation') return 'Continuation';
  if (kind === 'scene_supplementaire') return 'Scène supplémentaire';
  if (kind === 'reprise_derniere_image') return 'Reprise de la dernière image';
  return 'Prolongement';
}

export function ExtendPanel({
  source, previewModels, previewBalance, onClose, onDone, onPreviewDone,
}: {
  source: ExtendSource;
  previewModels: CatalogueModel[];
  previewBalance: number;
  onClose: () => void;
  onDone: (jobId: string) => void;
  onPreviewDone: (result: { title: string; credits: number; modelName: string; sourceTitle: string; poster: string }) => void;
}) {
  const [runtimeModels, setRuntimeModels] = useState<RuntimeExtensionModel[]>([]);
  const [incompatible, setIncompatible] = useState(0);
  const [loading, setLoading] = useState(!source.preview);
  const [loadError, setLoadError] = useState('');
  const [selectedKey, setSelectedKey] = useState('');
  const [seconds, setSeconds] = useState<number | null>(null);
  const [prompt, setPrompt] = useState('');
  const [optionValues, setOptionValues] = useState<RuntimeValues>({});
  const [quote, setQuote] = useState<RuntimeExtensionQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [starting, setStarting] = useState(false);
  const [status, setStatus] = useState('');
  const [runError, setRunError] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const pollRef = useRef<number | null>(null);
  const seqRef = useRef(0);

  const options = useMemo<ExtendOption[]>(() => {
    if (source.preview) return previewModels.map(previewOption);
    return runtimeModels
      .filter((model) => model.enabled && model.access_confirmed && model.source_ready !== false)
      .map(realOption);
  }, [source.preview, previewModels, runtimeModels]);

  useEffect(() => {
    if (source.preview) { setLoading(false); return; }
    if (!source.fileId) {
      setLoading(false);
      setLoadError('La vidéo source n’est pas encore disponible dans votre historique.');
      return;
    }
    let alive = true;
    setLoading(true);
    setLoadError('');
    listRuntimeExtensionModels(source.fileId)
      .then((list) => {
        if (!alive) return;
        setRuntimeModels(list);
        setIncompatible(list.filter((entry) => !entry.enabled || !entry.access_confirmed || entry.source_ready === false).length);
      })
      .catch((error) => { if (alive) setLoadError(asAppError(error).message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [source.preview, source.fileId]);

  const selected = options.find((option) => option.key === selectedKey) ?? options[0] ?? null;

  useEffect(() => {
    if (!selected) return;
    if (selectedKey !== selected.key) setSelectedKey(selected.key);
    setSeconds(selected.duration ? selected.duration.defaultValue : null);
    setPrompt('');
    setQuote(null);
    setQuoteError('');
    setRunError('');
    setStatus('');
    setOptionValues(selected.options ? runtimeInitialValues(selected.options) : {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.key]);

  useEffect(() => {
    setQuote(null);
    setQuoteError('');
    setRunError('');
  }, [selectedKey, seconds, prompt, JSON.stringify(optionValues)]);

  useEffect(() => () => { if (pollRef.current !== null) window.clearInterval(pollRef.current); }, []);

  useEffect(() => {
    if (!quote) return;
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, [quote]);

  const optionParams = useMemo(
    () => (selected?.options ? runtimeParams(selected.options.fields, optionValues) : {}),
    [selected, optionValues],
  );

  const promptValid = !selected?.promptField || prompt.trim().length > 0;
  const secondsValue = selected?.duration ? seconds : null;
  const secondsValid = !selected?.duration || (
    typeof secondsValue === 'number' && Number.isInteger(secondsValue)
    && secondsValue >= selected.minSeconds && secondsValue <= selected.maxSeconds
    && (!selected.durationValues.length || selected.durationValues.includes(secondsValue))
  );
  const canQuote = Boolean(selected && promptValid && secondsValid);
  const paramsKey = useMemo(() => JSON.stringify(optionParams), [optionParams]);

  const details = useMemo(() => {
    const list: { label: string; value: string }[] = [];
    if (selected) list.push({ label: 'Modèle', value: selected.name });
    if (selected?.duration) list.push({ label: 'Durée ajoutée', value: secondsValue !== null ? `${secondsValue} s` : '—' });
    if (selected?.promptField && prompt.trim()) list.push({ label: 'Suite décrite', value: prompt.trim() });
    for (const field of selected?.options?.fields ?? []) {
      const raw = optionParams[field.key];
      if (raw === undefined) continue;
      list.push({ label: humanFieldLabel(field.key), value: typeof raw === 'boolean' ? (raw ? 'Oui' : 'Non') : String(raw) });
    }
    return list;
  }, [selected, secondsValue, prompt, optionParams]);

  const previewCredits = useMemo(() => {
    if (!source.preview || !selected?.catalogue) return null;
    const draft = initialDraft(selected.catalogue);
    if (selected.duration && secondsValue !== null) draft[selected.duration.field] = secondsValue;
    return exampleQuoteCredits(selected.catalogue, draft);
  }, [source.preview, selected, secondsValue]);

  // Devis réel : redemandé à chaque changement de modèle, durée ou option.
  useEffect(() => {
    if (source.preview) return;
    if (!selected?.runtimeId || !source.fileId || !canQuote) {
      setQuoting(false);
      setQuote(null);
      return;
    }
    const seq = ++seqRef.current;
    let alive = true;
    setQuoting(true);
    setQuote(null);
    setQuoteError('');
    const timer = window.setTimeout(() => {
      const params: Record<string, unknown> = { ...optionParams };
      if (selected.promptField) params[selected.promptField] = prompt.trim();
      quoteRuntimeExtension({
        sourceFileId: source.fileId!, modelId: selected.runtimeId!, extensionSeconds: secondsValue, params,
      })
        .then((result) => { if (alive && seq === seqRef.current) setQuote(result); })
        .catch((error) => { if (alive && seq === seqRef.current) setQuoteError(asAppError(error).message); })
        .finally(() => { if (alive && seq === seqRef.current) setQuoting(false); });
    }, 500);
    return () => { alive = false; window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source.preview, source.fileId, selected?.runtimeId, selected?.promptField, canQuote, secondsValue, prompt, paramsKey]);

  const quoteExpired = Boolean(quote && !source.preview && Date.parse(quote.expires_at) <= now);
  const usableQuote = Boolean(quote && !quoteExpired && canQuote);
  const active = ['queued', 'submitting', 'processing', 'uncertain'].includes(status);

  const launch = useCallback(async () => {
    if (!selected || !canQuote || starting || active) return;
    setStarting(true);
    setRunError('');
    if (source.preview) {
      window.setTimeout(() => {
        setStarting(false);
        onPreviewDone({
          title: `${selected.name} — extension de « ${source.title} »`,
          credits: previewCredits ?? 0,
          modelName: selected.name,
          sourceTitle: source.title,
          poster: source.poster ?? '/studio-examples/cosmetique.jpg',
        });
      }, 650);
      return;
    }
    if (!usableQuote || !quote || !selected.runtimeId || !source.fileId) { setStarting(false); return; }
    try {
      const params: Record<string, unknown> = { ...optionParams };
      if (selected.promptField) params[selected.promptField] = prompt.trim();
      // Revalidation avant débit : le serveur remesure le coût fournisseur.
      const fresh = await quoteRuntimeExtension({
        sourceFileId: source.fileId, modelId: selected.runtimeId, extensionSeconds: secondsValue, params, refresh: true,
      });
      setQuote(fresh);
      if (fresh.credits !== quote.credits || fresh.extension.extension_seconds !== quote.extension.extension_seconds) {
        setQuoteError(`Le coût a changé : ${fresh.credits} crédit${fresh.credits > 1 ? 's' : ''}. Confirmez le nouveau montant pour étendre.`);
        return;
      }
      const started = await startRuntimeExtension({
        quoteId: fresh.quote_id, requestKey: newRuntimeRequestKey(), sourceFileId: source.fileId, extensionSeconds: secondsValue,
      });
      setStatus(started.status || 'queued');
      if (pollRef.current !== null) window.clearInterval(pollRef.current);
      pollRef.current = window.setInterval(async () => {
        try {
          const state = await readRuntimeJob(started.job_id);
          setStatus(state.status);
          if (isTerminalRuntimeStatus(state.status)) {
            if (pollRef.current !== null) { window.clearInterval(pollRef.current); pollRef.current = null; }
            if (state.status === 'succeeded') onDone(started.job_id);
            else setRunError('L’extension a échoué. Les crédits réservés ont été restitués.');
          }
        } catch { /* un tick peut échouer sans perdre la tâche */ }
      }, 4000);
    } catch (error) {
      setRunError(asAppError(error).message);
    } finally {
      setStarting(false);
    }
  }, [selected, canQuote, starting, active, source, previewCredits, usableQuote, quote, optionParams, prompt, secondsValue, onDone, onPreviewDone]);

  const creditsToShow = source.preview ? previewCredits : quote?.credits ?? null;
  const balanceToShow = source.preview ? previewBalance : quote?.balance ?? previewBalance;

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Étendre la vidéo">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-white/10 bg-[#06090b] p-4 sm:rounded-2xl sm:p-5" data-testid="studio-extend-panel">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[#67E8F9]/80"><Scissors size={12} /> Extension vidéo</p>
            <h2 className="mt-1 text-[18px] font-semibold text-white">Étendre cette vidéo</h2>
            <p className="mt-1 text-[11.5px] text-[#7b8792]">Source associée : {source.title}</p>
            <p className="mt-2 max-w-md text-[11.5px] leading-relaxed text-[#8c99a4]">Choisissez un modèle compatible, la durée de prolongement, puis décrivez la suite de la scène : le coût en crédits s’affichera avant la confirmation.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer le panneau d’extension" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/10 text-[#7b8792] transition hover:text-white">
            <X size={16} />
          </button>
        </div>

        {loading ? (
          <p className="mt-4 flex items-center gap-2 text-[12px] text-[#8c99a4]"><Loader2 size={14} className="animate-spin" /> Recherche des modèles compatibles avec cette vidéo…</p>
        ) : loadError ? (
          <p role="alert" className="mt-4 rounded-xl border border-amber-400/25 bg-amber-400/[0.06] px-3 py-2.5 text-[11.5px] leading-relaxed text-amber-200">{loadError}</p>
        ) : options.length === 0 ? (
          <p role="status" data-testid="studio-extend-none" className="mt-4 rounded-xl border border-white/[0.08] bg-white/[0.02] px-3 py-3 text-[12px] leading-relaxed text-[#9aa7b2]">
            Aucun modèle de prolongement n’est compatible avec cette vidéo pour le moment.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            <section>
              <p className="stx-label">Modèle compatible avec cette vidéo</p>
              <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {options.map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    data-testid="studio-extend-model"
                    data-model-id={option.providerId}
                    aria-pressed={option.key === selected?.key}
                    onClick={() => setSelectedKey(option.key)}
                    className={cn('stx-model flex items-center gap-2.5 text-left', option.key === selected?.key && 'stx-model-active')}
                  >
                    <span className={cn('grid h-5 w-5 shrink-0 place-items-center rounded-full border transition', option.key === selected?.key ? 'border-[#22D3EE] bg-[#22D3EE] text-[#03181d]' : 'border-white/15 text-transparent')}>
                      <Check size={11} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12px] font-semibold leading-snug text-white">{option.name}</span>
                      <span className="mt-0.5 block text-[10px] leading-relaxed text-[#7b8792]">
                        {extensionKindLabel(option.extensionKind)}
                        {option.duration ? ` · ${option.minSeconds}–${option.maxSeconds} s` : ' · durée fournisseur'}
                      </span>
                    </span>
                    {source.preview && option.status && (
                      <span className="stx-status stx-status-verification shrink-0">{modelStatusLabel(option.status)}</span>
                    )}
                  </button>
                ))}
              </div>
              {incompatible > 0 && (
                <p className="mt-2 text-[10.5px] leading-relaxed text-[#6f7c87]">
                  {incompatible} modèle{incompatible > 1 ? 's' : ''} non compatible{incompatible > 1 ? 's' : ''} avec cette vidéo ne sont pas proposés.
                </p>
              )}
            </section>

            {selected && (
              <>
                {selected.duration ? (
                  <section data-testid="studio-extend-duration">
                    <div className="flex items-center justify-between gap-2">
                      <p className="stx-label">{selected.duration.label}</p>
                      <span className="text-[11px] font-medium text-[#A5F3FC] tabular-nums">{secondsValue ?? '—'} s</span>
                    </div>
                    {selected.duration.kind === 'select' ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {selected.duration.options.map((option) => (
                          <button
                            key={option}
                            type="button"
                            aria-pressed={secondsValue === option}
                            disabled={starting || active}
                            onClick={() => setSeconds(option)}
                            className={cn('stx-choice min-w-[52px] tabular-nums', secondsValue === option && 'stx-choice-active')}
                          >
                            {option} s
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="mt-3 flex items-center gap-3">
                        <input
                          type="range"
                          min={selected.minSeconds}
                          max={selected.maxSeconds}
                          step={selected.duration.step}
                          value={Math.min(Math.max(Number(secondsValue ?? selected.minSeconds), selected.minSeconds), selected.maxSeconds)}
                          disabled={starting || active}
                          aria-label={selected.duration.label}
                          onChange={(event) => setSeconds(Number(event.target.value))}
                          className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-[#22D3EE]"
                        />
                      </div>
                    )}
                    <p className="mt-1.5 text-[10.5px] text-[#7b8792]">
                      Durées prises en charge par ce modèle : {selected.minSeconds} à {selected.maxSeconds} s.
                    </p>
                  </section>
                ) : (
                  <p className="text-[11.5px] leading-relaxed text-[#8b98a3]">Ce modèle prolonge la vidéo sans durée à saisir : le fournisseur décide de la durée ajoutée. Le devis reste calculé par le serveur.</p>
                )}

                {selected.promptField && (
                  <section>
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor={`extend-${selected.promptField}`} className="flex items-center gap-1.5 text-[13px] font-semibold text-white">
                        Décrivez la suite <span className="text-[#67E8F9]">*</span>
                      </label>
                      <span className="text-[10.5px] tabular-nums text-[#7b8792]">{prompt.length}/2000</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#8c99a4]">Décrivez uniquement ce qui se passe après la dernière image de la vidéo source.</p>
                    <AutoTextarea
                      id={`extend-${selected.promptField}`}
                      data-testid="studio-extend-prompt"
                      minRows={5} maxRows={12}
                      maxLength={2000}
                      value={prompt}
                      disabled={starting || active}
                      onChange={(event) => setPrompt(event.target.value)}
                      placeholder="Ex. Le personnage continue de marcher vers la rue éclairée, la caméra recule doucement…"
                      className="stx-input mt-2 min-h-[110px] text-base leading-relaxed sm:text-[13px]"
                    />
                  </section>
                )}

                {selected.options && selected.options.fields.length > 0 && (
                  <section className="grid grid-cols-1 gap-3 sm:grid-cols-2" data-testid="studio-extend-options">
                    {selected.options.fields.map((field) => (
                      <label key={field.key} className="block">
                        <span className="stx-label">{humanFieldLabel(field.key)}</span>
                        {field.enumValues ? (
                          <select
                            className="stx-input mt-1.5 min-h-11 py-2.5"
                            value={typeof optionValues[field.key] === 'string' ? String(optionValues[field.key]) : ''}
                            disabled={starting || active}
                            onChange={(event) => setOptionValues((previous) => ({ ...previous, [field.key]: event.target.value }))}
                          >
                            <option value="">Par défaut du modèle</option>
                            {field.enumValues.map((option) => <option key={option} value={option}>{option}</option>)}
                          </select>
                        ) : field.type === 'boolean' ? (
                          <button
                            type="button"
                            role="switch"
                            aria-checked={optionValues[field.key] === true}
                            aria-label={humanFieldLabel(field.key)}
                            disabled={starting || active}
                            onClick={() => setOptionValues((previous) => ({ ...previous, [field.key]: previous[field.key] !== true }))}
                            className={cn('mt-1.5 inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-[11.5px]', optionValues[field.key] === true ? 'border-[#22D3EE]/50 bg-[#22D3EE]/10 text-[#A5F3FC]' : 'border-white/10 text-[#7b8792]')}
                          >
                            {optionValues[field.key] === true ? 'Oui' : 'Non'}
                          </button>
                        ) : (
                          <input
                            type={field.type === 'number' || field.type === 'integer' ? 'number' : 'text'}
                            inputMode={field.type === 'number' || field.type === 'integer' ? 'decimal' : undefined}
                            min={runtimeNumberBounds(field).min ?? undefined}
                            max={runtimeNumberBounds(field).max ?? undefined}
                            step={runtimeNumberBounds(field).step}
                            className="stx-input mt-1.5 min-h-11 py-2.5"
                            disabled={starting || active}
                            value={optionValues[field.key] === undefined ? '' : String(optionValues[field.key])}
                            onChange={(event) => setOptionValues((previous) => ({ ...previous, [field.key]: event.target.value }))}
                          />
                        )}
                      </label>
                    ))}
                  </section>
                )}

                <section className="stx-quote" data-testid="studio-extend-quote" aria-live="polite">
                  <div className="flex items-center justify-between gap-2">
                    <p className="stx-label text-[#A5F3FC]/80">Devis de l’extension</p>
                    <span className="stx-chip">{source.preview ? 'Exemple' : 'Devis serveur'}</span>
                  </div>
                  {!canQuote ? (
                    <p className="mt-2.5 text-[12px] leading-relaxed text-[#9aa7b2]">
                      {!promptValid ? 'Décrivez la suite pour obtenir le devis.' : `Choisissez une durée entre ${selected.minSeconds} et ${selected.maxSeconds} secondes.`}
                    </p>
                  ) : source.preview ? (
                    <div className="mt-2.5">
                      <p data-testid="studio-extend-credits" className="text-[24px] font-semibold leading-none text-white tabular-nums">
                        {previewCredits ?? '—'} crédit{(previewCredits ?? 0) > 1 ? 's' : ''}
                      </p>
                      <p className="mt-2 text-[10.5px] leading-relaxed text-[#7b8792]">Montant d’exemple pour l’aperçu visuel. En production, le serveur calcule le devis exact avant le prolongement.</p>
                    </div>
                  ) : quoting ? (
                    <p className="mt-2.5 flex items-center gap-2 text-[12.5px] text-[#9aa7b2]"><span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#22D3EE]/25 border-t-[#22D3EE]" /> Calcul du devis par le serveur…</p>
                  ) : quote ? (
                    <div className="mt-2.5 space-y-2">
                      <div className="flex items-end justify-between gap-3">
                        <p data-testid="studio-extend-credits" className="text-[24px] font-semibold leading-none text-white tabular-nums">{quote.credits} crédit{quote.credits > 1 ? 's' : ''}</p>
                        <p className="pb-0.5 text-right text-[10.5px] leading-snug text-[#8c99a4]">Solde après extension<br /><span className="text-[12px] font-medium text-[#d7dee4] tabular-nums">{Math.max(0, quote.balance - quote.credits)} crédits</span></p>
                      </div>
                      <dl className="space-y-1 border-t border-white/[0.07] pt-2 text-[11px]">
                        {details.map((detail) => (
                          <div key={detail.label} className="flex justify-between gap-3"><dt className="text-[#7b8792]">{detail.label}</dt><dd className="max-w-[65%] truncate text-right text-[#d7dee4]">{detail.value}</dd></div>
                        ))}
                        <div className="flex justify-between gap-3"><dt className="text-[#7b8792]">Solde actuel</dt><dd className="text-right text-[#d7dee4] tabular-nums">{quote.balance} crédits</dd></div>
                      </dl>
                      {quote.balance < quote.credits && <p className="text-[11px] text-amber-200">Solde insuffisant : rechargez avant d’étendre la vidéo.</p>}
                    </div>
                  ) : (
                    <p role="alert" className="mt-2.5 text-[12px] leading-relaxed text-amber-200">{quoteError || 'Devis indisponible pour le moment.'}</p>
                  )}
                  {quoteError && quote && (
                    <p role="alert" className="mt-2 rounded-lg border border-amber-400/25 bg-amber-400/[0.06] px-2.5 py-2 text-[11px] leading-relaxed text-amber-200">{quoteError}</p>
                  )}
                  {quoteExpired && <p className="mt-2 text-[11px] text-amber-200">Devis expiré : modifiez un paramètre pour obtenir un prix à jour.</p>}
                </section>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                  <p className="flex items-start gap-1.5 text-[10.5px] leading-relaxed text-[#7b8792]">
                    <AlertCircle size={12} className="mt-0.5 shrink-0" /> La vidéo source reste inchangée. Chaque extension a son propre devis et sa propre réservation.
                  </p>
                  <button
                    type="button"
                    data-testid="studio-extend-launch"
                    className="stx-btn-primary min-h-10 w-auto px-5 text-[12.5px]"
                    disabled={Boolean(starting || active || !canQuote || (!source.preview && (!usableQuote || (quote ? balanceToShow < quote.credits : true))))}
                    onClick={() => void launch()}
                  >
                    {starting || active ? <Loader2 size={15} className="animate-spin" /> : <Scissors size={14} />}
                    {active ? 'Extension en cours…' : starting ? 'Préparation…' : source.preview ? 'Étendre (aperçu)' : `Étendre · ${creditsToShow ?? '—'} crédit${(creditsToShow ?? 0) > 1 ? 's' : ''}`}
                  </button>
                </div>

                {status && (
                  <p className="flex items-center gap-1.5 text-[12px] text-[#9aa7b2]" data-testid="studio-extend-status">
                    <Clock3 size={13} className={active ? 'animate-pulse text-[#67E8F9]' : ''} />
                    {active ? 'Prolongement en cours…' : status === 'succeeded' ? 'Prolongement terminé' : 'Prolongement interrompu'}
                  </p>
                )}
                {runError && <p role="alert" className="text-[12px] text-rose-300">{runError}</p>}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
