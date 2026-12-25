import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { creditsForCost, pricingFor, retailPriceXof } from '../supabase/functions/studio-runtime/pricing';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const sql = read('supabase/migrations/20261211180000_studio_commercial_catalog.sql');
const unlockSql = read('supabase/migrations/20261216130000_studio_pricing_markup_categories.sql');
const verifiedAdminSql = read('supabase/migrations/20261226090000_studio_catalog_verified_publication.sql');
const handler = read('supabase/functions/studio-runtime/handler.ts');
const shop = read('src/studio/shop/StudioShop.tsx');
const admin = read('src/pages/admin/CommercialCatalog.tsx');

describe('tarification — marge sur le prix de vente', () => {
  it('reproduit l’exemple validé : 500 FCFA de coût → 1 000 FCFA → 10 crédits (majoration 100 %)', () => {
    const costUsd = 500 / 620;
    expect(retailPriceXof(costUsd)).toBeCloseTo(1000, 2);
    expect(retailPriceXof(costUsd) / 500).toBeCloseTo(2, 3);
    expect(creditsForCost(costUsd)).toBe(10);
    const devis = pricingFor(costUsd, 10);
    expect(devis.margin.before_fees).toBeCloseTo(0.5, 3);
    expect(devis.cost_xof).toBeCloseTo(500, 2);
    expect(devis.margin_target).toBe(0.5);
  });

  it('le prix suit le coût fournisseur et ne facture jamais moins que la cible', () => {
    for (const cost of [0.02, 0.2, 0.65, 1.2, 2.5, 5]) {
      const credits = creditsForCost(cost);
      const devis = pricingFor(cost, credits);
      expect(devis.margin.before_fees).toBeGreaterThanOrEqual(0.5 - 0.0001);
      // Plafond : le prix payé ne dépasse jamais le prix cible d'un crédit.
      const cible = retailPriceXof(cost);
      expect(devis.price_xof).toBeGreaterThanOrEqual(cible - 0.001);
      expect(devis.price_xof - cible).toBeLessThan(100);
    }
  });

  it('un devis plus long ou plus lourd coûte plus de crédits', () => {
    expect(creditsForCost(0.2)).toBeLessThan(creditsForCost(0.4));
    expect(creditsForCost(0.4)).toBeLessThan(creditsForCost(0.8));
  });

  it('la marge et le taux sont configurables, jamais une constante figée', () => {
    const cost = 0.5;
    const base = creditsForCost(cost);
    expect(creditsForCost(cost, { margin_target: 0.3 })).toBeLessThan(base);
    expect(creditsForCost(cost, { margin_target: 0.8 })).toBeGreaterThan(base);
    expect(creditsForCost(cost, { usd_to_xof: 1000 })).toBeGreaterThan(base);
    expect(creditsForCost(cost, { credit_value_xof: 200 })).toBeLessThan(base);
  });

  it('un modèle gratuit ne facture aucun crédit', () => {
    expect(creditsForCost(0)).toBe(0);
  });

  it('un paramètre invalide est refusé', () => {
    expect(() => creditsForCost(-1)).toThrow();
    expect(() => creditsForCost(0.5, { margin_target: 1 })).toThrow();
  });
});

describe('catalogue commercial — séparation fournisseur / SORAHNEX', () => {
  it('les tables séparent catégories, sélection et historique', () => {
    expect(sql).toContain('create table if not exists saas_ugc.studio_commercial_categories');
    expect(sql).toContain('create table if not exists saas_ugc.studio_commercial_models');
    expect(sql).toContain('create table if not exists saas_ugc.studio_commercial_history');
    expect(sql).toContain('create table if not exists saas_ugc.studio_pricing_settings');
  });

  it('aucun modèle n’est publié à la migration', () => {
    expect(sql).toContain("'standard', 'draft'");
    expect(sql).not.toMatch(/values\s*\([^)]*'published'/i);
  });

  it('la publication exige la technique, le tarif ET une vérification réelle réussie', () => {
    // La dernière migration d'administration impose la vérification ; l'ancienne
    // définition sans ce contrôle est remplacée et ne doit plus faire foi.
    expect(verifiedAdminSql).toContain("raise exception 'model_not_verified'");
    expect(verifiedAdminSql).toContain("v_reason := 'model_not_verified'");
    expect(verifiedAdminSql).toContain("raise exception 'model_not_priced'");
    expect(verifiedAdminSql).toContain("raise exception 'model_not_configured'");
    expect(verifiedAdminSql).toContain('publishable');
    expect(verifiedAdminSql).toContain('v_can_publish := coalesce(p_publish, false) and coalesce(r.publishable, false)');
    expect(verifiedAdminSql).not.toContain("visibility = case when p_publish then 'published' else 'listed' end");
    expect(unlockSql).toContain('alter column margin_target set default 0.5000');
    expect(unlockSql).toContain("'image-to-3d'");
    expect(unlockSql).toContain("'text-to-3d'");
    expect(unlockSql).toContain("'llm'");
    expect(unlockSql).toContain("'lora'");
  });

  it('les modèles 3D sont classés dans image-to-3d et text-to-3d, pas dans la clé parapluie 3d', () => {
    expect(sql).toContain("when 'Image to 3D' then '3d'");
    expect(unlockSql).toContain("when p_model.category = 'Image to 3D' then 'image-to-3d'");
    expect(unlockSql).toContain("when p_model.category = 'Text to 3D' then 'text-to-3d'");
    expect(unlockSql).not.toMatch(/when p_model\.category = '(Image|Text) to 3D' then '3d'/);
  });

  it('le client ne lit que les modèles listés ou publiés', () => {
    expect(sql).toContain("where v.visibility in ('listed', 'published')");
    expect(sql).toContain('create or replace function public.studio_shop_published_ids');
  });

  it('le moteur filtre le catalogue client par la liste commerciale', () => {
    expect(handler).toContain("rpc('studio_shop_published_ids'");
    expect(handler).toContain('const visible=page.items.filter');
    expect(handler).toContain("if(!(await commercialIds(jwt)).has(String(body!.model_id)))error('MODEL_NOT_OPERATIONAL',409);");
  });

  it('les actions d’administration sont reliées à des RPC serveur', () => {
    for (const action of ['admin_catalog_list', 'admin_catalog_save', 'admin_catalog_bulk', 'admin_catalog_history', 'admin_pricing', 'admin_pricing_set']) {
      expect(handler).toContain(`action==='${action}'`);
    }
  });
});

describe('interface — aucun prix codé en dur', () => {
  it('la boutique lit le catalogue serveur et n’invente aucun montant', () => {
    expect(shop).toContain('studioShopCategories');
    expect(shop).toContain('studioShopModels');
    expect(shop).toContain('Dès ');
    expect(shop).not.toMatch(/\b\d+\s*(crédits?|FCFA)\b\s*(pour|par)/i);
    expect(shop).toContain("m.availability === 'soon'");
  });

  it('l’administration ne permet pas de saisir un prix fournisseur et bloque les modèles non vérifiés', () => {
    expect(admin).toContain('Publication réservée aux modèles réellement vérifiés');
    expect(admin).toContain('Modèle non vérifié : la publication pour la génération est bloquée.');
    expect(admin).toContain("m.verified ? 'Vérifié' : 'Non vérifié'");
    expect(admin).toContain('unverifiedSelected.length > 0');
    expect(admin).not.toContain('sans génération payante obligatoire');
    expect(admin).not.toContain('Test non requis');
    expect(admin).not.toMatch(/label=["'](Prix|Coût fournisseur)["']/i);
  });
});
