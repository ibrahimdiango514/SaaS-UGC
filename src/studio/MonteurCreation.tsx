/**
 * SORAHNEX Studio — monteur de création unique.
 *
 * Une seule entrée : le catalogue public complet (874 fiches réelles, lues sur
 * les deux endpoints publics du fournisseur), rangé par usage, puis la fiche
 * de chaque modèle avec ses champs obligatoires, sa durée réelle et la
 * construction typée du payload (entiers entiers, tableaux tableaux).
 *
 * Aucun nom de fournisseur technique, aucun prix monétaire, aucune clé : le
 * catalogue est un fichier statique généré par `scripts/build-studio-catalogue.mjs`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowLeft, ArrowRight, Check, ChevronDown, Clock3, Coins,
  Loader2, Search, ShieldCheck, SlidersHorizontal, Sparkles, Wand2, X,
} from 'lucide-react';
import taxonomyData from './catalogue/taxonomy.json';
import type {
  CatalogueDuration, CatalogueFile, CatalogueModel, CatalogueParam, TaxonomyEntry,
} from './catalogue/types';
import {
  buildPayload, durationLabel, durationValueLabel, formatCredits, initialValues,
  validateDraft, type DraftValues, type FieldValue,
} from './catalogue/payload';

const TAXONOMY = taxonomyData as TaxonomyEntry[];

const PAGE_SIZE = 24;

function categoryLabel(id: string): string {
  return TAXONOMY.find((entry) => entry.id === id)?.label ?? id;
}

function availabilityTone(status: CatalogueModel['availability']['status']): string {
  if (status === 'public') return 'border-emerald-400/25 bg-emerald-400/[0.07] text-emerald-200';
  if (status === 'coming_soon') return 'border-[#FF8A3D]/30 bg-[#FF8A3D]/[0.08] text-[#FFC49B]';
  return 'border-[#FB7185]/30 bg-[#FB7185]/[0.08] text-[#FFC2CE]';
}

function availabilityLabel(model: CatalogueModel): string {
  switch (model.availability.status) {
    case 'public': return 'Disponible';
    case 'coming_soon': return 'Bientôt disponible';
    case 'disabled': return 'Désactivé';
    default: return 'Fiche à vérifier';
  }
}

function durationSummary(model: CatalogueModel): string | null {
  if (!model.duration) return null;
  return durationLabel(model.duration);
}

/* ------------------------------------------------------------------ champs */

