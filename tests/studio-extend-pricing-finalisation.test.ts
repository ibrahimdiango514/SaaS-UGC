import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { creditsForCost, pricingFor } from '../supabase/functions/studio-runtime/pricing';
import { checkParamRules } from '../supabase/functions/studio-runtime/constraints';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const handler = read('supabase/functions/studio-runtime/handler.ts');
const constraints = read('supabase/functions/studio-runtime/constraints.ts');
const migration = read('supabase/migrations/20261217090000_studio_extension_source_constraints.sql');
const generation = read('src/studio/runtime/StudioRuntimeGeneration.tsx');
const library = read('src/studio/runtime/Library.tsx');

describe('finalisation commerciale — formule unique sur les coûts mesurés', () => {
  it('applique majoration 100 %, marge 50 %, 620 FCFA/USD et arrondi supérieur', () => {
    // Coûts mesurés auprès de MuAPI (estimate-cost) sur les bornes réelles.
    const cases: Array<[number, number]> = [
      [0.035, 1], [0.30, 4], [0.75, 10], [1.39, 18],
      [10, 124], [28.485, 354], [51, 633],
    ];
    for (const [cost, expected] of cases) {
      expect(creditsForCost(cost)).toBe(expected);
      expect(Math.ceil(cost * 620 * 2 / 100)).toBe(expected);
      expect(pricingFor(cost, expected).price_xof).toBe(expected * 100);
      expect(pricingFor(cost, expected).price_xof).toBeGreaterThanOrEqual(Math.ceil(cost * 620 * 2));
      expect(pricingFor(cost, expected).margin.before_fees).toBeGreaterThanOrEqual(0.5);
    }
  });

  it('les plafonds viennent des mesures et non d’un tarif fixe', () => {
    expect(handler).toContain('audit_quotes');
    expect(handler).toContain('Object.assign(sample.params,record(body.params))');
    expect(handler).not.toMatch(/cost_usd:\s*[0-9]+\.[0-9]+\s*[,}]/);
  });
});

