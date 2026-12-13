/**
 * Levier de recharge Studio — formes partagées côté navigateur.
 *
 * Le calcul du nombre de crédits et du prix appartient au serveur
 * (`public.studio_recharge_quote`). Ce module ne fait que :
 *  - décrire le barème renvoyé par la base (bornes et tranches) ;
 *  - calculer la marge PAR PALIER pour l'administration (jamais pour l'acheteur).
 */

export interface RechargeTier {
  min_credits: number;
  max_credits: number | null;
  xof_per_credit: number;
}

export interface RechargeLadder {
  min_xof: number;
  max_xof: number;
  step_xof: number;
  rounding_xof?: number;
  tiers: RechargeTier[];
}

export interface TierMargin extends RechargeTier {
  margin_percent: number | null;
}

const positiveInt = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0;

/** Barème lu en base, refusé s'il est incohérent (trou, tranche ouverte absente). */
export function normalizeRechargeLadder(raw: unknown): RechargeLadder | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const minXof = Number(row.min_xof);
  const maxXof = Number(row.max_xof);
  const stepXof = Number(row.step_xof);
  if (![minXof, maxXof, stepXof].every((value) => Number.isInteger(value) && value > 0)) return null;
  if (minXof >= maxXof || minXof % stepXof !== 0) return null;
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
  return { min_xof: minXof, max_xof: maxXof, step_xof: stepXof, tiers };
}

/** Marge par palier — écran administrateur uniquement. */
export function tierMargins(
  ladder: RechargeLadder | null,
  creditValueXof: number,
  targetMarginPercent: number,
): TierMargin[] {
  if (!ladder) return [];
  if (!Number.isFinite(creditValueXof) || creditValueXof <= 0) return [];
  if (!Number.isFinite(targetMarginPercent) || targetMarginPercent < 0 || targetMarginPercent >= 100) return [];
  const cost = creditValueXof * (1 - targetMarginPercent / 100);
  return ladder.tiers.map((tier) => ({
    ...tier,
    margin_percent: tier.xof_per_credit > 0 ? Math.round((1 - cost / tier.xof_per_credit) * 100) : null,
  }));
}
