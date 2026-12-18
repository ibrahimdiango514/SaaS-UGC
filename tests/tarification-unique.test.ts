import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { calculateVideoCredits } from '../supabase/functions/reelora-video/index';
import {
  CREDIT_VALUE_XOF, FEE_SCENARIOS, MARGIN_TARGET, XOF_PER_USD,
  creditsForCost, pricingFor, quoteFromCost,
} from '../supabase/functions/studio-runtime/pricing';

/**
 * Moteur de tarification unique — comparaison AVANT bascule.
 *
 * Ce que ce fichier prouve :
 *   * le moteur `studio-runtime/pricing.ts` tient la marge cible de 50 % sur
 *     toute la grille de coûts ;
 *   * l'ancienne formule de `reelora-video` (majoration de 60 %) ne la tient
 *     pas : la marge réelle varie, sans garantie ;
 *   * sans taux SasPay confirmé, la marge nette reste nulle et les autres taux
 *     sont marqués comme hypothèses ;
 *   * une seule constante de marge existe dans les Edge Functions ;
 *   * l'ancienne fonction est marquée dépréciée, pas encore remplacée.
 *
 * Aucun réseau, aucun crédit, aucun déploiement.
 */

const LEGACY_CONFIG = {
  usd_to_xof: 620,
  credit_value_xof: 100,
  markup_percent: 60,
  additional_cost_usd: 0.01,
};

const GRILLE = [0.0001, 0.01, 0.05, 0.1, 0.25, 0.5, 0.815, 1, 1.65, 2.5, 5];

/** Marge réelle de l'ancienne formule, pour un coût fournisseur. */
function margeAncienne(coutUsd: number): number {
  const credits = calculateVideoCredits(coutUsd, LEGACY_CONFIG)!;
  const prix = credits * LEGACY_CONFIG.credit_value_xof;
  const coutXof = (coutUsd + LEGACY_CONFIG.additional_cost_usd) * LEGACY_CONFIG.usd_to_xof;
  return (prix - coutXof) / prix;
}

describe('moteur de tarification unique — comparaison avant bascule', () => {
  it('tient la marge cible de 50 % sur toute la grille', () => {
    for (const cout of GRILLE) {
      const devis = quoteFromCost(cout);
      expect(devis.fee_source).toBe('unconfirmed');
      expect(devis.margin.before_fees).toBeGreaterThanOrEqual(MARGIN_TARGET);
      expect(devis.target_met).toBe(true);
      expect(devis.credits).toBe(creditsForCost(cout));
      expect(devis.price_xof).toBe(devis.credits * CREDIT_VALUE_XOF);
    }
  });

  it('n’invente aucun taux de frais tant que SasPay n’est pas confirmé', () => {
    const devis = quoteFromCost(0.5);
    expect(devis.fee_source).toBe('unconfirmed');
    expect(devis.margin.after_fees).toBeNull();
    expect(devis.margin.fee_rate).toBeNull();
    expect(devis.scenario_label).toBe('hypothese_non_confirmee');
    expect(devis.scenarios.map((s) => s.fee_rate)).toEqual([...FEE_SCENARIOS]);
    // Chaque scénario reste sous la marge avant frais : c'est une hypothèse.
    for (const scenario of devis.scenarios) {
      expect(scenario.after_fees).toBeLessThan(devis.margin.before_fees);
    }
    const confirme = pricingFor(0.5, 10, 0.02);
    expect(confirme.fee_source).toBe('confirmed');
    expect(confirme.margin.fee_rate).toBe(0.02);
    expect(confirme.margin.after_fees).not.toBeNull();
  });

  it('montre que l’ancienne majoration ne garantit aucune marge', () => {
    const marges = GRILLE.map(margeAncienne);
    expect(Math.min(...marges)).toBeLessThan(0.4);
    expect(Math.max(...marges)).toBeGreaterThan(MARGIN_TARGET);
    // Aucune garantie : sur les gros coûts, l'ancienne formule descend sous 60 %.
    expect(margeAncienne(2.5)).toBeLessThan(0.4);
    expect(margeAncienne(5)).toBeLessThan(0.38);
  });

  it('donne des crédits différents, donc une bascule visible', () => {
    const ecarts = GRILLE.filter((cout) => creditsForCost(cout) !== calculateVideoCredits(cout, LEGACY_CONFIG));
    expect(ecarts.length).toBeGreaterThan(5);
    // Exemple mesuré : 2,50 USD → 25 crédits (ancien) contre 31 (nouveau, marge 50 %).
    expect(calculateVideoCredits(2.5, LEGACY_CONFIG)).toBe(25);
    expect(creditsForCost(2.5)).toBe(31);
  });

  it('refuse un coût invalide au lieu de deviner', () => {
    expect(() => creditsForCost(-1)).toThrow('COST_INVALID');
    expect(() => creditsForCost(Number.NaN)).toThrow('COST_INVALID');
    expect(() => pricingFor(0.5, -2)).toThrow('CREDITS_INVALID');
  });

  it('ne garde qu’une constante de marge dans les Edge Functions', () => {
    const racine = join(process.cwd(), 'supabase/functions');
    const trouves: string[] = [];
    const visiter = (dossier: string) => {
      for (const nom of readdirSync(dossier)) {
        const chemin = join(dossier, nom);
        if (statSync(chemin).isDirectory()) visiter(chemin);
        else if (nom.endsWith('.ts') && readFileSync(chemin, 'utf8').includes('margin_target: 0.5')) trouves.push(chemin);
      }
    };
    visiter(racine);
    expect(trouves.map((f) => f.replace(process.cwd() + '/', ''))).toEqual([
      'supabase/functions/studio-runtime/pricing.ts',
    ]);
  });

  it('marque l’ancienne fonction comme dépréciée sans la supprimer', () => {
    const source = readFileSync(join(process.cwd(), 'supabase/functions/reelora-video/index.ts'), 'utf8');
    expect(source).toContain('DÉPRÉCIÉ');
    expect(source).toContain('studio-runtime/pricing.ts');
    expect(source).toContain('export function calculateVideoCredits');
    // La bascule n'est pas faite : la fonction est encore utilisée en production.
    expect(source).toContain('creditsCost = calculateVideoCredits(');
  });

  it('garde les valeurs commerciales de référence', () => {
    expect(CREDIT_VALUE_XOF).toBe(100);
    expect(XOF_PER_USD).toBe(620);
    expect(MARGIN_TARGET).toBe(0.5);
  });
});
