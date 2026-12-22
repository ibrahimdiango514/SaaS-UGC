import { describe, expect, it } from 'vitest';
import { CREDIT_GRID, creditsForCost, creditsLabel } from '../supabase/functions/_shared/studio-credits';

describe('crédits Studio — majoration × 2 (marge 50 %) : plafond(coût × 620 × 2 ÷ 100)', () => {
  it('applique exactement la formule du propriétaire', () => {
    expect(CREDIT_GRID).toMatchObject({
      usdToXof: 620, providerMarginDivisor: 0.5, fixedProcessingUsd: 0,
      creditValueXof: 100, targetMarginPercent: 50,
    });
    // 0,40 × 620 × 2 / 100 = 4,96 → 5
    expect(creditsForCost(0.4)).toBe(5);
    // 2,50 × 620 × 2 / 100 = 31
    expect(creditsForCost(2.5)).toBe(31);
    // 9,35 × 620 × 2 / 100 = 115,94 → 116
    expect(creditsForCost(9.35)).toBe(116);
  });

  it('ne descend jamais sous 1 crédit et accepte les chaînes numériques', () => {
    expect(creditsForCost(0)).toBe(1);
    expect(creditsForCost('0.0160')).toBe(1);
    expect(creditsForCost('0.0600')).toBe(1);
  });

  it('aucun crédit quand le prix n’est pas publié', () => {
    for (const value of [null, undefined, '', 'non publié', Number.NaN, -1]) {
      expect(creditsForCost(value as never)).toBeNull();
    }
    expect(creditsLabel(null)).toBe('Prix non publié');
    expect(creditsLabel(0.4)).toBe('5 crédits');
  });

  it('arrondit bien au plafond sur les valeurs limites', () => {
    // une valeur juste au-dessus d'un entier doit passer à l'entier supérieur
    const exact = (0.4 * 620 / 0.5) / 100; // 4.96
    expect(exact).toBeGreaterThan(4);
    expect(creditsForCost(0.4)).toBe(Math.ceil(exact));
  });
});
