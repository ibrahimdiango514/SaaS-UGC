import { describe, expect, it } from 'vitest';
import { CREDIT_GRID, creditsForCost, creditsLabel } from '../supabase/functions/_shared/studio-credits';

describe('crédits Studio — marge 60 % : (coût + 0,01) ÷ ((1 − 0,60) × 100 ÷ 620)', () => {
  it('applique exactement la formule du propriétaire', () => {
    expect(CREDIT_GRID).toMatchObject({
      usdToXof: 620, providerMarginDivisor: 0.4, fixedProcessingUsd: 0.01,
      creditValueXof: 100, targetMarginPercent: 60,
    });
    // (0,40 + 0,01) × 620 / 0,40 / 100 = 6,355 → 7
    expect(creditsForCost(0.4)).toBe(7);
    // (2,50 + 0,01) × 620 / 0,40 / 100 = 38,905 → 39
    expect(creditsForCost(2.5)).toBe(39);
    // (9,35 + 0,01) × 620 / 0,40 / 100 = 145,08 → 146
    expect(creditsForCost(9.35)).toBe(146);
  });

  it('ne descend jamais sous 1 crédit et accepte les chaînes numériques', () => {
    expect(creditsForCost(0)).toBe(1);
    expect(creditsForCost('0.0160')).toBe(1);
    expect(creditsForCost('0.0600')).toBe(2);
  });

  it('aucun crédit quand le prix n’est pas publié', () => {
    for (const value of [null, undefined, '', 'non publié', Number.NaN, -1]) {
      expect(creditsForCost(value as never)).toBeNull();
    }
    expect(creditsLabel(null)).toBe('Prix non publié');
    expect(creditsLabel(0.4)).toBe('7 crédits');
  });

  it('arrondit bien au plafond sur les valeurs limites', () => {
    // une valeur juste au-dessus d'un entier doit passer à l'entier supérieur
    const exact = ((0.4 + 0.01) * 620 / 0.4) / 100; // 6.355
    expect(exact).toBeGreaterThan(6);
    expect(creditsForCost(0.4)).toBe(Math.ceil(exact));
  });
});
