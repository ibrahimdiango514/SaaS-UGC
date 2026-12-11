/**
 * Tarification Studio — calcul serveur, une seule formule.
 *
 * ## La règle commerciale, en une phrase
 * L'utilisateur achète des crédits à 100 FCFA l'unité. Le nombre de crédits
 * d'une génération est calculé à partir du coût fournisseur réel, avec une
 * marge cible de 60 % : `crédits = plafond((coût USD + 0,01) / 0,064516129)`.
 *
 * ## Pourquoi 0,064516129
 * 100 FCFA par crédit et 620 FCFA par dollar : à 60 % de marge, le coût
 * représente 40 % du prix, soit 40 FCFA = 0,064516129 USD de coût fournisseur
 * couvert par crédit. C'est la constante de la grille validée.
 *
 * ## Frais de paiement
 * Le tarif SasPay réel n'est pas confirmé en base. Ce module ne l'invente pas :
 * il calcule la marge pour le taux fourni, et laisse l'appelant dire d'où vient
 * ce taux. Sans taux confirmé, la marge nette n'est pas garantie.
 */

/** Valeur faciale d'un crédit, en FCFA. */
export const CREDIT_VALUE_XOF = 100;

/** Coût fournisseur, en USD, couvert par un crédit à la marge cible. */
export const USD_PER_CREDIT = 0.064516129;

/** Taux de change de référence de la grille (1 USD = 620 FCFA). */
export const XOF_PER_USD = 620;

/** Coût fixe par génération, ajouté au coût fournisseur (0,01 USD). */
export const FIXED_COST_USD = 0.01;

/** Marge cible après coûts variables. */
export const MARGIN_TARGET = 0.6;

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
  margin: Margin;
  /** Marges pour les taux non confirmés : scénarios, jamais une politique. */
  scenarios: Array<{ fee_rate: number; after_fees: number }>;
  /** Ces scénarios sont des hypothèses, jamais le tarif SasPay réel. */
  scenario_label: 'hypothese_non_confirmee';
  fee_source: 'confirmed' | 'unconfirmed';
  target_met: boolean;
}

const arrondi = (valeur: number) => Math.round(valeur * 10000) / 10000;

/** Nombre de crédits pour un coût fournisseur, marge cible comprise. */
export function creditsForCost(costUsd: number): number {
  if (!Number.isFinite(costUsd) || costUsd < 0) throw new Error('COST_INVALID');
  return Math.ceil((costUsd + FIXED_COST_USD) / USD_PER_CREDIT);
}

/** Marge pour un prix et un coût donnés, en FCFA. */
function marginOf(priceXof: number, costXof: number, feeRate: number | null): Margin {
  if (priceXof <= 0) return { before_fees: 0, after_fees: null, fee_rate: feeRate };
  const before = (priceXof - costXof) / priceXof;
  const after = feeRate === null ? null : (priceXof * (1 - feeRate) - costXof) / priceXof;
  return { before_fees: arrondi(before), after_fees: after === null ? null : arrondi(after), fee_rate: feeRate };
}

/**
 * Tarification complète d'un devis.
 *
 * @param costUsd coût fournisseur réellement estimé, en USD.
 * @param credits crédits retenus par le devis (relus en base, jamais recalculés
 *   côté client).
 * @param feeRate taux de frais confirmé, ou `null` s'il n'est pas connu.
 */
export function pricingFor(costUsd: number, credits: number, feeRate: number | null = null): Pricing {
  if (!Number.isFinite(costUsd) || costUsd < 0) throw new Error('COST_INVALID');
  if (!Number.isSafeInteger(credits) || credits < 0) throw new Error('CREDITS_INVALID');
  // Le coût variable supporté inclut le coût fixe de 0,01 USD par génération.
  const costXof = arrondi((costUsd + FIXED_COST_USD) * XOF_PER_USD);
  const priceXof = credits * CREDIT_VALUE_XOF;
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
    margin,
    scenarios,
    scenario_label: 'hypothese_non_confirmee',
    fee_source: feeRate === null ? 'unconfirmed' : 'confirmed',
    target_met: reference >= MARGIN_TARGET,
  };
}

/**
 * Devis complet à partir du seul coût fournisseur.
 *
 * C'est le point d'entrée du moteur unique : un coût réel, un devis complet.
 * Sans taux de frais confirmé, la marge nette reste `null` et les autres taux
 * restent des hypothèses.
 */
export function quoteFromCost(costUsd: number, feeRate: number | null = null): Pricing {
  return pricingFor(costUsd, creditsForCost(costUsd), feeRate);
}

/**
 * Crédits nécessaires pour tenir la marge cible APRÈS frais.
 * Sert à chiffrer un ajustement, jamais à modifier la grille sans validation.
 */
export function creditsForNetMargin(costUsd: number, feeRate: number): number {
  if (!Number.isFinite(costUsd) || costUsd < 0) throw new Error('COST_INVALID');
  // Marge nette = (prix × (1 − frais) − coût) / prix ≥ cible
  //   → coût / prix ≤ (1 − cible) − frais
  //   → prix ≥ coût / ((1 − cible) − frais)
  const partCout = (1 - MARGIN_TARGET) - feeRate;
  if (!Number.isFinite(feeRate) || feeRate < 0 || partCout <= 0) throw new Error('FEE_RATE_INVALID');
  const costXof = (costUsd + FIXED_COST_USD) * XOF_PER_USD;
  const priceXof = costXof / partCout;
  return Math.ceil(priceXof / CREDIT_VALUE_XOF);
}
