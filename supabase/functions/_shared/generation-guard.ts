/**
 * Garde-fou de génération : aucun appel fournisseur payant sans solde vérifié
 * et strictement positif.
 *
 * Règle du propriétaire (2026-12-01) : solde absent, inconnu ou ≤ 0 →
 * « Génération temporairement indisponible, recharge en cours. », et AUCUN
 * appel fournisseur.
 */

export const GENERATION_BLOCKED_MESSAGE = 'Génération temporairement indisponible, recharge en cours.';

export type BalanceGateCode = 'PROVIDER_BALANCE_UNAVAILABLE' | 'PROVIDER_BALANCE_INSUFFICIENT';

export interface BalanceObservation {
  status: 'ok' | 'error';
  balance_usd: number | null;
}

/**
 * @returns null si la génération peut partir, sinon le code de refus.
 * Le solde doit être connu, > 0, et couvrir un éventuel coût estimé.
 */
export function balanceGate(probe: BalanceObservation, costUsd: number): BalanceGateCode | null {
  if (probe.status !== 'ok' || probe.balance_usd === null || !Number.isFinite(probe.balance_usd)) {
    return 'PROVIDER_BALANCE_UNAVAILABLE';
  }
  if (probe.balance_usd <= 0) return 'PROVIDER_BALANCE_INSUFFICIENT';
  if (costUsd > 0 && probe.balance_usd < costUsd) return 'PROVIDER_BALANCE_INSUFFICIENT';
  return null;
}
