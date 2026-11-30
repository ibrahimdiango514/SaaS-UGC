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
  AlertTriangle, ArrowLeft, ArrowRight, Check, ChevronDown, Clapperboard, Clock3, Coins,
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
import { FileField } from './FileField';
import {
  declaredPublicLink, inputFileKind, inputFileParams, missingRequiredFiles, publicLinkParams,
  referenceVideoStatus, storageRefs,
} from './catalogue/input-files';

const TAXONOMY = taxonomyData as TaxonomyEntry[];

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
  // Fichiers d'abord : jamais d'URL. Image, vidéo ou audio → sélecteur fichier.
  const fileKind = inputFileKind(param);
  if (fileKind === 'image' || fileKind === 'video' || fileKind === 'audio') {
    const multiple = param.type === 'array';
    const stored = Array.isArray(value) ? value.map(String) : value ? String(value) : multiple ? [] : '';
    return (
      <FileField
        param={param}
        value={stored}
        error={error}
        multiple={multiple}
        onChange={(next) => onChange(next as FieldValue)}
      />
    );
  }
  // Un champ média que la fiche déclare « lien public » n'est jamais saisi ici :
  // ni URL, ni fichier trompeur. La fiche explique le blocage.
  if (declaredPublicLink(param)) {
    return (
      <div data-testid="monteur-lien-public" className="rounded-xl border border-[#FF8A3D]/25 bg-[#FF8A3D]/[0.06] p-3">
        <p className="text-[12px] font-medium text-[#FFD1B3]">{param.label}</p>
        <p className="mt-1 text-[11px] leading-relaxed text-[#FFD1B3]/80">
          Cette fiche attend un lien public fourni par le fournisseur. Le Studio n’accepte aucune URL : le modèle est
          donc proposé en lecture seule, sans génération, tant que ce champ reste obligatoire.
        </p>
      </div>
    );
  }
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

  // Jamais d'URL : les champs fichier sont délégués à FileField ci-dessus.
  // Les champs texte restants restent en saisie texte simple.
  const inputType = param.type === 'int' || param.type === 'number' ? 'number' : 'text';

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

/* ----------------------------------------------------------------- contrôle */

