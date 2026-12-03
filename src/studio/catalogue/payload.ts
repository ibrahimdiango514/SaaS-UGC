/**
 * Construction et vérification des valeurs d'une fiche de modèle.
 *
 * Règles tenues ici, et vérifiées par test :
 *  - un entier part comme entier (jamais « 5 ») ;
 *  - un tableau part comme tableau (jamais une chaîne découpée côté serveur) ;
 *  - un booléen part comme booléen ;
 *  - un champ obligatoire vide bloque la configuration, il n'est jamais omis ;
 *  - aucun montant monétaire n'est produit ni affiché, seulement des crédits.
 */
import type { CatalogueDuration, CatalogueModel, CatalogueParam, EnumOption } from './types';

export type FieldValue = string | number | boolean | Array<string | number> | null;

export type DraftValues = Record<string, FieldValue>;

export type Coercion =
  | { ok: true; value: FieldValue }
  | { ok: false; error: string };

function optionMatches(option: EnumOption, raw: string): boolean {
  return String(option) === raw.trim();
}

/** Convertit une saisie selon le type RÉEL déclaré par la fiche. */
export function coerceParam(param: CatalogueParam, raw: FieldValue | undefined): Coercion {
  const empty = raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '');

  if (param.type === 'boolean') {
    if (typeof raw === 'boolean') return { ok: true, value: raw };
    if (raw === 'true' || raw === '1') return { ok: true, value: true };
    if (raw === 'false' || raw === '0') return { ok: true, value: false };
    return empty ? { ok: true, value: false } : { ok: false, error: 'Valeur vrai/faux attendue.' };
  }

  if (param.type === 'array') {
    if (empty) return { ok: true, value: [] };
    const list = Array.isArray(raw)
      ? raw
      : typeof raw === 'string'
        ? raw.split(/[\n,]+/).map((value) => value.trim()).filter(Boolean)
        : [raw];
    const itemType = param.itemType ?? 'text';
    const out: Array<string | number> = [];
    for (const item of list) {
      if (itemType === 'int') {
        const text = String(item).trim();
        if (!/^-?\d+$/.test(text)) return { ok: false, error: `Valeur entière attendue : « ${text} ».` };
        out.push(Number.parseInt(text, 10));
      } else if (itemType === 'number') {
        const value = Number(item);
        if (!Number.isFinite(value)) return { ok: false, error: `Valeur numérique attendue : « ${String(item)} ».` };
        out.push(value);
      } else {
        out.push(String(item));
      }
    }
    return { ok: true, value: out };
  }

  if (param.type === 'object') {
    if (empty) return { ok: true, value: null };
    if (typeof raw === 'object') return { ok: true, value: raw as unknown as FieldValue };
    try {
      const parsed = JSON.parse(String(raw)) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ok: false, error: 'Objet JSON attendu.' };
      }
      return { ok: true, value: parsed as FieldValue };
    } catch {
      return { ok: false, error: 'JSON invalide.' };
    }
  }

  if (param.type === 'enum') {
    if (empty) return { ok: true, value: null };
    const options = param.options ?? [];
    const match = options.find((option) => optionMatches(option, String(raw)));
    if (match === undefined) return { ok: false, error: 'Choisissez une valeur proposée par la fiche.' };
    return { ok: true, value: match };
  }

  if (param.type === 'int') {
    if (empty) return { ok: true, value: null };
    const text = String(raw).trim();
    if (!/^-?\d+$/.test(text)) return { ok: false, error: 'Nombre entier attendu (sans virgule).' };
    return { ok: true, value: Number.parseInt(text, 10) };
  }

  if (param.type === 'number') {
    if (empty) return { ok: true, value: null };
    const value = Number(raw);
    if (!Number.isFinite(value)) return { ok: false, error: 'Nombre attendu.' };
    return { ok: true, value };
  }

  return { ok: true, value: empty ? '' : String(raw) };
}

export function isMissing(raw: FieldValue | undefined): boolean {
  if (raw === undefined || raw === null) return true;
  if (typeof raw === 'string') return raw.trim() === '';
  if (Array.isArray(raw)) return raw.length === 0;
  return false;
}

export function initialValues(model: CatalogueModel): DraftValues {
  const values: DraftValues = {};
  for (const param of model.params) {
    if (param.type === 'boolean') values[param.key] = false;
    else if (param.type === 'array') values[param.key] = [];
    else values[param.key] = '';
  }
  if (model.duration) values[model.duration.field] = model.duration.default;
  return values;
}

export interface DraftValidation {
  ok: boolean;
  missing: string[];
  errors: Record<string, string>;
}

/** Vérifie chaque champ obligatoire : aucun n’est caché ni ignoré. */
export function validateDraft(model: CatalogueModel, values: DraftValues): DraftValidation {
  const missing: string[] = [];
  const errors: Record<string, string> = {};
  for (const param of model.params) {
    const raw = values[param.key];
    const coerced = coerceParam(param, raw);
    if (!coerced.ok) {
      errors[param.key] = coerced.error;
      continue;
    }
    const empty = coerced.value === null || coerced.value === '' ||
      (Array.isArray(coerced.value) && coerced.value.length === 0);
    if (param.required && empty) missing.push(param.key);
  }
  return { ok: missing.length === 0 && Object.keys(errors).length === 0, missing, errors };
}

/**
 * Payload exact à transmettre : uniquement les champs renseignés, avec leur
 * type réel. Les champs obligatoires vides font échouer la construction.
 */
export function buildPayload(model: CatalogueModel, values: DraftValues):
  { ok: true; payload: Record<string, unknown> } | { ok: false; missing: string[]; errors: Record<string, string> } {
  const validation = validateDraft(model, values);
  if (!validation.ok) return { ok: false, missing: validation.missing, errors: validation.errors };
  const params: Record<string, unknown> = {};
  for (const param of model.params) {
    const coerced = coerceParam(param, values[param.key]);
    if (!coerced.ok) continue;
    const value = coerced.value;
    if (value === null || value === '') continue;
    if (Array.isArray(value) && value.length === 0) continue;
    params[param.key] = value;
  }
  return { ok: true, payload: { model_id: model.id, params } };
}

/** Affiche un nombre de crédits. Aucun symbole monétaire n’est jamais produit. */
export function formatCredits(credits: number | null | undefined): string | null {
  if (typeof credits !== 'number' || !Number.isFinite(credits) || credits < 0) return null;
  const rounded = Math.round(credits * 100) / 100;
  return `${rounded} crédit${rounded > 1 ? 's' : ''}`;
}

export function durationLabel(duration: CatalogueDuration): string {
  const unit = duration.unit === 'images' ? 'images' : 's';
  if (duration.kind === 'select') return (duration.options ?? []).map((value) => `${value} ${unit}`).join(' · ');
  return `${duration.min} à ${duration.max} ${unit} (pas ${duration.step ?? 1})`;
}

/** Résumé lisible d’une durée saisie, sans unité monétaire. */
export function durationValueLabel(duration: CatalogueDuration, value: FieldValue | undefined): string {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return '—';
  return `${numeric} ${duration.unit === 'images' ? 'images' : 's'}`;
}
