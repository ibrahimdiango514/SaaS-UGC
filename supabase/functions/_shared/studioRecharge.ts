// Studio SORAHNEX — levier de recharge libre à remise dégressive par tranches.
//
// Autorité : la base (`saas_ugc.ugc_app_settings`, clé `studio_recharge_ladder`)
// et les fonctions `ugc_private.studio_recharge_price` /
// `ugc_private.studio_recharge_credits` (migration
// `20261203150000_studio_recharge_degressive.sql`). Ce module est le miroir
// TypeScript EXACT de ce calcul : les tests le comparent aux vecteurs annoncés.
//
// Règles tenues :
//  - le levier démarre à 5 000 FCFA, par pas de 1 000 FCFA, jusqu'à 1 000 000 ;
//  - le prix se calcule PAR TRANCHE, jamais sur la totalité au tarif du palier :
//      1 à 499 crédits      → 100 FCFA le crédit
//      500 à 4 999 crédits  →  95 FCFA le crédit
//      5 000 crédits et +   →  90 FCFA le crédit
//  - le total est arrondi au multiple de 100 FCFA le plus proche ;
//  - le prix total ne baisse JAMAIS quand le nombre de crédits augmente.
//
// Aucun prix n'est saisi ici : le barème est lu en base. `DEFAULT_LADDER` ne
// sert qu'à décrire la configuration publiée et à valider les tests.

export interface RechargeTier {
  /** Premier crédit de la tranche (inclus). */
  min_credits: number;
  /** Dernier crédit de la tranche (inclus) ; `null` = tranche ouverte. */
  max_credits: number | null;
  /** Prix marginal d'un crédit dans cette tranche, en FCFA. */
  xof_per_credit: number;
}

export interface RechargeLadder {
  min_xof: number;
  max_xof: number;
  step_xof: number;
  /** Pas d'arrondi du prix total, en FCFA (100). */
  rounding_xof: number;
  tiers: RechargeTier[];
}

export const DEFAULT_LADDER: RechargeLadder = {
  min_xof: 5_000,
  max_xof: 1_000_000,
  step_xof: 1_000,
  rounding_xof: 100,
  tiers: [
    { min_credits: 1, max_credits: 499, xof_per_credit: 100 },
    { min_credits: 500, max_credits: 4_999, xof_per_credit: 95 },
    { min_credits: 5_000, max_credits: null, xof_per_credit: 90 },
  ],
};

const positiveInt = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0;

/**
 * Valide un barème lu en base. Un barème incohérent (trou, palier plus cher
 * qu'un palier inférieur, tranche ouverte absente) est REFUSÉ : on ne vend pas
 * sur une grille douteuse.
 */
export function normalizeLadder(raw: unknown): RechargeLadder | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const minXof = Number(row.min_xof);
  const maxXof = Number(row.max_xof);
  const stepXof = Number(row.step_xof);
  const rounding = row.rounding_xof === undefined ? 100 : Number(row.rounding_xof);
  if (![minXof, maxXof, stepXof, rounding].every((value) => Number.isInteger(value) && value > 0)) return null;
  if (minXof >= maxXof || stepXof > minXof || minXof % stepXof !== 0) return null;
  if (!Array.isArray(row.tiers) || row.tiers.length === 0) return null;

  const tiers: RechargeTier[] = [];
  for (const item of row.tiers) {
    if (!item || typeof item !== 'object') return null;
    const tier = item as Record<string, unknown>;
    const minCredits = Number(tier.min_credits);
    const maxCredits = tier.max_credits === null || tier.max_credits === undefined ? null : Number(tier.max_credits);
    const rate = Number(tier.xof_per_credit);
    if (!positiveInt(minCredits) || !positiveInt(rate)) return null;
    if (maxCredits !== null && (!positiveInt(maxCredits) || maxCredits < minCredits)) return null;
    tiers.push({ min_credits: minCredits, max_credits: maxCredits, xof_per_credit: rate });
  }
  tiers.sort((a, b) => a.min_credits - b.min_credits);
  if (tiers[0].min_credits !== 1) return null;
  for (let index = 1; index < tiers.length; index += 1) {
    const previous = tiers[index - 1];
    const current = tiers[index];
    if (previous.max_credits === null) return null;
    if (current.min_credits !== previous.max_credits + 1) return null;
    // Jamais plus cher quand on monte en volume : le levier reste dégressif.
    if (current.xof_per_credit > previous.xof_per_credit) return null;
  }
  if (tiers[tiers.length - 1].max_credits !== null) return null;

  return { min_xof: minXof, max_xof: maxXof, step_xof: stepXof, rounding_xof: rounding, tiers };
}

