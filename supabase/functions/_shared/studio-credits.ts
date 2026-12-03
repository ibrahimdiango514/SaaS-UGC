/**
 * Crédits Studio calculés côté serveur à partir du coût fournisseur en USD.
 *
 * Formule validée par le propriétaire le 2026-12-03 (barème 100 FCFA / crédit) :
 *   crédits = plafond( (coût USD + 0,01) ÷ ((1 − 0,60) × 100 ÷ 620) )
 * soit encore (coût + 0,01) × 620 ÷ 0,40 ÷ 100 : marge de 60 % sur le prix payé.
 *
 * Règles :
 *   - aucun prix fournisseur → aucun crédit (« Prix non publié »), valeur null ;
 *   - jamais de crédit nul : la plus petite valeur est 1 ;
 *   - le calcul est fait ici (serveur) et n'est jamais exposé au client.
 */

export const CREDIT_GRID = {
  usdToXof: 620,
  /** Part du prix qui reste après la marge de 60 % (1 − 0,60 = 0,40). */
  providerMarginDivisor: 0.4,
  fixedProcessingUsd: 0.01,
  creditValueXof: 100,
  targetMarginPercent: 60,
} as const;

/** Arrondi déterministe pour éviter les surprises flottantes du plafond. */
function stableCeil(value: number): number {
  return Math.ceil(Math.round(value * 1e6) / 1e6);
}

/**
 * @param costUsd coût fournisseur en USD tel que renvoyé (null/undefined = non publié)
 * @returns nombre de crédits (≥ 1) ou null si le prix n'est pas publié
 */
export function creditsForCost(costUsd: number | string | null | undefined): number | null {
  const cost = typeof costUsd === 'string'
    ? (costUsd.trim() === '' ? Number.NaN : Number(costUsd))
    : costUsd;
  if (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0) return null;
  const xof = (cost + CREDIT_GRID.fixedProcessingUsd) * CREDIT_GRID.usdToXof;
  const billed = xof / CREDIT_GRID.providerMarginDivisor;
  return stableCeil(billed / CREDIT_GRID.creditValueXof);
}

/** Libellé de repli quand aucun prix n'est publié : jamais « 0 crédit ». */
export function creditsLabel(costUsd: number | string | null | undefined): string {
  const credits = creditsForCost(costUsd);
  return credits === null ? 'Prix non publié' : `${credits} crédit${credits > 1 ? 's' : ''}`;
}
