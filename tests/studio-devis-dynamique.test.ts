import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { creditsForCost, pricingFor } from '../supabase/functions/studio-runtime/pricing';
import { normaliseQuoteParams, quoteParamsFingerprint } from '../supabase/functions/studio-runtime/quote-cache';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const migration = read('supabase/migrations/20261209120300_studio_dynamic_quote_cache.sql');
const handler = read('supabase/functions/studio-runtime/handler.ts');
const core = read('supabase/functions/studio-runtime/core.ts');

describe('devis dynamique — 10 moteur unique, un prix par configuration', () => {
  it('la formule est unique et vit dans une seule fonction SQL', () => {
    expect(migration).toContain('create or replace function ugc_private.studio_credits_for_cost');
    expect(migration).toContain('ceil((p_cost + 0.01) / 0.064516129)');
    expect(migration).toContain('greatest(1,');
    // Aucun second barème : la constante n'apparaît qu'une fois dans le calcul.
    expect(migration.split('0.064516129').length - 1).toBe(1);
  });

  it('les crédits du devis viennent du coût mesuré, pas de la configuration figée', () => {
    expect(migration).toContain('v_credits := ugc_private.studio_credits_for_cost(p_cost, c.billing)');
    expect(migration).toContain('p_revision, v_credits, p_cost');
    expect(migration).not.toMatch(/values\s*\(\s*p_user_id,\s*p_model_id,\s*p_params,\s*p_hash,\s*p_revision,\s*c\.credits/);
  });

  it('un devis modifié ne peut pas démarrer', () => {
    expect(migration).toContain('q.credits <> ugc_private.studio_credits_for_cost(q.estimated_usd, c.billing)');
  });

  it('un modèle gratuit ne facture que s’il est réellement à zéro', () => {
    expect(migration).toContain("if p_billing = 'free' then");
    expect(migration).toContain("if p_cost <> 0 then raise exception 'free_cost_invalid'; end if;");
    expect(migration).toContain('return 0;');
  });

  it('la formule JS et la formule SQL donnent le même nombre de crédits (majoration 100 %, marge 50 %)', () => {
    const cas: Array<[number, number]> = [
      [0.2, 3], [0.65, 9], [1.2, 15], [2.5, 31], [5, 62],
    ];
    for (const [cout, attendu] of cas) {
      expect(creditsForCost(cout)).toBe(attendu);
      // Vérification indépendante : coût × 620 / (1 − 0,5) / 100, arrondi supérieur.
      expect(Math.max(1, Math.ceil(cout * 620 / 0.5 / 100))).toBe(attendu);
    }
    expect(pricingFor(2.5, creditsForCost(2.5)).price_xof).toBe(3100);
  });

  it('la marge cible reste tenue sur un coût variable', () => {
    for (const cout of [0.0104, 0.06, 0.24, 0.65, 1.716, 5]) {
      const devis = pricingFor(cout, creditsForCost(cout));
      expect(devis.margin.before_fees).toBeGreaterThanOrEqual(0.5);
      expect(devis.margin.after_fees).toBeNull();
      expect(devis.scenario_label).toBe('hypothese_non_confirmee');
    }
  });
});

describe('devis dynamique — cache fournisseur borné', () => {
  it('le cache ne fixe aucun prix et expire', () => {
    expect(migration).toContain('create table if not exists saas_ugc.studio_quote_cache');
    expect(migration).toContain('expires_at > now()');
    expect(migration).toContain('least(greatest(coalesce(p_ttl_seconds, 300), 30), 900)');
    expect(migration).toContain("raise exception 'forbidden'");
  });

  it('la clé couvre le modèle, la fiche, la révision et les paramètres', () => {
    expect(migration).toContain('primary key (model_id, params_hash, spec_hash, config_revision)');
    expect(handler).toContain("rpc('studio_quote_cache_get'");
    expect(handler).toContain("rpc('studio_quote_cache_put'");
    expect(handler).toContain('body!.refresh===true');
  });

  it('une URL signée différente ne change pas la clé', async () => {
    const a = { video_url: 'https://x.supabase.co/storage/v1/object/sign/a.mp4?token=AAA', duration: 5 };
    const b = { duration: 5, video_url: 'https://x.supabase.co/storage/v1/object/sign/a.mp4?token=BBB' };
    expect(await quoteParamsFingerprint(a)).toBe(await quoteParamsFingerprint(b));
    expect(normaliseQuoteParams(a)).toEqual({
      duration: 5,
      video_url: 'https://x.supabase.co/storage/v1/object/sign/a.mp4',
    });
  });

  it('deux configurations différentes ont deux clés', async () => {
    const a = await quoteParamsFingerprint({ duration: 5, resolution: '720p' });
    const b = await quoteParamsFingerprint({ duration: 10, resolution: '720p' });
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('catalogue — aucun tarif fixe exposé', () => {
  it('aucun tarif fixe exposé et aucune génération gratuite', () => {
    expect(core).toContain('credits:null');
    expect(core).toContain("pricing_configured:c.billing==='metered'&&Number(c.max_cost_usd)>0");
    expect(core).toContain("const priced=c.billing==='metered' && Number(c.max_cost_usd)>0");
  });

  it('le prix affiché vient du devis, pas du modèle', () => {
    const ecran = read('src/studio/runtime/StudioRuntimeGeneration.tsx');
    expect(ecran).toContain('tarif au devis');
    expect(ecran).toContain('quote.pricing.price_xof');
    expect(read('src/studio/runtime/Library.tsx')).toContain('quote.pricing.price_xof');
  });
});
