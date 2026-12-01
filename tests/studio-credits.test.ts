import { describe, expect, it } from 'vitest';
import { CREDIT_GRID, creditsForCost, creditsLabel } from '../supabase/functions/_shared/studio-credits';

describe('crédits Studio — barème (coût + 0,01) × 620 ÷ 0,30 ÷ 100, plafond', () => {
  it('applique exactement la formule du propriétaire', () => {
    expect(CREDIT_GRID).toMatchObject({ usdToXof: 620, providerMarginDivisor: 0.3, fixedProcessingUsd: 0.01, creditValueXof: 100 });
    // (0,40 + 0,01) × 620 = 254,2 XOF ; ÷ 0,30 = 847,33 ; ÷ 100 = 8,47 → 9
    expect(creditsForCost(0.4)).toBe(9);
    // (2,50 + 0,01) × 620 / 0,30 / 100 = 51,873… → 52
    expect(creditsForCost(2.5)).toBe(52);
    // (9,35 + 0,01) × 620 / 0,30 / 100 = 193,44 → 194
    expect(creditsForCost(9.35)).toBe(194);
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
    expect(creditsLabel(0.4)).toBe('9 crédits');
  });

  it('arrondit bien au plafond sur les valeurs limites', () => {
    // une valeur juste au-dessus d'un entier doit passer à l'entier supérieur
    const exact = ((0.4 + 0.01) * 620 / 0.3) / 100; // 8.4733…
    expect(exact).toBeGreaterThan(8);
    expect(creditsForCost(0.4)).toBe(Math.ceil(exact));
  });
});