describe('finalisation — combinaisons interdites côté serveur', () => {
  it('refuse les combinaisons déclarées par MuAPI', () => {
    expect(constraints).toContain("pixverse-v4.5-i2v");
    expect(constraints).toContain("pixverse-v4.5-t2v");
    expect(constraints).toContain("La durée de 8 s n’est pas prise en charge en 1080p.");
    expect(constraints).toContain('minimax-h3-max-reference-to-video');
    expect(constraints).toContain("La plage HDR n’est disponible qu’en 4K.");
    expect(constraints).toContain("Un brouillon doit être généré en 480p.");
    expect(constraints).toContain("Le mode max n’est disponible qu’en mode personnalisé.");
    expect(constraints).toContain("Le format JPEG ne prend pas en charge la transparence.");
    expect(handler).toContain("import { checkParamRules } from './constraints.ts'");
    expect(handler).toContain("checkParamRules(String(model.provider_model_id??''),preflight(params) as Json).ok)error('PARAMETER_INVALID')");
  });

  it('accepte les combinaisons valides et refuse les combinaisons interdites', () => {
    expect(checkParamRules('pixverse-v4.5-t2v', { duration: 8, resolution: '1080p' }).ok).toBe(false);
    expect(checkParamRules('pixverse-v4.5-t2v', { duration: 8, resolution: '720p' }).ok).toBe(true);
    expect(checkParamRules('pixverse-v4.5-t2v', { duration: 5, resolution: '1080p' }).ok).toBe(true);
    expect(checkParamRules('minimax-h3-max-turbo-text-to-video', { prompt_expansion_mode: 'quality', resolution: '480p' }).ok).toBe(false);
    expect(checkParamRules('minimax-h3-max-turbo-text-to-video', { prompt_expansion_mode: 'quality', resolution: '1080p' }).ok).toBe(true);
    expect(checkParamRules('minimax-h3-max-turbo-text-to-video', { prompt_expansion_mode: 'balanced', resolution: '768p' }).ok).toBe(true);
    expect(checkParamRules('happywan-prime-extend', { dynamic_range: 'hdr', resolution: '720p' }).ok).toBe(false);
    expect(checkParamRules('happywan-prime-extend', { dynamic_range: 'hdr', resolution: '4K' }).ok).toBe(true);
    expect(checkParamRules('happywan-prime-extend', { dynamic_range: 'sdr', resolution: '720p' }).ok).toBe(true);
    expect(checkParamRules('seedance-2.5-text-to-video', { draft: true, resolution: '720p' }).ok).toBe(false);
    expect(checkParamRules('seedance-2.5-text-to-video', { draft: true, resolution: '480p' }).ok).toBe(true);
    expect(checkParamRules('seedance-2.5-text-to-video', { draft: true }).ok).toBe(true);
    expect(checkParamRules('seedance-2.5-text-to-video', { draft_request_id: 'req-1', resolution: '720p' }).ok).toBe(false);
    expect(checkParamRules('seedance-2.5-text-to-video', { draft_request_id: 'req-1', resolution: '4k', draft: false }).ok).toBe(true);
    expect(checkParamRules('seedance-2.5-text-to-video', { draft_request_id: 'req-1', draft: true }).ok).toBe(false);
    expect(checkParamRules('suno-create-music', { max_mode: true, custom_mode: false }).ok).toBe(false);
    expect(checkParamRules('suno-create-music', { max_mode: true, custom_mode: true, model: 'V3_5' }).ok).toBe(false);
    expect(checkParamRules('suno-create-music', { max_mode: true, custom_mode: true, model: 'V6' }).ok).toBe(true);
    expect(checkParamRules('qwen2-1-text-to-image', { background: 'transparent', output_format: 'jpeg' }).ok).toBe(false);
    expect(checkParamRules('qwen2-1-text-to-image', { background: 'transparent', output_format: 'png' }).ok).toBe(true);
    expect(checkParamRules('gpt-image-2.5-flare-text-to-image', { aspect_ratio: 'auto', resolution: '2K' }).ok).toBe(false);
    expect(checkParamRules('gpt-image-2.5-flare-text-to-image', { aspect_ratio: '1:1', resolution: '4K' }).ok).toBe(false);
    expect(checkParamRules('gpt-image-2.5-flare-text-to-image', { aspect_ratio: '1:1', resolution: '2K' }).ok).toBe(true);
  });
});

describe('finalisation Extend — source, durée et options', () => {
  it('dérive les bornes de durée et les contraintes de source déclarées', () => {
    expect(migration).toContain('studio_extension_bounds');
    expect(migration).toContain('source_max_bytes');
    expect(migration).toContain('source_max_seconds');
    expect(migration).toContain('source_mime_types');
    expect(migration).toContain("raise exception 'source_too_large'");
    expect(migration).toContain("raise exception 'source_too_long'");
    expect(migration).toContain("raise exception 'source_duration_unknown'");
    expect(migration).toContain("raise exception 'source_format_unsupported'");
    expect(migration).toContain("q.params ? cap.duration_field");
    expect(migration).toContain("raise exception 'invalid_extension_seconds'");
  });

  it('valide la durée et transmet les options au devis Extend', () => {
    expect(handler).toContain('Number(prep.min_extension_seconds)||1');
    expect(handler).toContain('Number(prep.max_extension_seconds)||360');
    expect(handler).toContain('seconds<minSeconds||seconds>maxSeconds');
    expect(handler).toContain('schema:customerSchema(full.input_schema)');
    expect(library).toContain('extension-options');
    expect(library).toContain('min_extension_seconds');
    expect(library).toContain('max_extension_seconds');
    expect(library).toContain('quoteExpired');
    expect(library).toContain('quoteUsable');
    expect(library).toContain('Le coût a changé');
    expect(library).toContain('SOURCE_REASONS');
  });
});

describe('finalisation UI — devis et paramètres affichés', () => {
  it('affiche les paramètres sélectionnés et bloque sans devis valide', () => {
    expect(generation).toContain('quoteDetails');
    expect(generation).toContain('Durée vidéo');
    expect(generation).toContain('Résolution');
    expect(generation).toContain('quoteUsable');
    expect(generation).toContain('quote!.balance < quote!.credits');
    expect(generation).toContain('quoteExpired');
    expect(generation).toContain('quote.pricing.price_xof');
  });
});