function FieldInput({ param, value, error, onChange }: {
  param: CatalogueParam;
  value: FieldValue | undefined;
  error?: string;
  onChange: (value: FieldValue) => void;
}) {
  const inputId = `champ-${param.key}`;
  const describedBy = error ? `${inputId}-erreur` : undefined;
  const base = 'mt-1.5 w-full rounded-xl border border-white/12 bg-black/35 px-3 py-2.5 text-[13px] text-[#F7F2FA] outline-none transition placeholder:text-white/25 focus:border-[#F0389E]/70 focus:ring-2 focus:ring-[#F0389E]/20 min-h-11';
  const label = (
    <span className="flex items-baseline justify-between gap-2">
      <label htmlFor={inputId} className="text-[12px] font-medium text-[#E9E0F1]">
        {param.label}
        {param.required ? <span aria-hidden="true" className="ml-1 text-[#FF8A3D]">*</span> : null}
      </label>
      <span className="shrink-0 text-[9.5px] uppercase tracking-[0.12em] text-white/30">{param.type}</span>
    </span>
  );

  if (param.type === 'boolean') {
    return (
      <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5">
        <label htmlFor={inputId} className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-[12px] text-[#E9E0F1]">
          <span>{param.label}{param.required ? <span className="ml-1 text-[#FF8A3D]">*</span> : null}</span>
          <input
            id={inputId}
            type="checkbox"
            checked={value === true}
            onChange={(event) => onChange(event.target.checked)}
            className="h-5 w-5 accent-[#F0389E]"
          />
        </label>
        {param.description ? <p className="mt-1 text-[10.5px] leading-relaxed text-white/35">{param.description}</p> : null}
        {error ? <p id={describedBy} className="mt-1 text-[11px] text-[#FFC2CE]">{error}</p> : null}
      </div>
    );
  }

  if (param.type === 'enum') {
    return (
      <div>
        {label}
        <select
          id={inputId}
          value={value === undefined || value === null ? '' : String(value)}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
          className={base}
        >
          <option value="">— Choisir une valeur —</option>
          {(param.options ?? []).map((option) => (
            <option key={String(option)} value={String(option)}>{String(option)}</option>
          ))}
        </select>
        {param.description ? <p className="mt-1 text-[10.5px] leading-relaxed text-white/35">{param.description}</p> : null}
        {error ? <p id={describedBy} className="mt-1 text-[11px] text-[#FFC2CE]">{error}</p> : null}
      </div>
    );
  }

  if (param.type === 'array' || param.type === 'object') {
    const text = Array.isArray(value) ? value.join('\n') : value === null || value === undefined ? '' : String(value);
    return (
      <div>
        {label}
        <textarea
          id={inputId}
          rows={3}
          value={text}
          aria-describedby={describedBy}
          placeholder={param.type === 'array' ? 'Une valeur par ligne (ou séparées par des virgules)' : '{ "clé": "valeur" }'}
          onChange={(event) => onChange(event.target.value)}
          className={`${base} resize-y font-mono text-[12px]`}
        />
        <p className="mt-1 text-[10.5px] leading-relaxed text-white/35">
          {param.type === 'array'
            ? `Envoyé comme tableau${param.itemType === 'int' ? ' d’entiers' : param.itemType === 'number' ? ' de nombres' : ''}.`
            : 'Envoyé comme objet JSON.'}
        </p>
        {error ? <p id={describedBy} className="mt-1 text-[11px] text-[#FFC2CE]">{error}</p> : null}
      </div>
    );
  }

  const inputType = param.type === 'int' || param.type === 'number'
    ? 'number'
    : param.format === 'uri' || param.key.endsWith('_url') || param.key.endsWith('url') ? 'url' : 'text';

  return (
    <div>
      {label}
      <input
        id={inputId}
        type={inputType}
        value={value === undefined || value === null ? '' : String(value)}
        aria-describedby={describedBy}
        step={param.type === 'int' ? 1 : param.step ?? 'any'}
        min={param.min}
        max={param.max}
        inputMode={param.type === 'int' || param.type === 'number' ? 'numeric' : undefined}
        placeholder={param.default !== undefined ? `Valeur par défaut : ${String(param.default)}` : ''}
        onChange={(event) => onChange(event.target.value)}
        className={base}
      />
      {param.description ? <p className="mt-1 text-[10.5px] leading-relaxed text-white/35">{param.description}</p> : null}
      {error ? <p id={describedBy} className="mt-1 text-[11px] text-[#FFC2CE]">{error}</p> : null}
    </div>
  );
}

function DurationControl({ duration, value, onChange }: {
  duration: CatalogueDuration;
  value: FieldValue | undefined;
  onChange: (value: number) => void;
}) {
  const current = typeof value === 'number' ? value : Number(value);
  const safe = Number.isFinite(current) ? current : duration.default;
  return (
    <div data-testid="monteur-duration" className="rounded-2xl border border-white/10 bg-[#0A0512] p-3.5">
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-[12px] font-semibold text-[#F7F2FA]">
          <Clock3 size={13} className="text-[#FF8A3D]" /> {duration.label}
          {duration.required ? <span className="text-[#FF8A3D]">*</span> : null}
        </p>
        <span className="rounded-md bg-[#F0389E]/15 px-2 py-0.5 text-[12px] font-semibold text-[#FFB3D6]">
          {durationValueLabel(duration, safe)}
        </span>
      </div>
      {duration.kind === 'range' ? (
        <>
          <input
            aria-label={`${duration.label}, de ${duration.min} à ${duration.max}`}
            type="range"
            min={duration.min}
            max={duration.max}
            step={duration.step ?? 1}
            value={safe}
            onChange={(event) => onChange(Number(event.target.value))}
            className="mt-3 h-2 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-[#F0389E]"
          />
          <div className="mt-1 flex justify-between text-[10px] text-white/35">
            <span>{duration.min} {duration.unit === 'images' ? 'images' : 's'}</span>
            <span>{duration.max} {duration.unit === 'images' ? 'images' : 's'}</span>
          </div>
        </>
      ) : (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {(duration.options ?? []).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => onChange(option)}
              aria-pressed={safe === option}
              className={`inline-flex min-h-11 items-center rounded-lg border px-3 text-[12px] font-medium transition ${
                safe === option
                  ? 'border-[#F0389E]/60 bg-[#F0389E]/15 text-white'
                  : 'border-white/10 bg-white/[0.02] text-white/60 hover:border-white/25 hover:text-white'
              }`}
            >
              {option} {duration.unit === 'images' ? 'images' : 's'}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------- fiche */

function ModelSheet({ model, onClose }: { model: CatalogueModel; onClose: () => void }) {
  const [values, setValues] = useState<DraftValues>(() => initialValues(model));
  const [submitted, setSubmitted] = useState(false);
  const [showPayload, setShowPayload] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setValues(initialValues(model));
    setSubmitted(false);
    setShowPayload(false);
  }, [model.id]);

  const durationKey = model.duration?.field;
  const requiredParams = model.params.filter((param) => param.required && param.key !== durationKey);
  const optionalParams = model.params.filter((param) => !param.required && param.key !== durationKey);
  const validation = validateDraft(model, values);
  const payload = buildPayload(model, values);

  const setValue = (key: string, value: FieldValue) => {
    setValues((current) => ({ ...current, [key]: value }));
  };

  const scrollToSheet = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      sheetRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  useEffect(() => { scrollToSheet(); }, [model.id]);

  return (
    <section
      ref={sheetRef}
      data-testid="monteur-fiche"
      aria-label={`Fiche du modèle ${model.name}`}
      className="scroll-mt-24 overflow-hidden rounded-3xl border border-white/10 bg-[#08030F]"
    >
      <header className="relative border-b border-white/10 p-4 sm:p-5">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_0%,rgba(240,56,158,.18),transparent_55%)]" />
        <div className="relative flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#FF8A3D]">Fiche du modèle</p>
            <h2 className="mt-1 font-display text-xl font-semibold tracking-[-0.03em] text-white sm:text-2xl">{model.name}</h2>
            <p className="mt-2 text-[12.5px] leading-6 text-[#B9AFC7]">{model.description || 'Aucune description fournie par la fiche.'}</p>
          </div>
          <button type="button" onClick={onClose} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/10 text-white/50 transition hover:border-white/25 hover:text-white" aria-label="Fermer la fiche">
            <X size={16} />
          </button>
        </div>
        <div className="relative mt-3 flex flex-wrap items-center gap-1.5">
          {model.categories.map((id) => (
            <span key={id} className="rounded-full border border-[#F0389E]/25 bg-[#F0389E]/[0.08] px-2.5 py-1 text-[10.5px] text-[#FFB3D6]">
              {categoryLabel(id)}
            </span>
          ))}
          <span className={`rounded-full border px-2.5 py-1 text-[10.5px] font-medium ${availabilityTone(model.availability.status)}`}>
            {availabilityLabel(model)}
          </span>
        </div>
      </header>

      <div className="space-y-4 p-4 sm:p-5">
        {model.availability.status !== 'public' ? (
          <div data-testid="monteur-disponibilite" className="flex items-start gap-2 rounded-2xl border border-[#FF8A3D]/25 bg-[#FF8A3D]/[0.06] px-3.5 py-3 text-[12px] leading-relaxed text-[#FFD1B3]">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <span><b className="font-semibold">Modèle visible mais indisponible.</b> {model.availability.reason}</span>
          </div>
        ) : null}

        {model.duration ? (
          <DurationControl
            duration={model.duration}
            value={values[model.duration.field]}
            onChange={(value) => setValue(model.duration!.field, value)}
          />
        ) : null}

        <div data-testid="monteur-required">
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#FF8A3D]">
            <ShieldCheck size={13} /> Champs obligatoires ({requiredParams.length + (model.duration?.required ? 1 : 0)})
          </p>
          {requiredParams.length ? (
            <div className="mt-2.5 space-y-3">
              {requiredParams.map((param) => (
                <FieldInput
                  key={param.key}
                  param={param}
                  value={values[param.key]}
                  error={submitted ? validation.errors[param.key] : undefined}
                  onChange={(value) => setValue(param.key, value)}
                />
              ))}
            </div>
          ) : (
            <p className="mt-2 rounded-xl border border-dashed border-white/10 px-3 py-2.5 text-[11.5px] text-white/40">
              Ce modèle ne déclare aucun champ obligatoire en dehors de la durée.
            </p>
          )}
        </div>

        {optionalParams.length ? (
          <details className="group rounded-2xl border border-white/10 bg-white/[0.015]">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3.5 text-[12px] font-medium text-[#E9E0F1]">
              <span className="flex items-center gap-2"><SlidersHorizontal size={13} className="text-[#FB7185]" /> Paramètres optionnels ({optionalParams.length})</span>
              <ChevronDown size={14} className="transition group-open:rotate-180" />
            </summary>
            <div className="space-y-3 border-t border-white/10 p-3.5">
              {optionalParams.map((param) => (
                <FieldInput
                  key={param.key}
                  param={param}
                  value={values[param.key]}
                  error={submitted ? validation.errors[param.key] : undefined}
                  onChange={(value) => setValue(param.key, value)}
                />
              ))}
            </div>
          </details>
        ) : null}

        <div className="rounded-2xl border border-white/10 bg-[linear-gradient(120deg,rgba(240,56,158,.10),rgba(139,43,255,.06))] p-3.5">
          <p className="flex items-center gap-2 text-[12px] font-semibold text-white">
            <Coins size={14} className="text-[#FF8A3D]" /> Crédits
          </p>
          <p className="mt-1.5 text-[13px] font-semibold text-[#FFB3D6]" data-testid="monteur-credits">
            {formatCredits(null) ?? 'À confirmer par le serveur avant la génération'}
          </p>
          <p className="mt-1 text-[10.5px] leading-relaxed text-white/40">
            Seul le nombre de crédits est présenté. Aucun prix monétaire n’est affiché.
          </p>
        </div>

        {submitted && !validation.ok ? (
          <div role="alert" className="rounded-2xl border border-[#FB7185]/30 bg-[#FB7185]/[0.07] px-3.5 py-3 text-[12px] leading-relaxed text-[#FFC2CE]">
            {validation.missing.length ? (
              <p>{validation.missing.length} champ(s) obligatoire(s) à renseigner : {validation.missing.map((key) => model.params.find((p) => p.key === key)?.label ?? key).join(', ')}.</p>
            ) : null}
            {Object.keys(validation.errors).length ? (
              <p className="mt-1">Certaines valeurs ne respectent pas le type déclaré par la fiche.</p>
            ) : null}
          </div>
        ) : null}

        {submitted && validation.ok && payload.ok ? (
          <div data-testid="monteur-payload" className="rounded-2xl border border-emerald-400/25 bg-emerald-400/[0.06] px-3.5 py-3">
            <p className="flex items-center gap-2 text-[12px] font-semibold text-emerald-200">
              <Check size={14} /> Configuration valide
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-emerald-100/75">
              Tous les champs obligatoires sont renseignés. Les entiers partent en entiers, les tableaux en tableaux,
              les booléens en booléens.
            </p>
            <button
              type="button"
              onClick={() => setShowPayload((current) => !current)}
              className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-[11px] font-semibold text-emerald-200 underline-offset-4 hover:underline"
            >
              {showPayload ? 'Masquer' : 'Afficher'} le payload exact
              <ArrowRight size={12} />
            </button>
            {showPayload ? (
              <pre className="mt-2 max-h-56 overflow-auto rounded-xl border border-white/10 bg-black/50 p-3 text-[10.5px] leading-relaxed text-[#E9E0F1]">
                {JSON.stringify(payload.payload, null, 2)}
              </pre>
            ) : null}
          </div>
        ) : null}

        <button
          type="button"
          data-testid="monteur-verifier"
          onClick={() => { setSubmitted(true); setShowPayload(false); }}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F0389E] via-[#FB7185] to-[#FF8A3D] px-5 text-[13.5px] font-semibold text-[#1A0510] transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A3D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#08030F]"
        >
          <Wand2 size={15} /> Vérifier la configuration
        </button>
        <p className="text-center text-[10px] leading-relaxed text-white/30">
          La génération n’est pas déclenchée depuis cet écran : le devis en crédits est confirmé côté serveur avant tout lancement.
        </p>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------- page */

export default function MonteurCreation() {
  const [models, setModels] = useState<CatalogueModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'catalogue' | 'name'>('catalogue');
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetch('/catalogue/sorahnex-studio.json', { signal, headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as CatalogueFile;
      if (!Array.isArray(data.models)) throw new Error('catalogue illisible');
      setModels(data.models);
    } catch (error) {
      if (signal?.aborted) return;
      setLoadError('Le catalogue n’a pas pu être chargé. Réessayez.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const counts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const model of models) for (const id of model.categories) out[id] = (out[id] ?? 0) + 1;
    return out;
  }, [models]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('fr');
    const base = models.filter((model) => {
      if (category !== 'all' && !model.categories.includes(category)) return false;
      if (!needle) return true;
      const haystack = `${model.name} ${model.description} ${model.id} ${model.categories.map(categoryLabel).join(' ')}`.toLocaleLowerCase('fr');
      return haystack.includes(needle);
    });
    return sort === 'name' ? [...base].sort((a, b) => a.name.localeCompare(b.name, 'fr')) : base;
  }, [models, category, query, sort]);

  const shown = filtered.slice(0, visible);
  const selected = selectedId ? models.find((model) => model.id === selectedId) ?? null : null;

  const patchCategory = (id: string) => { setCategory(id); setVisible(PAGE_SIZE); };
  const patchQuery = (value: string) => { setQuery(value); setVisible(PAGE_SIZE); };

  // Sous 1280 px la fiche passe SOUS la liste : sans ce rappel, choisir un
  // modèle ne montrerait aucun changement visible, la fiche restant hors écran.
  const ficheRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!selectedId) return;
    const target = ficheRef.current;
    if (!target || typeof window === 'undefined' || window.innerWidth >= 1280) return;
    target.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [selectedId]);

  return (
    <div data-testid="monteur-creation" className="min-h-[calc(100dvh-4rem)] bg-[#050106] px-3 pb-16 pt-4 text-[#F7F2FA] sm:px-5 lg:px-7">
      <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-[28rem] bg-[radial-gradient(ellipse_at_15%_-10%,rgba(240,56,158,.22),transparent_60%),radial-gradient(ellipse_at_90%_0%,rgba(139,43,255,.18),transparent_58%)]" />

      <header className="mx-auto max-w-[1500px]">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#FF8A3D]">
              <Sparkles size={12} /> Studio · monteur de création
            </p>
            <h1 className="mt-1.5 font-display text-2xl font-semibold tracking-[-0.04em] text-white sm:text-3xl">
              Choisissez un modèle, réglez-le, vérifiez avant de lancer.
            </h1>
            <p className="mt-1.5 max-w-2xl text-[12.5px] leading-6 text-[#B9AFC7]">
              Un seul monteur : le catalogue complet est classé par usage, chaque fiche affiche sa durée réelle et tous
              ses champs obligatoires.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-3 py-2 text-right">
              <p className="text-[9.5px] uppercase tracking-[0.16em] text-white/35">Modèles classés</p>
              <p className="text-lg font-semibold text-white">{loading ? '…' : models.length}</p>
            </div>
            <Link to="/app" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/10 px-3 text-[12px] text-white/70 transition hover:border-white/25 hover:text-white">
              <ArrowLeft size={13} /> Mes espaces
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto mt-5 grid max-w-[1500px] gap-4 lg:grid-cols-[250px_minmax(0,1fr)] xl:grid-cols-[250px_minmax(0,1fr)_430px]">
        <aside className="min-w-0 lg:sticky lg:top-20 lg:self-start">
          <p className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/35">Catégories</p>
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
            <button
              type="button"
              onClick={() => patchCategory('all')}
              aria-pressed={category === 'all'}
              className={`inline-flex min-h-11 shrink-0 items-center justify-between gap-2 rounded-xl border px-3 text-left text-[12px] transition lg:w-full ${
                category === 'all' ? 'border-[#F0389E]/50 bg-[#F0389E]/[0.12] text-white' : 'border-white/10 bg-white/[0.02] text-white/60 hover:border-white/25 hover:text-white'
              }`}
            >
              <span>Tous</span><span className="text-[10px] text-white/40">{models.length}</span>
            </button>
            {TAXONOMY.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => patchCategory(entry.id)}
                aria-pressed={category === entry.id}
                title={entry.description}
                className={`inline-flex min-h-11 shrink-0 items-center justify-between gap-2 rounded-xl border px-3 text-left text-[12px] transition lg:w-full ${
                  category === entry.id ? 'border-[#F0389E]/50 bg-[#F0389E]/[0.12] text-white' : 'border-white/10 bg-white/[0.02] text-white/60 hover:border-white/25 hover:text-white'
                }`}
              >
                <span className="truncate">{entry.label}</span>
                <span className="shrink-0 text-[10px] text-white/40">{counts[entry.id] ?? 0}</span>
              </button>
            ))}
          </div>
        </aside>

        <main className="min-w-0">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <label htmlFor="monteur-recherche" className="relative block min-w-0 flex-1">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/35" />
              <input
                id="monteur-recherche"
                value={query}
                onChange={(event) => patchQuery(event.target.value)}
                placeholder="Nom, usage, capacité…"
                className="min-h-11 w-full rounded-xl border border-white/12 bg-black/35 pl-9 pr-3 text-[12.5px] text-white outline-none placeholder:text-white/30 focus:border-[#F0389E]/60 focus:ring-2 focus:ring-[#F0389E]/20"
              />
            </label>
            <label htmlFor="monteur-tri" className="sr-only">Trier les modèles</label>
            <select
              id="monteur-tri"
              value={sort}
              onChange={(event) => setSort(event.target.value === 'name' ? 'name' : 'catalogue')}
              className="min-h-11 rounded-xl border border-white/12 bg-black/35 px-3 text-[12px] text-white outline-none focus:border-[#F0389E]/60"
            >
              <option value="catalogue">Ordre du catalogue</option>
              <option value="name">Nom A → Z</option>
            </select>
          </div>

          <p data-testid="monteur-resultats" className="mt-2.5 flex flex-wrap items-center gap-x-2 text-[11px] text-white/40">
            <span><b className="text-white/80">{filtered.length}</b> modèle{filtered.length > 1 ? 's' : ''}</span>
            <span aria-hidden="true">·</span>
            <span>{shown.length} affiché{shown.length > 1 ? 's' : ''}</span>
            {category !== 'all' ? <span className="rounded-md bg-[#F0389E]/[0.12] px-1.5 py-0.5 text-[10px] text-[#FFB3D6]">{categoryLabel(category)}</span> : null}
          </p>

          {loading ? (
            <div role="status" className="mt-3 grid gap-2 sm:grid-cols-2">
              {[0, 1, 2, 3, 4, 5].map((index) => <div key={index} className="h-32 animate-pulse rounded-2xl border border-white/[0.06] bg-white/[0.03]" />)}
              <p className="text-[11px] text-white/40 sm:col-span-2">Chargement du catalogue…</p>
            </div>
          ) : loadError ? (
            <div role="alert" className="mt-3 rounded-2xl border border-[#FB7185]/30 bg-[#FB7185]/[0.06] p-5 text-center">
              <p className="text-[13px] font-semibold text-[#FFC2CE]">{loadError}</p>
              <button type="button" onClick={() => void load()} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 px-4 text-[12px] font-semibold text-white hover:border-white/30">
                <Loader2 size={13} /> Réessayer
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="mt-3 rounded-2xl border border-dashed border-white/15 p-6 text-center">
              <p className="text-[13px] font-semibold text-white">Aucun modèle ne correspond</p>
              <p className="mt-1 text-[11.5px] text-white/40">Modifiez la recherche ou choisissez une autre catégorie.</p>
              <button type="button" onClick={() => { patchQuery(''); patchCategory('all'); }} className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 px-4 text-[12px] text-white hover:border-white/30">
                Effacer les filtres
              </button>
            </div>
          ) : (
            <>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {shown.map((model) => {
                  const active = model.id === selectedId;
                  const duration = durationSummary(model);
                  return (
                    <button
                      key={model.id}
                      type="button"
                      data-testid="monteur-model-card"
                      onClick={() => setSelectedId(model.id)}
                      aria-pressed={active}
                      className={`group relative min-w-0 overflow-hidden rounded-2xl border p-3 text-left transition ${
                        active
                          ? 'border-[#F0389E]/55 bg-[#F0389E]/[0.08] shadow-[0_18px_50px_-34px_rgba(240,56,158,.9)]'
                          : 'border-white/[0.08] bg-[#0A0512]/80 hover:-translate-y-0.5 hover:border-[#FB7185]/35'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 truncate text-[12.5px] font-semibold text-white">{model.name}</p>
                        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[9.5px] font-medium ${availabilityTone(model.availability.status)}`}>
                          {availabilityLabel(model)}
                        </span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-[10.5px] leading-relaxed text-white/40">
                        {model.description || 'Fiche sans description.'}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {model.categories.slice(0, 2).map((id) => (
                          <span key={id} className="rounded-md bg-white/[0.05] px-1.5 py-0.5 text-[9.5px] text-white/55">{categoryLabel(id)}</span>
                        ))}
                        {model.categories.length > 2 ? <span className="rounded-md bg-white/[0.05] px-1.5 py-0.5 text-[9.5px] text-white/40">+{model.categories.length - 2}</span> : null}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[9.5px] text-white/35">
                        <span className="inline-flex items-center gap-1"><Clock3 size={10} /> {duration ?? 'Durée non déclarée'}</span>
                        <span>{model.required.length} champ{model.required.length > 1 ? 's' : ''} obligatoire{model.required.length > 1 ? 's' : ''}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {filtered.length > shown.length ? (
                <button
                  type="button"
                  data-testid="monteur-plus"
                  onClick={() => setVisible((current) => current + PAGE_SIZE)}
                  className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.02] text-[12px] font-medium text-white/70 transition hover:border-[#F0389E]/40 hover:text-white"
                >
                  <ChevronDown size={14} /> Afficher {Math.min(PAGE_SIZE, filtered.length - shown.length)} modèles de plus
                </button>
              ) : null}
            </>
          )}
        </main>

        <div ref={ficheRef} className="min-w-0 scroll-mt-20 xl:sticky xl:top-20 xl:max-h-[calc(100dvh-6rem)] xl:self-start xl:overflow-y-auto xl:pr-1">
          {selected ? (
            <ModelSheet model={selected} onClose={() => setSelectedId(null)} />
          ) : (
            <div data-testid="monteur-fiche-vide" className="rounded-3xl border border-dashed border-white/12 bg-white/[0.015] p-6 text-center">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-[#F0389E]/25 bg-[#F0389E]/[0.09] text-[#FFB3D6]"><Wand2 size={20} /></span>
              <p className="mt-3 text-[13px] font-semibold text-white">Sélectionnez un modèle</p>
              <p className="mx-auto mt-1.5 max-w-xs text-[11.5px] leading-relaxed text-white/40">
                Sa fiche affiche la description, la durée réelle, tous les champs obligatoires et le réglage des paramètres.
              </p>
            </div>
          )}
        </div>
      </div>

      <p className="mx-auto mt-8 flex max-w-[1500px] items-center justify-center gap-2 text-center text-[10.5px] text-white/30">
        <ShieldCheck size={12} className="text-emerald-400" /> Catalogue public classé par usage. Aucune clé technique, aucun montant monétaire.
      </p>
    </div>
  );
}
