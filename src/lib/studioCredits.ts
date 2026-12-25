/**
 * Politique de crédits du Studio (majoration × 2, marge de 50 %).
 *
 * Décision finale :
 *   - 1 USD = 620 FCFA, 1 crédit = 100 FCFA ;
 *   - majoration du coût fournisseur × 2 (marge cible 50 %), sans frais fixe ;
 *   - crédits = plafond( coût fournisseur USD × 620 × 2 ÷ 100 ), minimum 1 ;
 *   - un modèle sans prix publié reste « Prix non publié » et n'a aucun crédit ;
 *   - aucune génération gratuite : un coût nul ne donne jamais 0 crédit.
 *
 * Ce module ne remplace pas le serveur : la base reste l'autorité pour le prix
 * final et les crédits réellement accordés. Il sert à afficher la grille, le
 * curseur et à vérifier que l'écran suit exactement la politique.
 */

export const STUDIO_CREDIT_POLICY = {
  /** Valeur faciale d'un crédit, en FCFA. */
  creditValueXof: 100,
  /** Marge cible sur le prix de vente (50 % → majoration × 2). */
  targetMarginPercent: 50,
  /** Change de référence de la grille. */
  usdToXof: 620,
  /** Frais fixes ajoutés au coût fournisseur (aucun). */
  processingCostUsd: 0,
} as const;

/** Coût fournisseur couvert par un crédit, en USD (0,0806451613…). */
export const CREDIT_COST_USD =
  ((1 - STUDIO_CREDIT_POLICY.targetMarginPercent / 100) * STUDIO_CREDIT_POLICY.creditValueXof)
  / STUDIO_CREDIT_POLICY.usdToXof;

export interface StudioPolicyPack {
  pack_key: string;
  label: string;
  price_xof: number;
  credits: number;
  recommended: boolean;
}

/** Trois packs, sans remise : chaque pack vaut exactement 100 FCFA le crédit. */
export const STUDIO_PACKS: readonly StudioPolicyPack[] = [
  { pack_key: 'creator', label: 'Essentiel', price_xof: 5000, credits: 50, recommended: false },
  { pack_key: 'pro_creator', label: 'Créateur', price_xof: 15000, credits: 150, recommended: true },
  { pack_key: 'studio_business', label: 'Studio', price_xof: 35000, credits: 350, recommended: false },
];

/** Recharge libre à partir de 5 000 FCFA (50 crédits). */
export const CUSTOM_RECHARGE = { minXof: 5000, maxXof: 350000, stepXof: 1000 } as const;

function ceilStable(value: number): number {
  return Math.ceil(Math.round(value * 1e6) / 1e6);
}

/**
 * Crédits d'une génération à partir du coût fournisseur en USD.
 * `null` = prix non publié (jamais 0 crédit, jamais une estimation).
 */
export function creditsForProviderCostUsd(
  costUsd: number | string | null | undefined,
  policy: { creditValueXof?: number; targetMarginPercent?: number; usdToXof?: number; processingCostUsd?: number } = STUDIO_CREDIT_POLICY,
): number | null {
  const cost = typeof costUsd === 'string'
    ? (costUsd.trim() === '' ? Number.NaN : Number(costUsd))
    : costUsd;
  if (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0) return null;
  const creditValue = policy.creditValueXof ?? STUDIO_CREDIT_POLICY.creditValueXof;
  const margin = policy.targetMarginPercent ?? STUDIO_CREDIT_POLICY.targetMarginPercent;
  const usdToXof = policy.usdToXof ?? STUDIO_CREDIT_POLICY.usdToXof;
  const processing = policy.processingCostUsd ?? STUDIO_CREDIT_POLICY.processingCostUsd;
  if (![creditValue, margin, usdToXof, processing].every(Number.isFinite)) return null;
  if (creditValue <= 0 || usdToXof <= 0 || margin < 0 || margin >= 100 || processing < 0) return null;
  const creditCostUsd = ((1 - margin / 100) * creditValue) / usdToXof;
  if (creditCostUsd <= 0) return null;
  return Math.max(1, ceilStable((cost + processing) / creditCostUsd));
}

/** Libellé : jamais « 0 crédit » quand le prix manque. */
export function creditsLabel(costUsd: number | string | null | undefined): string {
  const credits = creditsForProviderCostUsd(costUsd);
  return credits === null ? 'Prix non publié' : `${credits} crédit${credits > 1 ? 's' : ''}`;
}

/** Crédits entiers d'un montant : 100 FCFA = 1 crédit, sans bonus ni remise. */
export function creditsForXof(
  amountXof: number,
  creditValueXof: number = STUDIO_CREDIT_POLICY.creditValueXof,
): number | null {
  if (!Number.isFinite(amountXof) || amountXof < 0) return null;
  if (!Number.isFinite(creditValueXof) || creditValueXof <= 0) return null;
  return Math.floor(Math.round(amountXof * 100) / 100 / creditValueXof);
}

/** Montant exact d'un nombre de crédits, au même prix que la grille. */
export function xofForCredits(
  credits: number,
  creditValueXof: number = STUDIO_CREDIT_POLICY.creditValueXof,
): number | null {
  if (!Number.isFinite(credits) || credits < 0) return null;
  if (!Number.isFinite(creditValueXof) || creditValueXof <= 0) return null;
  return credits * creditValueXof;
}

/**
 * Grille affichée, alignée sur la politique, avec la clé serveur du pack dont le
 * prix correspond (pour que l'achat envoie une clé existante côté serveur).
 */
export function packsFromServer(
  serverPacks: { pack_key: string; price_xof: number; credits?: number }[] | null | undefined,
): { pack: StudioPolicyPack; serverKey: string | null; serverCredits: number | null }[] {
  const server = Array.isArray(serverPacks) ? serverPacks : [];
  return STUDIO_PACKS.map((pack, index) => {
    const matching = server.find((row) => Number(row.price_xof) === pack.price_xof) ?? server[index];
    return {
      pack,
      serverKey: matching?.pack_key ?? null,
      serverCredits: matching && Number.isFinite(Number(matching.credits)) ? Number(matching.credits) : null,
    };
  });
}
