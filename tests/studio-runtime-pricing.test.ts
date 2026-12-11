import { describe, expect, it } from 'vitest';
import {
  CREDIT_VALUE_XOF, MARGIN_TARGET, USD_PER_CREDIT, XOF_PER_USD,
  creditsForCost, creditsForNetMargin, pricingFor,
} from '../supabase/functions/studio-runtime/pricing';

/**
 * Tarification du moteur `studio-runtime` — la formule est la règle
 * commerciale, elle est donc vérifiée explicitement. Aucun prix n'est modifié
 * ici : on contrôle seulement que le calcul serveur tient la marge cible.
 *
 * À ne pas confondre avec `tests/studio-pricing.test.ts`, qui couvre l'ancienne
 * fonction `calculateVideoCredits` de `reelora-video` (majoration de 60 %, soit
 * environ 37,5 % de marge). Les deux formules coexistent dans le dépôt ; ce
 * fichier couvre celle du moteur unique.
 */
describe('tarification studio-runtime', () => {
  it('un crédit couvre exactement le coût fournisseur de la marge cible', () => {
    // 100 FCFA de prix, 60 % de marge → 40 FCFA de coût = 0,064516129 USD.
    expect(USD_PER_CREDIT * XOF_PER_USD).toBeCloseTo(CREDIT_VALUE_XOF * (1 - MARGIN_TARGET), 6);
  });

  it('calcule les crédits avec la formule validée', () => {
    expect(creditsForCost(0)).toBe(1);
    expect(creditsForCost(0.4)).toBe(7);
    expect(creditsForCost(1.2)).toBe(19);
    expect(creditsForCost(3.86)).toBe(60);
  });

  it('tient la marge cible avant frais, et la mesure après frais', () => {
    const prix = pricingFor(1.2, 19);
    expect(prix.price_xof).toBe(1900);
    expect(prix.margin.before_fees).toBeGreaterThanOrEqual(MARGIN_TARGET);
    expect(prix.margin.after_fees).toBeNull();
    expect(prix.fee_source).toBe('unconfirmed');
    expect(prix.scenarios.map((s) => s.fee_rate)).toEqual([0.015, 0.025]);
    expect(prix.scenarios[0].after_fees).toBeLessThan(prix.margin.before_fees);
    expect(prix.target_met).toBe(true);
  });

  it('un taux confirmé remplace les scénarios', () => {
    const prix = pricingFor(1.2, 19, 0.025);
    expect(prix.fee_source).toBe('confirmed');
    expect(prix.margin.fee_rate).toBe(0.025);
    expect(prix.margin.after_fees).toBeCloseTo(prix.scenarios[1].after_fees, 6);
  });

  it('chiffre les crédits nécessaires pour tenir 60 % APRÈS frais', () => {
    const base = creditsForCost(1.2);
    const net = creditsForNetMargin(1.2, 0.025);
    expect(net).toBeGreaterThan(base);
    const verif = pricingFor(1.2, net, 0.025);
    expect(verif.margin.after_fees).toBeGreaterThanOrEqual(MARGIN_TARGET);
  });

  it('refuse un coût ou un taux invalide', () => {
    expect(() => creditsForCost(-1)).toThrow('COST_INVALID');
    expect(() => pricingFor(Number.NaN, 10)).toThrow('COST_INVALID');
    expect(() => pricingFor(1, 1.5)).toThrow('CREDITS_INVALID');
    expect(() => creditsForNetMargin(1, 1)).toThrow('FEE_RATE_INVALID');
  });
});
