/**
 * Crédits Studio à 60 % de marge : grille complète, packs sans remise, curseur
 * au même prix et administration des crédits par modèle (date + auteur).
 *
 * Tests statiques (lecture de source / CSV / migration) et unitaires sur les
 * fonctions pures : aucun appel réseau, aucun crédit consommé, aucune base lue.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  CREDIT_COST_USD, CUSTOM_RECHARGE, STUDIO_CREDIT_POLICY, STUDIO_PACKS,
  creditsForProviderCostUsd, creditsForXof, packsFromServer,
} from '../src/lib/studioCredits';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const GRILLE = 'preuves/grille-credits-modeles-marge50.csv';

describe('Grille à 50 % (majoration × 2) — coût par crédit', () => {
  it('applique plafond(coût USD × 620 × 2 ÷ 100), sans frais fixe', () => {
    expect(STUDIO_CREDIT_POLICY).toMatchObject({
      creditValueXof: 100, targetMarginPercent: 50, usdToXof: 620, processingCostUsd: 0,
    });
    expect(CREDIT_COST_USD).toBeCloseTo(0.080645161, 9);
    // 0,25 USD × 620 × 2 ÷ 100 = 3,1 → 4 crédits
    expect(creditsForProviderCostUsd(0.25)).toBe(4);
    // 0,50 USD × 620 × 2 ÷ 100 = 6,2 → 7 crédits
    expect(creditsForProviderCostUsd(0.5)).toBe(7);
    // 1,00 USD × 620 × 2 ÷ 100 = 12,4 → 13 crédits
    expect(creditsForProviderCostUsd(1)).toBe(13);
    // 2,50 USD × 620 × 2 ÷ 100 = 31 crédits
    expect(creditsForProviderCostUsd(2.5)).toBe(31);
    // 9,35 USD × 620 × 2 ÷ 100 = 115,94 → 116 crédits
    expect(creditsForProviderCostUsd(9.35)).toBe(116);
  });

  it('ne rend jamais 0 crédit et laisse « Prix non publié » sans prix', () => {
    expect(creditsForProviderCostUsd(0)).toBe(1);
    expect(creditsForProviderCostUsd('0.0160')).toBe(1);
    for (const valeur of [null, undefined, '', 'non publié', Number.NaN, -1]) {
      expect(creditsForProviderCostUsd(valeur as never)).toBeNull();
    }
  });
});

describe('Packs sans remise et curseur au même prix', () => {
  it('trois packs : 5 000 = 50, 15 000 = 150, 35 000 = 350 crédits', () => {
    expect(STUDIO_PACKS.map((pack) => [pack.price_xof, pack.credits])).toEqual([
      [5000, 50], [15000, 150], [35000, 350],
    ]);
    for (const pack of STUDIO_PACKS) {
      expect(pack.price_xof / pack.credits).toBe(100);
      expect(creditsForXof(pack.price_xof)).toBe(pack.credits);
    }
  });

  it('le curseur démarre à 5 000 FCFA (50 crédits) et affiche les mêmes crédits que la grille', () => {
    expect(CUSTOM_RECHARGE.minXof).toBe(5000);
    expect(creditsForXof(CUSTOM_RECHARGE.minXof)).toBe(50);
    for (const pack of STUDIO_PACKS) {
      // Un même montant doit donner exactement les crédits du pack correspondant.
      expect(creditsForXof(pack.price_xof)).toBe(pack.credits);
      expect(creditsForXof(pack.price_xof)).toBe(Math.floor(pack.price_xof / 100));
    }
    // Aucun prix par crédit différent entre deux packs ni avec le curseur.
    const units = new Set(STUDIO_PACKS.map((pack) => pack.price_xof / pack.credits));
    expect(units.size).toBe(1);
    expect([...units]).toEqual([100]);
  });

  it('conserve la clé serveur mais refuse une grille serveur en remise', () => {
    const aligned = packsFromServer([
      { pack_key: 'creator', price_xof: 5000, credits: 50 },
      { pack_key: 'pro_creator', price_xof: 15000, credits: 150 },
    ]);
    expect(aligned[0]).toMatchObject({ serverKey: 'creator', serverCredits: 50 });
    expect(aligned[0].pack.credits).toBe(50);

    const discounted = packsFromServer([{ pack_key: 'creator', price_xof: 5000, credits: 27 }]);
    // La page compare les crédits serveur aux crédits de la politique (50).
    expect(discounted[0].serverCredits).toBe(27);
    expect(discounted[0].pack.credits).toBe(50);
    expect(discounted[0].serverCredits).not.toBe(discounted[0].pack.credits);
  });
});

describe('Fichier de grille complet', () => {
  const lignes = read(GRILLE).split(/\r?\n/).filter((ligne) => ligne.trim() !== '');
  const entete = lignes[0].split(',');
  const rangees = lignes.slice(1).map((ligne) => {
    const cells = ligne.split(',');
    return {
      modele: cells[0], categorie: cells[1], prix: cells[2], publie: cells[3],
      coutParCredit: cells[4], credits: cells[5], marge: cells[6], valeur: cells[7],
    };
  });

  it('contient les 878 modèles, sans doublon', () => {
    expect(entete.slice(0, 7)).toEqual([
      'modele', 'categorie', 'prix_usd', 'prix_publie', 'cout_par_credit_usd', 'credits', 'marge_cible_pct',
    ]);
    expect(rangees).toHaveLength(878);
    expect(new Set(rangees.map((row) => row.modele)).size).toBe(878);
  });

  it('recalcule chaque crédit publié avec la formule à 50 %', () => {
    for (const row of rangees) {
      expect(row.marge).toBe('50');
      expect(row.valeur).toBe('100');
      if (row.publie === 'non') {
        expect(row.prix).toBe('');
        expect(row.credits).toBe('');
        continue;
      }
      expect(row.publie).toBe('oui');
      expect(Number(row.coutParCredit)).toBeCloseTo(CREDIT_COST_USD, 9);
      expect(Number(row.credits)).toBe(creditsForProviderCostUsd(Number(row.prix)));
      expect(Number(row.credits)).toBeGreaterThanOrEqual(1);
    }
  });

  it('laisse sept modèles « Prix non publié » sans aucun crédit', () => {
    const sansPrix = rangees.filter((row) => row.publie === 'non');
    expect(sansPrix).toHaveLength(7);
    expect(rangees.filter((row) => row.publie === 'oui')).toHaveLength(871);
  });
});

describe('Migration : marge, packs et administration datée', () => {
  const sql = read('supabase/migrations/20261203120000_studio_credits_marge60.sql');

  it('enregistre la grille demandée et refuse toute remise', () => {
    expect(sql).toContain("'target_margin_percent', 60");
    expect(sql).toContain("'credits', 50");
    expect(sql).toContain("'credits', 150");
    expect(sql).toContain("'credits', 350");
    expect(sql).toContain('pack_ladder_must_be_flat');
    expect(sql).toContain('(1 - margin / 100)');
  });

  it('la migration finale fixe ×2 (marge 50 %), 100 FCFA le crédit et interdit le gratuit', () => {
    const finalSql = read('supabase/migrations/20261222120000_studio_credits_50_single_library.sql');
    expect(finalSql).toContain('margin_target = 0.5000');
    expect(finalSql).toContain("'target_margin_percent', 50");
    expect(finalSql).toContain("'processing_cost_usd', 0");
    expect(finalSql).toContain("'credits', 50");
    expect(finalSql).toContain("'credits', 150");
    expect(finalSql).toContain("'credits', 350");
    expect(finalSql).toContain("billing = 'free'");
    expect(finalSql).toContain("raise exception 'cost_invalid'");
    expect(finalSql).toContain('studio_publish_ready_selection');
    expect(finalSql).not.toMatch(/(from|into|update|references)\s+saas_business/);
  });

  it('refuse un crédit sans prix publié et journalise date et auteur', () => {
    expect(sql).toContain("raise exception 'price_unpublished'");
    expect(sql).toContain('actor_email');
    expect(sql).toContain('studio_model_credit_changes');
    expect(sql).toContain("'set_studio_model_credits'");
    expect(sql).toContain("'changed_at', v_at");
  });

  it('reste dans le Studio et ne touche ni Grow ni studio_enabled', () => {
    expect(sql).not.toMatch(/(from|into|update|references)\s+saas_business/);
    expect(sql).not.toMatch(/studio_enabled\s*=\s*true/);
    expect(sql).toContain('revoke all on saas_ugc.studio_model_credit_changes');
  });
});

describe('Écrans : packs, curseur et administration', () => {
  const pricing = read('src/pages/StudioPricing.tsx');
  const admin = read('src/pages/admin/StudioModelCredits.tsx');
  const adminPage = read('src/pages/Admin.tsx');

  it('affiche le curseur en direct, au même prix que la grille', () => {
    expect(pricing).toContain('data-testid="curseur-credits"');
    expect(pricing).toContain('creditsForXof(customAmount, creditValue)');
    expect(pricing).toContain('packsFromServer(grid.packs)');
    expect(pricing).toContain('même prix que le curseur, aucune remise');
    expect(pricing).not.toContain('% de moins');
  });

  it('dit clairement que le paiement n’est pas branché et bloque une grille en remise', () => {
    expect(pricing).toContain('Paiement non branché : aucun encaissement possible');
    expect(pricing).toContain('Grille serveur non alignée');
    expect(pricing).toContain('disabled={!pack.purchasable}');
    expect(pricing).toContain('disabled={!serverAligned}');
  });

  it('administre les crédits par modèle avec « Prix non publié » et l’auteur', () => {
    expect(adminPage).toContain('<StudioModelCredits />');
    expect(admin).toContain('setStudioAdminModelCredits');
    expect(admin).toContain('disabled={!model.price_published}');
    expect(admin).toContain('Prix non publié');
    expect(admin).toContain('model.last_change.actor_email');
    expect(admin).toContain('formatDate(model.last_change.at, true)');
  });
});