/** Prix total, en FCFA, d'un nombre de crédits (calcul par tranche). */
export function priceForCredits(credits: number, ladder: RechargeLadder = DEFAULT_LADDER): number | null {
  if (!Number.isInteger(credits) || credits < 1) return null;
  let remaining = credits;
  let total = 0;
  for (const tier of ladder.tiers) {
    if (remaining <= 0) break;
    const capacity = tier.max_credits === null ? remaining : tier.max_credits - tier.min_credits + 1;
    const used = Math.min(remaining, capacity);
    total += used * tier.xof_per_credit;
    remaining -= used;
  }
  if (remaining > 0) return null;
  const rounding = ladder.rounding_xof > 0 ? ladder.rounding_xof : 1;
  return Math.round(total / rounding) * rounding;
}

/**
 * Crédits obtenus pour un montant du levier : le plus grand nombre de crédits
 * dont le prix ne dépasse pas le montant. `null` hors bornes ou hors pas.
 */
export function creditsForAmount(amountXof: number, ladder: RechargeLadder = DEFAULT_LADDER): number | null {
  if (!Number.isFinite(amountXof)) return null;
  const amount = Math.round(amountXof);
  if (amount < ladder.min_xof || amount > ladder.max_xof) return null;
  if (amount % ladder.step_xof !== 0) return null;
  let low = 1;
  let high = amount;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    const price = priceForCredits(middle, ladder);
    if (price !== null && price <= amount) low = middle;
    else high = middle - 1;
  }
  return low;
}

export interface RechargeQuote {
  amount_xof: number;
  credits: number;
  price_xof: number;
  currency: string;
}

/** Devis complet du levier, tel que le serveur le renvoie. */
export function quoteRecharge(amountXof: number, ladder: RechargeLadder = DEFAULT_LADDER): RechargeQuote | null {
  const credits = creditsForAmount(amountXof, ladder);
  if (credits === null) return null;
  const price = priceForCredits(credits, ladder);
  if (price === null) return null;
  return { amount_xof: Math.round(amountXof), credits, price_xof: price, currency: 'XOF' };
}

/** Vérifie qu'aucune hausse de crédits ne fait baisser le prix total. */
export function isNeverDecreasing(ladder: RechargeLadder, upTo = 12_000): boolean {
  let previous = priceForCredits(1, ladder);
  if (previous === null) return false;
  for (let credits = 2; credits <= upTo; credits += 1) {
    const price = priceForCredits(credits, ladder);
    if (price === null || price < previous) return false;
    previous = price;
  }
  return true;
}

export interface TierMargin extends RechargeTier {
  /** Marge du propriétaire sur ce palier, en pourcentage entier. */
  margin_percent: number | null;
}

/**
 * Marge par palier, réservée à l'administration : coût d'un crédit = valeur du
 * crédit × (1 − marge cible). À 100 FCFA et 60 % de marge cible, le coût est de
 * 40 FCFA : 95 FCFA → 58 %, 90 FCFA → 56 %.
 */
export function tierMargins(
  ladder: RechargeLadder | null,
  creditValueXof: number,
  targetMarginPercent: number,
): TierMargin[] {
  if (!ladder) return [];
  const cost = creditValueXof * (1 - targetMarginPercent / 100);
  return ladder.tiers.map((tier) => ({
    ...tier,
    margin_percent: Number.isFinite(cost) && tier.xof_per_credit > 0
      ? Math.round((1 - cost / tier.xof_per_credit) * 100)
      : null,
  }));
}
