/**
 * SORAHNEX Studio — composants visuels de l'espace de création.
 *
 * Uniquement de la présentation : aucune requête, aucun calcul de prix.
 * Le rail de catégories, les cartes de modèles, les réglages du modèle et le
 * bloc de devis sont partagés par le Studio réel et la route d'aperçu.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  AudioLines, Box, Brain, Check, Coins, CreditCard, Film, FolderKanban,
  Image as ImageIcon, Layers3, Scissors, Search, Sparkles, Type, UserRound, Video, Wand2, X,
} from 'lucide-react';
import { AutoTextarea, cn } from '../../components/ui';
import { formatCredits } from '../catalogue/payload';
import type { CatalogueParam } from '../catalogue/types';
import {
  durationControl, friendlyLabel, modelStatusLabel, modelSummary, optionsOf,
  type DurationControl, type StudioEntry,
} from './library';
import type { CatalogueModel, ModelStatus } from '../catalogue/types';

/* ------------------------------------------------------------------ */
/* Icônes                                                              */
/* ------------------------------------------------------------------ */

export function entryIcon(entry: StudioEntry) {
  switch (entry.categoryId) {
    case 'image-generation': return ImageIcon;
    case 'image-editing': return Wand2;
    case 'video-generation': return Video;
    case 'video-from-image': return ImageIcon;
    case 'video-editing': return Scissors;
    case 'audio': return AudioLines;
    case 'lipsync-avatar': return UserRound;
    case 'image-to-3d':
    case 'text-to-3d': return Box;
    case 'training':
    case 'lora': return Layers3;
    case 'text-assistant': return Type;
    case 'llm': return Brain;
    default: return Sparkles;
  }
}