/** Aperçu central : état du brouillon, sans jamais lancer de génération. */
function PreviewStage({ model, values, validation, reference }: {
  model: CatalogueModel | null;
  values: DraftValues;
  validation: ReturnType<typeof validateDraft>;
  reference: ReturnType<typeof referenceVideoStatus>;
}) {
  const files = model ? inputFileParams(model).filter(({ param }) => storageRefs(values[param.key]).length > 0) : [];
  const ready = Boolean(model) && validation.ok;

  return (
    <section
      data-testid="monteur-apercu"
      aria-label="Aperçu de la création"
      className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#08030F]"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_-10%,rgba(240,56,158,.16),transparent_60%)]" />
      <div className="relative flex min-h-[18rem] flex-col items-center justify-center gap-3 px-5 py-10 text-center sm:min-h-[24rem]">
        {model ? (
          <>
            <span className={`grid h-14 w-14 place-items-center rounded-2xl border ${ready ? 'border-emerald-400/35 bg-emerald-400/[0.08] text-emerald-200' : 'border-[#F0389E]/30 bg-[#F0389E]/[0.09] text-[#FFB3D6]'}`}>
              {ready ? <Check size={24} /> : <Wand2 size={24} />}
            </span>
            <p className="max-w-md text-[13px] font-semibold text-white">
              {ready ? 'Configuration prête pour le devis serveur' : 'Renseignez les champs obligatoires dans la fiche'}
            </p>
            <p className="max-w-md text-[11.5px] leading-relaxed text-white/45">
              L’aperçu de la vidéo apparaîtra ici après génération. Aucune image de démonstration n’est affichée à la place d’un résultat.
            </p>
            <dl className="mt-2 grid w-full max-w-sm grid-cols-2 gap-2 text-left">
              <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                <dt className="text-[9.5px] uppercase tracking-[0.14em] text-white/35">Modèle</dt>
                <dd className="mt-0.5 truncate text-[12px] font-medium text-white">{model.name}</dd>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                <dt className="text-[9.5px] uppercase tracking-[0.14em] text-white/35">Durée</dt>
                <dd className="mt-0.5 text-[12px] font-medium text-white">
                  {model.duration ? durationValueLabel(model.duration, values[model.duration.field]) : 'Selon le modèle'}
                </dd>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                <dt className="text-[9.5px] uppercase tracking-[0.14em] text-white/35">Fichiers</dt>
                <dd className="mt-0.5 text-[12px] font-medium text-white">
                  {files.length ? files.map(({ param }) => param.label).join(', ') : 'Aucun'}
                </dd>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
                <dt className="text-[9.5px] uppercase tracking-[0.14em] text-white/35">Champs restants</dt>
                <dd className="mt-0.5 text-[12px] font-medium text-white">{validation.missing.length}</dd>
              </div>
            </dl>
            {reference.declared ? (
              <p data-testid="monteur-video-reference" className="mt-1 text-[11px] text-white/50">
                Vidéo de référence : {reference.received.length ? `${reference.received.length} fichier(s) reçu(s)` : 'aucun fichier fourni'}
              </p>
            ) : null}
          </>
        ) : (
          <>
            <span className="grid h-14 w-14 place-items-center rounded-2xl border border-white/12 bg-white/[0.03] text-white/40"><Clapperboard size={24} /></span>
            <p className="text-[13px] font-semibold text-white">Choisissez un modèle à gauche</p>
            <p className="max-w-xs text-[11.5px] leading-relaxed text-white/40">
              Les catégories s’ouvrent sur place, les modèles apparaissent dessous. La fiche se règle ici, au centre.
            </p>
          </>
        )}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------- fiche */

function ModelSheet({ model, values, setValues, submitted, onClose }: {
  model: CatalogueModel;
  values: DraftValues;
  setValues: (update: (current: DraftValues) => DraftValues) => void;
  submitted: boolean;
  onClose: () => void;
}) {
  const [showPayload, setShowPayload] = useState(false);

  const durationKey = model.duration?.field;
  const requiredParams = model.params.filter((param) => param.required && param.key !== durationKey);
  const optionalParams = model.params.filter((param) => !param.required && param.key !== durationKey);
  const validation = validateDraft(model, values);
  const payload = buildPayload(model, values);
  const missingFiles = missingRequiredFiles(model, values);

  const setValue = (key: string, value: FieldValue) => {
    setValues((current) => ({ ...current, [key]: value }));
  };

  return (
    <section
      data-testid="monteur-fiche"
      aria-label={`Fiche du modèle ${model.name}`}
      className="overflow-hidden rounded-3xl border border-white/10 bg-[#08030F]"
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
        {publicLinkParams(model).length ? (
          <div data-testid="monteur-liens-publics" className="rounded-2xl border border-[#FF8A3D]/25 bg-[#FF8A3D]/[0.06] px-3.5 py-3 text-[12px] leading-relaxed text-[#FFD1B3]">
            <p className="font-semibold">Ce modèle attend un lien public.</p>
            <p className="mt-1">
              {publicLinkParams(model).map((param) => param.label).join(', ')} : la fiche exige une adresse fournie par le
              fournisseur. Le Studio ne demande jamais d’URL, ce modèle reste donc en lecture seule ici.
            </p>
          </div>
        ) : null}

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

        {submitted && !validation.ok ? (
          <div role="alert" className="rounded-2xl border border-[#FB7185]/30 bg-[#FB7185]/[0.07] px-3.5 py-3 text-[12px] leading-relaxed text-[#FFC2CE]">
            {validation.missing.length ? (
              <p>{validation.missing.length} champ(s) obligatoire(s) à renseigner : {validation.missing.map((key) => model.params.find((param) => param.key === key)?.label ?? key).join(', ')}.</p>
            ) : null}
            {missingFiles.length ? (
              <p className="mt-1">Fichier obligatoire manquant : {missingFiles.map((key) => model.params.find((param) => param.key === key)?.label ?? key).join(', ')}. Importez le fichier, aucune URL n’est acceptée.</p>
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
              les booléens en booléens. Les fichiers partent par leur référence privée.
            </p>
            <button
              type="button"
              onClick={() => setShowPayload((current) => !current)}
              className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-[11px] font-semibold text-emerald-200 underline-offset-4 hover:underline"
            >
              {showPayload ? 'Masquer' : 'Afficher'} les champs transmis
              <ArrowRight size={12} />
            </button>
            {showPayload ? (
              <pre data-testid="monteur-payload-liste" className="mt-2 max-h-56 overflow-auto rounded-xl border border-white/10 bg-black/50 p-3 text-[10.5px] leading-relaxed text-[#E9E0F1]">
                {Object.keys(payload.payload.params as Record<string, unknown>).join('\n')}
              </pre>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------- page */

export default function MonteurCreation() {
  const [models, setModels] = useState<CatalogueModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'catalogue' | 'name'>('catalogue');
  const [openCategories, setOpenCategories] = useState<string[]>([TAXONOMY[0]?.id ?? '']);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetch('/catalogue/sorahnex-studio.json', { signal, headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as CatalogueFile;
      if (!Array.isArray(data.models)) throw new Error('catalogue illisible');
      setModels(data.models);
    } catch {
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

  const needle = query.trim().toLocaleLowerCase('fr');
  const byCategory = useMemo(() => {
    const matcher = (model: CatalogueModel) => {
      if (!needle) return true;
      const haystack = `${model.name} ${model.description} ${model.id} ${model.categories.map(categoryLabel).join(' ')}`.toLocaleLowerCase('fr');
      return haystack.includes(needle);
    };
    const map = new Map<string, CatalogueModel[]>();
    for (const entry of TAXONOMY) {
      const list = models.filter((model) => model.categories.includes(entry.id) && matcher(model));
      map.set(entry.id, sort === 'name' ? [...list].sort((a, b) => a.name.localeCompare(b.name, 'fr')) : list);
    }
    return map;
  }, [models, needle, sort]);

  const selected = selectedId ? models.find((model) => model.id === selectedId) ?? null : null;
  const [draft, setDraft] = useState<DraftValues>({});
  useEffect(() => { if (selected) setDraft(initialValues(selected)); setSubmitted(false); }, [selectedId]);
  const validation = selected ? validateDraft(selected, draft) : { ok: false, missing: [], errors: {} };
  const reference = selected ? referenceVideoStatus(selected, draft) : { declared: false, keys: [], received: [], missing: [] };

  const toggleCategory = (id: string) => {
    setOpenCategories((current) => current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]);
  };

  return (
    <div data-testid="monteur-creation" className="min-h-[calc(100dvh-4rem)] bg-[#050106] px-3 pb-28 pt-4 text-[#F7F2FA] sm:px-5 lg:px-7">
      <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-[28rem] bg-[radial-gradient(ellipse_at_15%_-10%,rgba(240,56,158,.22),transparent_60%),radial-gradient(ellipse_at_90%_0%,rgba(139,43,255,.18),transparent_58%)]" />

      <header className="mx-auto flex max-w-[1600px] flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#FF8A3D]">
            <Sparkles size={12} /> Studio · monteur de création
          </p>
          <h1 className="mt-1.5 font-display text-2xl font-semibold tracking-[-0.04em] text-white sm:text-3xl">
            Un seul écran : choisissez, réglez, vérifiez.
          </h1>
          <p className="mt-1.5 max-w-2xl text-[12.5px] leading-6 text-[#B9AFC7]">
            Les catégories s’ouvrent sur place, les modèles apparaissent juste dessous. L’aperçu reste au centre, les
            réglages et le devis en crédits dans la barre du bas.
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
      </header>

      <div className="mx-auto mt-5 grid max-w-[1600px] gap-4 lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1.35fr)_minmax(0,22rem)]">
        {/* Sélecteur de modèle : catégories en sections, modèles visibles dessous. */}
        <aside data-testid="monteur-selecteur" className="min-w-0 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-9rem)] lg:self-start lg:overflow-y-auto">
          <div className="flex flex-col gap-2">
            <label htmlFor="monteur-recherche" className="relative block">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/35" />
              <input
                id="monteur-recherche"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Nom, usage, capacité…"
                className="min-h-11 w-full rounded-xl border border-white/12 bg-black/35 pl-9 pr-3 text-[12.5px] text-white outline-none placeholder:text-white/30 focus:border-[#F0389E]/60 focus:ring-2 focus:ring-[#F0389E]/20"
              />
            </label>
            <div className="flex items-center gap-2">
              <label htmlFor="monteur-tri" className="sr-only">Trier les modèles</label>
              <select
                id="monteur-tri"
                value={sort}
                onChange={(event) => setSort(event.target.value === 'name' ? 'name' : 'catalogue')}
                className="min-h-11 flex-1 rounded-xl border border-white/12 bg-black/35 px-3 text-[12px] text-white outline-none focus:border-[#F0389E]/60"
              >
                <option value="catalogue">Ordre du catalogue</option>
                <option value="name">Nom A → Z</option>
              </select>
              <button
                type="button"
                onClick={() => setOpenCategories(openCategories.length ? [] : TAXONOMY.map((entry) => entry.id))}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/12 px-3 text-[11.5px] text-white/60 transition hover:border-white/25 hover:text-white"
              >
                {openCategories.length ? 'Tout replier' : 'Tout ouvrir'}
              </button>
            </div>
          </div>

          {loading ? (
            <div role="status" className="mt-3 space-y-2">
              {[0, 1, 2, 3, 4].map((index) => <div key={index} className="h-14 animate-pulse rounded-xl border border-white/[0.06] bg-white/[0.03]" />)}
              <p className="text-[11px] text-white/40">Chargement du catalogue…</p>
            </div>
          ) : loadError ? (
            <div role="alert" className="mt-3 rounded-2xl border border-[#FB7185]/30 bg-[#FB7185]/[0.06] p-4 text-center">
              <p className="text-[12.5px] font-semibold text-[#FFC2CE]">{loadError}</p>
              <button type="button" onClick={() => void load()} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 px-4 text-[12px] font-semibold text-white hover:border-white/30">
                <Loader2 size={13} /> Réessayer
              </button>
            </div>
          ) : (
            <div className="mt-3 space-y-2">
              {TAXONOMY.map((entry) => {
                const list = byCategory.get(entry.id) ?? [];
                // Pendant une recherche, les catégories qui contiennent un
                // résultat s'ouvrent d'elles-mêmes : sinon une recherche
                // n'afficherait qu'un en-tête vide.
                const open = needle ? true : openCategories.includes(entry.id);
                if (needle && list.length === 0) return null;
                return (
                  <section key={entry.id} data-testid="monteur-categorie" className="overflow-hidden rounded-2xl border border-white/[0.09] bg-[#0A0512]/70">
                    <button
                      type="button"
                      onClick={() => toggleCategory(entry.id)}
                      aria-expanded={open}
                      className="flex min-h-12 w-full items-center justify-between gap-2 px-3 text-left"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[12.5px] font-semibold text-white">{entry.label}</span>
                        <span className="block truncate text-[10px] text-white/35">{entry.description}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-white/50">{counts[entry.id] ?? 0}</span>
                        <ChevronDown size={14} className={`text-white/45 transition ${open ? 'rotate-180' : ''}`} />
                      </span>
                    </button>
                    {open ? (
                      <ul data-testid="monteur-liste-modeles" className="max-h-72 space-y-1 overflow-y-auto border-t border-white/10 p-1.5">
                        {list.length === 0 ? (
                          <li className="px-2 py-2 text-[11px] text-white/35">Aucun modèle dans cette catégorie.</li>
                        ) : list.map((model) => (
                          <li key={model.id}>
                            <button
                              type="button"
                              data-testid="monteur-model-card"
                              onClick={() => setSelectedId(model.id)}
                              aria-pressed={model.id === selectedId}
                              className={`w-full rounded-lg border px-2.5 py-2 text-left transition ${
                                model.id === selectedId
                                  ? 'border-[#F0389E]/55 bg-[#F0389E]/[0.1]'
                                  : 'border-transparent hover:border-white/15 hover:bg-white/[0.03]'
                              }`}
                            >
                              <span className="flex items-center justify-between gap-2">
                                <span className="min-w-0 truncate text-[12px] font-medium text-white">{model.name}</span>
                                <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] ${availabilityTone(model.availability.status)}`}>
                                  {availabilityLabel(model)}
                                </span>
                              </span>
                              <span className="mt-0.5 flex items-center gap-2 text-[9.5px] text-white/35">
                                <Clock3 size={9} /> {durationSummary(model) ?? 'Durée non déclarée'}
                                <span aria-hidden="true">·</span>
                                {model.required.length} champ{model.required.length > 1 ? 's' : ''}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </section>
                );
              })}
            </div>
          )}
        </aside>

        {/* Aperçu central + fiche de réglage. */}
        <div ref={stageRef} className="min-w-0 space-y-4">
          <PreviewStage model={selected} values={draft} validation={validation} reference={reference} />
          {selected ? (
            <ModelSheet
              key={selected.id}
              model={selected}
              values={draft}
              setValues={setDraft}
              submitted={submitted}
              onClose={() => setSelectedId(null)}
            />
          ) : null}
        </div>

        {/* Colonne de droite : lecture rapide de la fiche, sans montant. */}
        <div className="hidden min-w-0 xl:block">
          {selected ? (
            <aside className="sticky top-20 space-y-3 rounded-3xl border border-white/10 bg-[#08030F] p-4">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/35">Résumé</p>
              <p className="text-[13px] font-semibold text-white">{selected.name}</p>
              <p className="text-[11.5px] leading-relaxed text-white/45">{selected.description}</p>
              <dl className="space-y-2 text-[11.5px]">
                <div className="flex justify-between gap-2"><dt className="text-white/40">Catégories</dt><dd className="text-right text-white/75">{selected.categories.map(categoryLabel).join(', ')}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-white/40">Durée</dt><dd className="text-white/75">{durationSummary(selected) ?? 'Non déclarée'}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-white/40">Champs obligatoires</dt><dd className="text-white/75">{selected.required.length}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-white/40">Disponibilité</dt><dd className="text-white/75">{availabilityLabel(selected)}</dd></div>
              </dl>
              {reference.declared ? (
                <p className="rounded-xl border border-[#F0389E]/25 bg-[#F0389E]/[0.07] px-3 py-2 text-[11px] leading-relaxed text-[#FFB3D6]">
                  Ce modèle accepte une vidéo de référence : elle s’importe par fichier et part dans votre espace privé.
                </p>
              ) : null}
            </aside>
          ) : (
            <div data-testid="monteur-fiche-vide" className="rounded-3xl border border-dashed border-white/12 bg-white/[0.015] p-6 text-center">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-[#F0389E]/25 bg-[#F0389E]/[0.09] text-[#FFB3D6]"><Wand2 size={20} /></span>
              <p className="mt-3 text-[13px] font-semibold text-white">Aucune fiche ouverte</p>
              <p className="mx-auto mt-1.5 max-w-xs text-[11.5px] leading-relaxed text-white/40">
                Ouvrez une catégorie, puis un modèle : ses champs, sa durée et ses fichiers s’affichent au centre.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Barre basse : modèle, durée, fichiers, crédits — un seul endroit. */}
      <div data-testid="monteur-barre-basse" className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#070310]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5 sm:px-5 lg:px-7">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11.5px] font-medium text-white">
              {selected ? selected.name : 'Aucun modèle sélectionné'}
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[10px] text-white/40">
              <span className="inline-flex items-center gap-1"><Clock3 size={10} /> {selected?.duration ? durationValueLabel(selected.duration, draft[selected.duration.field]) : 'Durée non déclarée'}</span>
              <span aria-hidden="true">·</span>
              <span>{selected ? `${inputFileParams(selected).filter(({ param }) => storageRefs(draft[param.key]).length > 0).length} fichier(s)` : 'Aucun fichier'}</span>
              <span aria-hidden="true">·</span>
              <span>{validation.missing.length ? `${validation.missing.length} champ(s) à compléter` : 'Champs complets'}</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <p data-testid="monteur-credits" className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px] text-white/60">
              <Coins size={12} className="text-[#FF8A3D]" /> {formatCredits(null) ?? 'Crédits confirmés par le serveur'}
            </p>
            <button
              type="button"
              data-testid="monteur-verifier"
              disabled={!selected}
              onClick={() => {
                setSubmitted(true);
                stageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F0389E] via-[#FB7185] to-[#FF8A3D] px-4 text-[12.5px] font-semibold text-[#1A0510] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A3D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#070310]"
            >
              <Wand2 size={14} /> Vérifier la configuration
            </button>
          </div>
        </div>
      </div>

      <p className="mx-auto mt-6 flex max-w-[1600px] items-center justify-center gap-2 text-center text-[10.5px] text-white/30">
        <ShieldCheck size={12} className="text-emerald-400" /> Catalogue public classé par usage. Aucune clé technique, aucun montant monétaire, aucune génération lancée depuis cet écran.
      </p>
    </div>
  );
}
