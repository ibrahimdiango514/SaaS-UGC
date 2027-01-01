/** Business Grow 2 — primitives d'interface partagées (direction sombre, noir/cyan/blanc). */

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { HelpHint } from '../components/HelpHint';
import { cn } from '../components/ui';

export const inputCls =
  'w-full min-w-0 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-base leading-relaxed text-white placeholder:text-slate-500 outline-none focus:border-cyan-400/60 focus:ring-2 focus:ring-cyan-400/20 sm:text-sm champ-actif-visible';
export const labelCls = 'mb-1 block text-[11px] font-medium uppercase tracking-wider text-slate-400';

/**
 * Zone de texte multiligne qui grandit avec le contenu : l'utilisateur voit
 * toujours intégralement ce qu'il écrit (longs textes, plusieurs paragraphes,
 * accents et caractères spéciaux compris). Au-delà de `maxRows`, la zone
 * défile intérieurement au lieu de masquer le texte. Le composant ne tronque
 * jamais la valeur : elle vient directement de l'état du formulaire, conservé
 * tel quel en cas d'erreur d'enregistrement.
 */
export function ZoneTexte({ value, onChange, minRows = 3, maxRows = 12, className, style, ...props }: {
  value: string;
  onChange?: (e: ChangeEvent<HTMLTextAreaElement>) => void;
  minRows?: number;
  maxRows?: number;
} & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'rows'>) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const ajuste = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    const lh = Number.parseFloat(getComputedStyle(el).lineHeight) || 24;
    const max = lh * maxRows;
    const pleine = el.scrollHeight;
    el.style.height = `${Math.min(pleine, max)}px`;
    el.style.overflowY = pleine > max ? 'auto' : 'hidden';
  }, [maxRows]);
  useEffect(ajuste, [value, ajuste]);
  return (
    <textarea
      ref={ref}
      value={value}
      rows={minRows}
      onChange={(e) => { onChange?.(e); ajuste(); }}
      className={cn(inputCls, 'resize-none', className)}
      style={style}
      {...props}
    />
  );
}
export const btnCyan =
  'inline-flex items-center gap-2 rounded-xl bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-50';
export const btnGhost =
  'inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-400/40 hover:text-white disabled:opacity-50';
export const btnDanger =
  'inline-flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-400/10 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-400/20 disabled:opacity-50';

/**
 * Suppression en deux temps : le premier clic arme la confirmation, le
 * second exécute. Évite les suppressions accidentelles sans ouvrir de
 * modale. `onSupprimer` lève une erreur en cas d'échec : elle s'affiche.
 */
export function BoutonSupprimer({ onSupprimer, libelle = 'Supprimer', confirmation }: {
  onSupprimer: () => Promise<void>;
  libelle?: string;
  confirmation?: string;
}) {
  const [arme, setArme] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState('');
  if (!arme) {
    return (
      <button type="button" className={btnDanger} onClick={() => setArme(true)} aria-label={libelle}>
        {libelle}
      </button>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] text-rose-200">{confirmation ?? 'Supprimer définitivement ?'}</span>
      <button
        type="button"
        className={btnDanger}
        disabled={occupe}
        onClick={() => void (async () => {
          setOccupe(true);
          setErreur('');
          try {
            await onSupprimer();
          } catch (e) {
            setErreur(e instanceof Error ? e.message : 'Suppression impossible.');
          } finally {
            setOccupe(false);
          }
        })()}
      >
        {occupe ? 'Suppression…' : 'Oui, supprimer'}
      </button>
      <button type="button" className={btnGhost} onClick={() => setArme(false)}>Annuler</button>
      {erreur && <span className="text-[11px] text-rose-300" role="alert">{erreur}</span>}
    </span>
  );
}

export function EntetePage({ titre, sousTitre, action, aide }: { titre: string; sousTitre?: string; action?: ReactNode; aide?: ReactNode }) {
  return (
    <div className="mb-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">{titre}</h1>
          {sousTitre && <p className="mt-1 max-w-2xl text-sm text-slate-400">{sousTitre}</p>}
        </div>
        {action}
      </div>
      {aide && (
        <div className="mt-3 max-w-2xl">
          <HelpHint title="Comprendre cette page">{aide}</HelpHint>
        </div>
      )}
    </div>
  );
}

