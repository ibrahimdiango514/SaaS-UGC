import { describe, expect, it } from 'vitest';
import type { MuApiModel, VideoCostEstimate } from '../src/lib/types';
import type { CreditSummary } from '../src/studio/catalog';
import {
  fusionnerParametres,
  modelesAdaptibles,
  parametresCurates,
  peutConfirmerVideo,
  resumeParametres,
} from '../src/businessgrow/videoWizard';

const modeleBase = (surcharge: Partial<MuApiModel>): MuApiModel => ({
  model_id: 'modele-test',
  display_name: 'Modèle Test',
  description: null,
  category: 't2v',
  input_fields: [],
  required_fields: [],
  param_schema: {},
  is_enabled: true,
  is_coming_soon: false,
  ...surcharge,
});

const modeleAvecParams = modeleBase({
  model_id: 'kling-test',
  display_name: 'Kling Test',
  input_fields: ['prompt', 'duration', 'aspect_ratio', 'seed', 'image_url'],
  param_schema: {
    duration: { type: 'select', label: 'Durée (s)', options: [5, 10], default: 5 },
    aspect_ratio: { type: 'select', options: ['9:16', '16:9'], default: '9:16' },
    seed: { type: 'number', default: 42 },
    image_url: { type: 'string' },
    prompt: { type: 'string' },
    secret_non_supporte: { type: 'select', options: ['a', 'b'] },
  },
});

describe('modelesAdaptibles', () => {
  it('ne garde que les modèles activés et pas « coming soon », triés par ordre catalogue', () => {
    const res = modelesAdaptibles([
      modeleBase({ model_id: 'b', display_name: 'B', sort_order: 2 }),
      modeleBase({ model_id: 'a', display_name: 'A', sort_order: 1 }),
      modeleBase({ model_id: 'off', is_enabled: false }),
      modeleBase({ model_id: 'bientot', is_coming_soon: true }),
    ]);
    expect(res.map((m) => m.model_id)).toEqual(['a', 'b']);
  });
});

describe('parametresCurates / fusionnerParametres', () => {
  it('ne présente que les choix éditoriaux réellement supportés du modèle', () => {
    const curates = parametresCurates(modeleAvecParams);
    expect(curates.map((c) => c.cle)).toEqual(['duration', 'aspect_ratio']);
    expect(curates[0]).toMatchObject({ libelle: 'Durée (s)', valeur: 5 });
    expect(curates[1].valeur).toBe('9:16');
  });

  it('fusionne défauts du modèle et choix, en gardant le type déclaré (nombre)', () => {
    const fusion = fusionnerParametres(modeleAvecParams, { duration: '10' });
    expect(fusion.duration).toBe(10);
    expect(fusion.aspect_ratio).toBe('9:16');
    expect(fusion.seed).toBe(42);
    expect(fusion.secret_non_supporte).toBeUndefined();
  });

  it('sans choix : les défauts du schéma, rien d’inventé', () => {
    const fusion = fusionnerParametres(modeleAvecParams, {});
    expect(fusion).toEqual({ duration: 5, aspect_ratio: '9:16', seed: 42 });
  });
});

describe('resumeParametres', () => {
  it('résume lisiblement et dit les défauts quand il n’y a RIEN à transmettre', () => {
    expect(resumeParametres({ duration: 10, aspect_ratio: '9:16' })).toBe('duration : 10 · aspect_ratio : 9:16');
    expect(resumeParametres({})).toBe('Paramètres par défaut du modèle');
  });
});

describe('peutConfirmerVideo — porte de confirmation explicite', () => {
  const estimate = (surcharge: Partial<VideoCostEstimate>): VideoCostEstimate => ({
    service_key: 'video-service',
    credits_cost: 120,
    service_active: true,
    model_id: 'kling-test',
    model_available: true,
    pricing_available: true,
    quote_id: 'devis-1',
    quote_expires_at: new Date(Date.now() + 600_000).toISOString(),
    ...surcharge,
  }) as VideoCostEstimate;
  const resumeBase: CreditSummary = {
    creditsCost: 120, balance: 500, remaining: 380, enough: true,
    exactQuote: true, quoteToConfirm: false, canReserve: true,
  };

  it('autorise seulement avec devis exact, solde suffisant, service actif, modèle disponible et case cochée', () => {
    expect(peutConfirmerVideo({ resume: resumeBase, estimate: estimate({}), confirme: true })).toBe(true);
    expect(peutConfirmerVideo({ resume: resumeBase, estimate: estimate({}), confirme: false })).toBe(false);
    expect(peutConfirmerVideo({ resume: { ...resumeBase, exactQuote: false }, estimate: estimate({}), confirme: true })).toBe(false);
    expect(peutConfirmerVideo({ resume: { ...resumeBase, enough: false }, estimate: estimate({}), confirme: true })).toBe(false);
    expect(peutConfirmerVideo({ resume: resumeBase, estimate: estimate({ service_active: false }), confirme: true })).toBe(false);
    expect(peutConfirmerVideo({ resume: resumeBase, estimate: estimate({ model_available: false }), confirme: true })).toBe(false);
    expect(peutConfirmerVideo({ resume: resumeBase, estimate: null, confirme: true })).toBe(false);
    expect(peutConfirmerVideo({ resume: { ...resumeBase, creditsCost: 0 }, estimate: estimate({ credits_cost: 0 }), confirme: true })).toBe(false);
  });
});
