/**
 * Tarification Studio — un seul calcul, côté serveur.
 *
 * Règle commerciale (une phrase) : le prix de vente hors taxe est le coût
 * fournisseur divisé par (1 − marge cible). Le nombre de crédits est le
 * plafond de ce prix divisé par la valeur du crédit.
 *
 *      prix HT  = (coût fournisseur + frais fixes) × taux USD→FCFA / (1 − marge)
 *      crédits  = plafond(prix HT / valeur du crédit)
 *
 * Exemple validé : coût 400 FCFA, marge 60 % → prix 1 000 FCFA → 10 crédits.
 *
 * Les paramètres (marge, taux, valeur du crédit, frais fixes) vivent en base
 * (`saas_ugc.studio_pricing_settings`) et sont administrables. Ce module ne
 * fait que reproduire la même formule pour l'affichage ; la base reste
 * l'autorité qui réserve les crédits.
 *
 * Les frais de paiement SasPay ne sont pas confirmés : la marge nette reste
 * `null`, et les scénarios restent des hypothèses explicitement étiquetées.
 */

export interface PricingSettings {
  margin_target: number;
  usd_to_xof: number;
  credit_value_xof: number;
  processing_cost_usd: number;
}

/** Valeurs par défaut, identiques à la ligne initiale en base. */
export const DEFAULT_SETTINGS: PricingSettings = {
  margin_target: 0.6,
  usd_to_xof: 620,
  credit_value_xof: 100,
  processing_cost_usd: 0,
};

/** Valeur faciale d'un crédit, en FCFA (grille commerciale). */
export const CREDIT_VALUE_XOF = DEFAULT_SETTINGS.credit_value_xof;
/** Taux de change de référence, en FCFA par dollar. */
export const XOF_PER_USD = DEFAULT_SETTINGS.usd_to_xof;
/** Marge cible par défaut. */
export const MARGIN_TARGET = DEFAULT_SETTINGS.margin_target;
/** Frais fixes par génération, en USD (0 par défaut). */
export const FIXED_COST_USD = DEFAULT_SETTINGS.processing_cost_usd;
/** Coût fournisseur couvert par un crédit à la marge cible. */
export const USD_PER_CREDIT =
  (CREDIT_VALUE_XOF / XOF_PER_USD) * (1 - MARGIN_TARGET);

/** Scénarios de frais de paiement, tant que le tarif réel n'est pas confirmé. */
export const FEE_SCENARIOS = [0.015, 0.025] as const;

export interface Margin {
  /** Marge rapportée au prix payé par le client, avant frais de paiement. */
  before_fees: number;
  /** Marge rapportée au prix payé, frais déduits. `null` si le taux est inconnu. */
  after_fees: number | null;
  /** Taux de frais appliqué, ou `null` s'il n'est pas confirmé. */
  fee_rate: number | null;
}

export interface Pricing {
  cost_usd: number;
  cost_xof: number;
  credits: number;
  price_xof: number;
  margin_target: number;
  margin: Margin;
  /** Marges pour les taux non confirmés : scénarios, jamais une politique. */
  scenarios: Array<{ fee_rate: number; after_fees: number }>;
  /** Ces scénarios sont des hypothèses, jamais le tarif SasPay réel. */
  scenario_label: 'hypothese_non_confirmee';
  fee_source: 'confirmed' | 'unconfirmed';
  target_met: boolean;
}

const round4 = (value: number) => Math.round(value * 10000) / 10000;

function normalise(settings?: Partial<PricingSettings> | null): PricingSettings {
  const merged = { ...DEFAULT_SETTINGS, ...(settings ?? {}) };
  if (!Number.isFinite(merged.margin_target) || merged.margin_target < 0 || merged.margin_target >= 1) {
    throw new Error('MARGIN_INVALID');
  }
  if (!Number.isFinite(merged.usd_to_xof) || merged.usd_to_xof <= 0) throw new Error('RATE_INVALID');
  if (!Number.isFinite(merged.credit_value_xof) || merged.credit_value_xof <= 0) {
    throw new Error('CREDIT_VALUE_INVALID');
  }
  if (!Number.isFinite(merged.processing_cost_usd) || merged.processing_cost_usd < 0) {
    throw new Error('PROCESSING_COST_INVALID');
  }
  return merged;
}