export function Panneau({ children, className, titre, description }: { children: ReactNode; className?: string; titre?: string; description?: string }) {
  return (
    <section className={cn('rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4 sm:p-5', className)}>
      {(titre || description) && (
        <div className="mb-3">
          {titre && <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-300">{titre}</h2>}
          {description && <p className="mt-1 text-sm leading-relaxed text-slate-400">{description}</p>}
        </div>
      )}
      {children}
    </section>
  );
}

/**
 * Section d'un formulaire : titre visible, courte explication de ce que
 * l'utilisateur doit renseigner, puis les champs. C'est le patron de
 * parcours de saisie des écrans Business Grow : on sait toujours où l'on
 * est, ce qui est demandé et pourquoi.
 */
export function SectionFormulaire({ titre, description, children, className }: {
  titre: string; description?: string; children: ReactNode; className?: string;
}) {
  return (
    <section className={cn('space-y-3', className)} aria-label={titre}>
      <div>
        <h3 className="text-sm font-semibold text-white">{titre}</h3>
        {description && <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{description}</p>}
      </div>
      {children}
    </section>
  );
}

export function Champ({ label, children, className, aide, requis }: {
  label: string; children: ReactNode; className?: string;
  /** Aide courte sous le champ : unité, exemple, conséquence de la saisie. */
  aide?: string;
  /** Affiche « * » après le libellé (champ obligatoire du parcours). */
  requis?: boolean;
}) {
  return (
    <div className={cn('block min-w-0', className)}>
      <label className="block min-w-0">
        <span className={labelCls}>{label}{requis ? ' *' : ''}</span>
        {children}
      </label>
      {aide && <span className="mt-1 block text-xs leading-relaxed text-slate-500">{aide}</span>}
    </div>
  );
}

export function BadgeStatut({ texte, ton = 'neutre' }: { texte: string; ton?: 'neutre' | 'cyan' | 'emerald' | 'amber' | 'rose' }) {
  const tons: Record<string, string> = {
    neutre: 'border-white/10 bg-white/[0.04] text-slate-300',
    cyan: 'border-cyan-400/30 bg-cyan-400/10 text-cyan-200',
    emerald: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
    amber: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
    rose: 'border-rose-400/30 bg-rose-400/10 text-rose-200',
  };
  return <span className={cn('inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium', tons[ton])}>{texte}</span>;
}

export function Vide({ texte }: { texte: string }) {
  return (
    <div className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-sm text-slate-500">{texte}</div>
  );
}

export function Stat({ label, valeur, sous }: { label: string; valeur: ReactNode; sous?: string }) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
      <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">{label}</p>
      <p className="mt-1 text-2xl font-bold text-white">{valeur}</p>
      {sous && <p className="mt-1 text-xs text-slate-500">{sous}</p>}
    </div>
  );
}