/** Badge lisible du statut commercial d'un modèle. */
export function ModelStatusBadge({ status, className }: { status: ModelStatus | undefined; className?: string }) {
  const key = status ?? 'verification';
  return (
    <span
      data-testid="studio-model-status"
      data-status={key}
      className={cn('stx-status', `stx-status-${key}`, className)}
    >
      {modelStatusLabel(key)}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Rail de catégories                                                  */
/* ------------------------------------------------------------------ */

export function RailContent({
  entries, activeId, onSelect, query, onQuery, balance, preview,
}: {
  entries: StudioEntry[];
  activeId: string;
  onSelect: (entryId: string) => void;
  query: string;
  onQuery: (value: string) => void;
  balance: number | null;
  preview: boolean;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2.5 px-1 pb-4">
        <span className="grid h-9 w-9 place-items-center rounded-xl border border-[#22D3EE]/30 bg-[#22D3EE]/10 text-[#67E8F9]">
          <Sparkles size={16} />
        </span>
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#67E8F9]/80">SORAHNEX</p>
          <p className="text-[14px] font-semibold leading-tight text-white">Studio</p>
        </div>
        {preview && (
          <span className="ml-auto rounded-full border border-[#22D3EE]/30 bg-[#22D3EE]/10 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-[#A5F3FC]">
            Aperçu
          </span>
        )}
      </div>

      <label htmlFor="studio-rail-search" className="relative block">
        <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#5f6c77]" />
        <input
          id="studio-rail-search"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder="Rechercher une catégorie…"
          className="stx-input min-h-11 py-2.5 pl-9 pr-8 text-base sm:text-[12px]"
        />
        {query && (
          <button
            type="button"
            onClick={() => onQuery('')}
            aria-label="Effacer la recherche"
            className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-lg text-[#7b8792] hover:text-white"
          >
            <X size={13} />
          </button>
        )}
      </label>

      <nav aria-label="Bibliothèque de catégories" className="stx-scroll mt-4 min-h-0 flex-1 space-y-1 overflow-y-auto pb-4 pr-1">
        {entries.length === 0 && (
          <p className="rounded-xl border border-dashed border-white/10 px-3 py-4 text-[11.5px] leading-relaxed text-[#7b8792]">
            Aucune catégorie ne correspond à cette recherche.
          </p>
        )}
        {entries.map((entry) => {
          const Icon = entryIcon(entry);
          const active = entry.id === activeId;
          return (
            <button
              key={entry.id}
              type="button"
              data-testid="studio-category"
              data-category-id={entry.id}
              data-category-key={entry.categoryId}
              data-category-state={entry.preparing ? 'preparing' : 'complete'}
              title={entry.description}
              onClick={() => onSelect(entry.id)}
              aria-current={active ? 'true' : undefined}
              className={cn('stx-rail-item', active && 'stx-rail-item-active')}
            >
              <span className="stx-rail-icon"><Icon size={14} /></span>
              <span className="min-w-0 flex-1 text-left leading-snug">{entry.label}</span>
              {entry.preparing && (
                <span
                  aria-label="Sélection en préparation"
                  title="Sélection en préparation"
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400"
                />
              )}
              <span className={cn(
                'shrink-0 rounded-md px-1.5 py-0.5 text-[10px] tabular-nums',
                active ? 'bg-[#22D3EE]/15 text-[#A5F3FC]' : 'bg-white/[0.04] text-[#7b8792]',
              )}>
                {entry.models.length}
              </span>
            </button>
          );
        })}
      </nav>

      <div className="mt-2 space-y-2 border-t border-white/[0.06] pt-3">
        <div className="rounded-2xl border border-[#22D3EE]/20 bg-[linear-gradient(150deg,rgba(34,211,238,0.10),rgba(255,255,255,0.015))] p-3">
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#A5F3FC]/80">
            <Coins size={12} /> Crédits Studio
          </p>
          <p className="mt-1 text-[22px] font-semibold leading-none tracking-tight text-white tabular-nums">
            {balance === null ? '—' : balance}
          </p>
          <p className="mt-1.5 text-[10.5px] leading-snug text-[#7b8792]">
            {preview ? 'Solde d’exemple pour l’aperçu.' : 'Crédits achetés, sans abonnement.'}
          </p>
          {preview ? (
            <span className="stx-btn-ghost mt-2.5 min-h-8 w-full text-[11px] opacity-70">Recharger des crédits</span>
          ) : (
            <Link to="/app/credits" className="stx-btn-ghost mt-2.5 min-h-8 w-full text-[11px]">
              <CreditCard size={12} /> Recharger des crédits
            </Link>
          )}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {preview ? (
            <>
              <span className="stx-btn-ghost min-h-8 px-2 text-[10.5px] opacity-70"><Film size={11} /> Bibliothèque</span>
              <span className="stx-btn-ghost min-h-8 px-2 text-[10.5px] opacity-70"><FolderKanban size={11} /> Mes créations</span>
            </>
          ) : (
            <>
              <Link to="/app/studio/bibliotheque" className="stx-btn-ghost min-h-8 px-2 text-[10.5px]"><Film size={11} /> Bibliothèque</Link>
              <Link to="/app/projets?vue=creations" className="stx-btn-ghost min-h-8 px-2 text-[10.5px]"><FolderKanban size={11} /> Mes créations</Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Cartes de modèles                                                   */
/* ------------------------------------------------------------------ */

export function ModelCard({
  model, active, onSelect, quoteLabel, quoteState = 'idle',
}: {
  model: CatalogueModel;
  active: boolean;
  onSelect: (modelId: string) => void;
  quoteLabel?: string;
  quoteState?: 'idle' | 'loading' | 'ready' | 'unavailable';
}) {
  const summary = modelSummary(model);
  const requiredMedia = model.params.filter((param) => param.required && ['image_url', 'last_image', 'end_image_url', 'video_url', 'input_video', 'audio_url', 'videos_list', 'video_files', 'images_list', 'videos_list', 'audios_list'].includes(param.key));
  const meta = [
    summary.duration,
    summary.formats.slice(0, 2).join(' / '),
    summary.resolutions[0] ?? '',
  ].filter(Boolean).join(' · ');
  return (
    <button
      type="button"
      data-testid="monteur-model-card"
      data-model-id={model.id}
      data-model-status={model.commercialStatus ?? 'verification'}
      onClick={() => onSelect(model.id)}
      aria-pressed={active}
      className={cn('stx-model group flex items-center gap-2.5', active && 'stx-model-active')}
    >
      <span className={cn(
        'grid h-5 w-5 shrink-0 place-items-center rounded-full border transition',
        active ? 'border-[#22D3EE] bg-[#22D3EE] text-[#03181d]' : 'border-white/15 text-transparent group-hover:border-[#22D3EE]/50',
      )}>
        <Check size={11} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12.5px] font-semibold text-white">{model.name}</span>
        <span className="mt-0.5 flex items-center gap-1 truncate text-[10px] text-[#7b8792]">
          {meta}
          {requiredMedia.length > 0 && <span className="text-[#67E8F9]"> · Fichier requis</span>}
        </span>
        {quoteLabel && (
          <span
            data-testid="studio-model-quote"
            data-quote-state={quoteState}
            className={cn(
              'mt-0.5 block truncate text-[10px]',
              quoteState === 'ready' && 'text-[#A5F3FC]',
              quoteState === 'unavailable' && 'text-amber-200/80',
              quoteState === 'idle' && 'text-[#6f7c87]',
            )}
          >
            {quoteLabel}
          </span>
        )}
      </span>
      <ModelStatusBadge status={model.commercialStatus} className="shrink-0" />
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Réglages adaptés au modèle                                          */
/* ------------------------------------------------------------------ */

export function ChoiceChips({
  label, options, value, onChange, disabled, testId,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  testId?: string;
}) {
  if (!options.length) return null;
  return (
    <div data-testid={testId}>
      <p className="stx-label">{label}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => onChange(option)}
            disabled={disabled}
            aria-pressed={value === option}
            className={cn('stx-choice', value === option && 'stx-choice-active')}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}

export function DurationPicker({
  control, value, onChange, disabled,
}: {
  control: DurationControl;
  value: unknown;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  const numeric = typeof value === 'number' ? value : Number(value);
  const current = Number.isFinite(numeric) ? numeric : control.defaultValue;
  const unitLabel = control.unit === 'images' ? 'images' : 's';
  return (
    <div data-testid="monteur-duration">
      <div className="flex items-center justify-between gap-2">
        <p className="stx-label">{control.label}</p>
        <span className="text-[11px] font-medium text-[#A5F3FC] tabular-nums">{current} {unitLabel}</span>
      </div>
      {control.kind === 'select' ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {control.options.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => onChange(option)}
              disabled={disabled}
              aria-pressed={current === option}
              className={cn('stx-choice min-w-[52px] tabular-nums', current === option && 'stx-choice-active')}
            >
              {option} {unitLabel}
            </button>
          ))}
        </div>
      ) : (
        <div className="mt-3 flex items-center gap-3">
          <input
            type="range"
            min={control.min}
            max={control.max}
            step={control.step}
            value={Math.min(Math.max(current, control.min), control.max)}
            onChange={(event) => onChange(Number(event.target.value))}
            disabled={disabled}
            aria-label={control.label}
            className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-[#22D3EE]"
          />
        </div>
      )}
      {control.capped && (
        <p className="mt-1.5 text-[10px] leading-snug text-[#6f7c87]">
          Plage du modèle plus large · Studio limité à {control.max} {unitLabel}.
        </p>
      )}
    </div>
  );
}

export function ExtraField({
  param, value, error, disabled, onChange,
}: {
  param: CatalogueParam;
  value: unknown;
  error?: string;
  disabled?: boolean;
  onChange: (value: string | number | boolean) => void;
}) {
  const label = friendlyLabel(param);
  if (param.type === 'boolean') {
    const checked = value === true;
    return (
      <div data-testid={`monteur-param-${param.key}`} className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5">
        <div className="min-w-0">
          <p className="text-[12px] font-medium text-white/85">{label}</p>
          {param.description ? <p className="mt-0.5 text-[10.5px] leading-snug text-[#7b8792]">{param.description}</p> : null}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-label={label}
          disabled={disabled}
          onClick={() => onChange(!checked)}
          className={cn(
            'relative h-6 w-11 shrink-0 rounded-full border transition',
            checked ? 'border-[#22D3EE]/60 bg-[#22D3EE]/30' : 'border-white/12 bg-white/[0.05]',
          )}
        >
          <span className={cn(
            'absolute top-0.5 h-4.5 w-4.5 rounded-full transition-all',
            checked ? 'left-[1.35rem] bg-[#67E8F9]' : 'left-0.5 bg-[#7b8792]',
          )} style={{ width: 18, height: 18 }} />
        </button>
      </div>
    );
  }

  if (param.type === 'enum') {
    const options = optionsOf(param);
    const current = value === undefined || value === null ? '' : String(value);
    if (options.length <= 6) {
      return (
        <div data-testid={`monteur-param-${param.key}`}>
          <ChoiceChips label={label} options={options} value={current} disabled={disabled}
            onChange={(next) => onChange(next)} />
          {error ? <p className="mt-1 text-[11px] text-rose-300">{error}</p> : null}
        </div>
      );
    }
    return (
      <label className="block" data-testid={`monteur-param-${param.key}`}>
        <span className="stx-label">{label}</span>
        <select
          className="stx-input mt-1.5 min-h-11 py-2.5"
          value={current}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">Par défaut du modèle</option>
          {options.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
        {error ? <p className="mt-1 text-[11px] text-rose-300">{error}</p> : null}
      </label>
    );
  }

  if (param.type === 'array' || param.type === 'object') {
    const text = Array.isArray(value) ? value.join('\n') : value === undefined || value === null ? '' : String(value);
    return (
      <label className="block" data-testid={`monteur-param-${param.key}`}>
        <span className="stx-label">{label}</span>
        <AutoTextarea
          minRows={4}
          className="stx-input mt-1.5 min-h-28 font-mono text-base sm:text-[12px]"
          value={text}
          disabled={disabled}
          placeholder={param.type === 'array' ? 'Une valeur par ligne' : '{ "clé": "valeur" }'}
          onChange={(event) => onChange(event.target.value)}
        />
        {error ? <p className="mt-1 text-[11px] text-rose-300">{error}</p> : null}
      </label>
    );
  }

  if (param.type === 'int' || param.type === 'number') {
    const current = value === undefined || value === null ? '' : String(value);
    return (
      <label className="block" data-testid={`monteur-param-${param.key}`}>
        <span className="stx-label">{label}</span>
        <input
          type="number"
          inputMode="decimal"
          step={param.type === 'int' ? 1 : param.step ?? 'any'}
          min={param.min}
          max={param.max}
          className="stx-input mt-1.5 min-h-11 py-2.5"
          value={current}
          disabled={disabled}
          placeholder={param.default !== undefined ? `Défaut : ${String(param.default)}` : ''}
          onChange={(event) => onChange(event.target.value)}
        />
        {param.description ? <p className="mt-1 text-[10.5px] leading-snug text-[#7b8792]">{param.description}</p> : null}
        {error ? <p className="mt-1 text-[11px] text-rose-300">{error}</p> : null}
      </label>
    );
  }

  return (
    <label className="block" data-testid={`monteur-param-${param.key}`}>
      <span className="stx-label">{label}</span>
      <input
        type="text"
        className="stx-input mt-1.5 min-h-11 py-2.5"
        value={value === undefined || value === null ? '' : String(value)}
        disabled={disabled}
        placeholder={param.default !== undefined ? `Défaut : ${String(param.default)}` : ''}
        onChange={(event) => onChange(event.target.value)}
      />
      {param.description ? <p className="mt-1 text-[10.5px] leading-snug text-[#7b8792]">{param.description}</p> : null}
      {error ? <p className="mt-1 text-[11px] text-rose-300">{error}</p> : null}
    </label>
  );
}

/* ------------------------------------------------------------------ */
/* Devis en crédits                                                    */
/* ------------------------------------------------------------------ */

export interface QuoteView {
  credits: number;
  balance?: number;
  expires_at?: string;
  pricing?: { price_xof?: number };
  cache?: { hit?: boolean };
}

export function QuotePanel({
  preview, quoting, quote, error, modelName, duration, format, resolution, balance, expiresAt,
}: {
  preview: boolean;
  quoting: boolean;
  quote: QuoteView | null;
  error: string;
  modelName: string;
  duration: string;
  format: string;
  resolution: string;
  balance: number;
  expiresAt: string;
}): ReactNode {
  const credits = quote ? formatCredits(quote.credits) : null;
  const after = quote ? Math.max(0, balance - quote.credits) : null;
  return (
    <section className="stx-quote" data-testid="studio-quote" aria-live="polite">
      <div className="flex items-center justify-between gap-2">
        <p className="stx-label text-[#A5F3FC]/80">Coût estimé</p>
        <span className={cn('stx-chip', preview ? 'stx-chip-cyan' : '')}>
          {preview ? 'Exemple' : 'Devis serveur'}
        </span>
      </div>

      {quoting ? (
        <p className="mt-3 flex items-center gap-2 text-[12.5px] text-[#9aa7b2]">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#22D3EE]/25 border-t-[#22D3EE]" />
          Calcul du devis…
        </p>
      ) : quote ? (
        <>
          <div className="mt-2.5 flex items-end justify-between gap-3">
            <p data-testid="monteur-credits" className="text-[26px] font-semibold leading-none tracking-tight text-white tabular-nums">
              {credits}
            </p>
            <p className="pb-0.5 text-right text-[10.5px] leading-snug text-[#8c99a4]">
              Solde après génération<br />
              <span className="text-[12px] font-medium text-[#d7dee4] tabular-nums">{after} crédits</span>
            </p>
          </div>
          <dl className="mt-3 space-y-1 border-t border-white/[0.07] pt-2.5 text-[11px]">
            <div className="flex justify-between gap-3"><dt className="text-[#7b8792]">Modèle</dt><dd className="truncate text-right text-[#d7dee4]">{modelName}</dd></div>
            {duration && duration !== 'Durée libre' && (
              <div className="flex justify-between gap-3"><dt className="text-[#7b8792]">Durée</dt><dd className="text-right text-[#d7dee4]">{duration}</dd></div>
            )}
            {format && <div className="flex justify-between gap-3"><dt className="text-[#7b8792]">Format</dt><dd className="text-right text-[#d7dee4]">{format}</dd></div>}
            {resolution && <div className="flex justify-between gap-3"><dt className="text-[#7b8792]">Résolution</dt><dd className="text-right text-[#d7dee4]">{resolution}</dd></div>}
            <div className="flex justify-between gap-3"><dt className="text-[#7b8792]">Solde actuel</dt><dd className="text-right text-[#d7dee4] tabular-nums">{balance} crédits</dd></div>
            {expiresAt && <div className="flex justify-between gap-3"><dt className="text-[#7b8792]">Validité</dt><dd className="text-right text-[#d7dee4]">{expiresAt}</dd></div>}
          </dl>
          <p className="mt-2.5 text-[10.5px] leading-relaxed text-[#7b8792]">
            {preview
              ? 'Montant d’exemple pour l’aperçu visuel. En production, le serveur arrête le devis exact avant chaque génération.'
              : 'Montant arrêté par le serveur pour vos paramètres exacts. Aucun débit avant confirmation.'}
          </p>
        </>
      ) : (
        <div className="mt-2.5">
          <p className="text-[12px] leading-relaxed text-[#9aa7b2]">
            {error || 'Crédits confirmés au moment de générer. Renseignez les champs requis pour obtenir le devis.'}
          </p>
        </div>
      )}
    </section>
  );
}

/** Petite ligne de capacité (utilisée dans l'en-tête de catégorie). */
export function CapabilityHint({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="stx-chip">
      {icon}{children}
    </span>
  );
}

/** Icône de type de résultat. */
export function MediaKindIcon({ kind }: { kind: 'video' | 'image' | 'audio' | 'file' | 'text' }) {
  if (kind === 'video') return <Video size={12} />;
  if (kind === 'image') return <ImageIcon size={12} />;
  if (kind === 'audio') return <AudioLines size={12} />;
  return <Film size={12} />;
}

export { durationControl };