/** Nombre de crédits pour un coût fournisseur, selon la règle de marge. */
export function creditsForCost(costUsd: number, settings?: Partial<PricingSettings> | null): number {
  if (!Number.isFinite(costUsd) || costUsd < 0) throw new Error('COST_INVALID');
  const s = normalise(settings);
  if (costUsd === 0) return 0;
  const priceXof = ((costUsd + s.processing_cost_usd) * s.usd_to_xof) / (1 - s.margin_target);
  return Math.max(1, Math.ceil(priceXof / s.credit_value_xof));
}

/** Prix de vente hors taxe, en FCFA, pour un coût fournisseur. */
export function retailPriceXof(costUsd: number, settings?: Partial<PricingSettings> | null): number {
  if (!Number.isFinite(costUsd) || costUsd <= 0) throw new Error('COST_INVALID');
  const s = normalise(settings);
  return round4(((costUsd + s.processing_cost_usd) * s.usd_to_xof) / (1 - s.margin_target));
}

function marginOf(priceXof: number, costXof: number, feeRate: number | null): Margin {
  if (priceXof <= 0) return { before_fees: 0, after_fees: null, fee_rate: feeRate };
  const before = (priceXof - costXof) / priceXof;
  const after = feeRate === null ? null : (priceXof * (1 - feeRate) - costXof) / priceXof;
  return { before_fees: round4(before), after_fees: after === null ? null : round4(after), fee_rate: feeRate };
}

/**
 * Tarification complète d'un devis.
 *
 * @param costUsd coût fournisseur réellement estimé, en USD.
 * @param credits crédits retenus par le devis (relus en base, jamais recalculés
 *   côté client).
 * @param feeRate taux de frais confirmé, ou `null` s'il n'est pas connu.
 * @param settings paramètres administrables (marge, taux, valeur du crédit).
 */
export function pricingFor(
  costUsd: number,
  credits: number,
  feeRate: number | null = null,
  settings?: Partial<PricingSettings> | null,
): Pricing {
  if (!Number.isFinite(costUsd) || costUsd < 0) throw new Error('COST_INVALID');
  if (!Number.isSafeInteger(credits) || credits < 0) throw new Error('CREDITS_INVALID');
  const s = normalise(settings);
  const costXof = round4((costUsd + s.processing_cost_usd) * s.usd_to_xof);
  const priceXof = credits * s.credit_value_xof;
  const margin = marginOf(priceXof, costXof, feeRate);
  const scenarios = FEE_SCENARIOS.map((rate) => ({
    fee_rate: rate,
    after_fees: marginOf(priceXof, costXof, rate).after_fees as number,
  }));
  const reference = margin.after_fees ?? margin.before_fees;
  return {
    cost_usd: costUsd,
    cost_xof: costXof,
    credits,
    price_xof: priceXof,
    margin_target: s.margin_target,
    margin,
    scenarios,
    scenario_label: 'hypothese_non_confirmee',
    fee_source: feeRate === null ? 'unconfirmed' : 'confirmed',
    target_met: reference >= s.margin_target,
  };
}

/** Devis complet à partir du seul coût fournisseur. */
export function quoteFromCost(
  costUsd: number,
  feeRate: number | null = null,
  settings?: Partial<PricingSettings> | null,
): Pricing {
  return pricingFor(costUsd, creditsForCost(costUsd, settings), feeRate, settings);
}

/**
 * Crédits nécessaires pour tenir la marge cible APRÈS frais.
 * Sert à chiffrer un ajustement, jamais à modifier la grille sans validation.
 */
export function creditsForNetMargin(
  costUsd: number,
  feeRate: number,
  settings?: Partial<PricingSettings> | null,
): number {
  if (!Number.isFinite(costUsd) || costUsd < 0) throw new Error('COST_INVALID');
  const s = normalise(settings);
  const partCout = 1 - s.margin_target - feeRate;
  if (!Number.isFinite(feeRate) || feeRate < 0 || partCout <= 0) throw new Error('FEE_RATE_INVALID');
  const costXof = (costUsd + s.processing_cost_usd) * s.usd_to_xof;
  return Math.ceil(costXof / partCout / s.credit_value_xof);
}