/** Mini graphique en barres interactif (SVG, sans librairie) : survol avec valeur, comparaison optionnelle. */
export function Barres({ valeurs, hauteur = 120, comparaison, unite = '' }: {
  valeurs: Array<{ label: string; valeur: number }>;
  hauteur?: number;
  /** Série de la période précédente, alignée par index (même nombre de points). */
  comparaison?: readonly number[];
  unite?: string;
}) {
  const [survole, setSurvole] = useState<number | null>(null);
  if (!valeurs.length) return <Vide texte="Aucune donnée sur la période." />;
  const max = Math.max(...valeurs.map((v, i) => Math.max(v.valeur, comparaison?.[i] ?? 0)), 1);
  const largeur = 680;
  const pas = largeur / valeurs.length;
  const avecComparaison = Boolean(comparaison?.length);
  const largeurBarre = avecComparaison ? pas * 0.3 : pas * 0.62;
  const titreSurvol = survole !== null
    ? `${valeurs[survole].label} : ${Math.round(valeurs[survole].valeur)}${unite ? ` ${unite}` : ''}${avecComparaison ? ` (préc. : ${Math.round(comparaison?.[survole] ?? 0)}${unite ? ` ${unite}` : ''})` : ''}`
    : '';
  return (
    <div>
      <div className="relative" onMouseLeave={() => setSurvole(null)}>
        <svg viewBox={`0 0 ${largeur} ${hauteur}`} className="w-full" role="img" aria-label="Graphique">
          {valeurs.map((v, i) => {
            const h = Math.max(2, (v.valeur / max) * (hauteur - 22));
            const hPrec = avecComparaison ? Math.max(2, ((comparaison?.[i] ?? 0) / max) * (hauteur - 22)) : 0;
            const x = avecComparaison ? i * pas + pas * 0.16 : i * pas + pas * 0.19;
            const actif = survole === i;
            return (
              <g key={`${v.label}-${i}`} onMouseEnter={() => setSurvole(i)} onFocus={() => setSurvole(i)} onClick={() => setSurvole(i)} tabIndex={0} className="cursor-pointer outline-none" aria-label={`${v.label} : ${Math.round(v.valeur)}${unite ? ` ${unite}` : ''}`}>
                {avecComparaison && (
                  <rect x={x + largeurBarre + pas * 0.06} y={hauteur - hPrec} width={largeurBarre} height={hPrec} rx={3}
                    fill="#475569" opacity={actif ? 0.95 : 0.65} style={{ transition: 'opacity .15s' }} />
                )}
                <rect x={x} y={hauteur - h} width={largeurBarre} height={h} rx={3}
                  fill={actif ? '#67e8f9' : '#22d3ee'} opacity={actif || survole === null ? 0.95 : 0.55}
                  style={{ transition: 'opacity .15s, fill .15s' }}>
                  <title>{`${v.label} : ${Math.round(v.valeur)}`}</title>
                </rect>
                {actif && (
                  <text x={Math.min(Math.max(x + largeurBarre / 2, 44), largeur - 44)} y={Math.max(12, hauteur - h - 6)}
                    textAnchor="middle" fontSize="11" fontWeight="700" fill="#a5f3fc">
                    {Math.round(v.valeur)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        {titreSurvol && (
          <p className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 whitespace-nowrap rounded-full border border-cyan-400/30 bg-slate-950/90 px-3 py-1 text-[11px] font-semibold text-cyan-100">
            {titreSurvol}
          </p>
        )}
      </div>
      <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
        <span>{valeurs[0].label}</span>
        {avecComparaison && (
          <span className="flex items-center gap-3">
            <span className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-sm bg-cyan-400" /> Période actuelle</span>
            <span className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-sm bg-slate-500" /> Période précédente</span>
          </span>
        )}
        <span>{valeurs[valeurs.length - 1].label}</span>
      </div>
    </div>
  );
}

export function lienWhatsApp(telephone: string, message: string): string | null {
  // Numéro normalisé : `chiffresTelephone` retire le `+` (wa.me attend des
  // chiffres seuls). Un numéro local (8-10 chiffres, sans indicatif) reçoit
  // l'indicatif du marché principal de l'app (+223, Mali) afin que le lien
  // fonctionne ; un numéro déjà international n'est jamais modifié.
  const brut = (telephone ?? '').trim();
  let numero = brut.replace(/[^\d]/g, '');
  if (!numero) return null;
  if (brut.startsWith('00')) numero = numero.slice(2);
  else if (!brut.startsWith('+') && numero.length <= 10) numero = `223${numero}`;
  if (numero.length < 8 || numero.length > 15) return null;
  return `https://wa.me/${numero}?text=${encodeURIComponent(message)}`;
}

export function duree(minutes: number | null): string {
  if (minutes === null || !Number.isFinite(minutes)) return '—';
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const heures = Math.floor(minutes / 60);
  const reste = Math.round(minutes % 60);
  return reste ? `${heures} h ${reste} min` : `${heures} h`;
}

export function dateFr(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso.length <= 10 ? `${iso}T00:00:00Z` : iso);
  if (!Number.isFinite(d.getTime())) return iso;
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
}

export function horodatage(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d);
}
