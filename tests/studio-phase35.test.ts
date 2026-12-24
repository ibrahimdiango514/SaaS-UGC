/**
 * Phase 3.5 — préparation du lot pilote réel.
 *
 * Tests HORS LIGNE uniquement : aucun appel Supabase, aucun appel MuAPI, aucune
 * génération, aucun débit. Ils vérifient la cohérence statique des livrables,
 * des schémas, des devis attendus, des plans de mesure et de validation.
 * Aucun résultat de ces tests ne constitue une validation fournisseur.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { creditsForCost, DEFAULT_SETTINGS } from '../supabase/functions/studio-runtime/pricing';
import { validateMuapiInput } from '../supabase/functions/universal-catalog/schema';
import { checkParamRules } from '../supabase/functions/studio-runtime/constraints';
import type { CatalogueFile, CatalogueModel, SelectionFile } from '../src/studio/catalogue/types';
import type { Json } from '../supabase/functions/studio-runtime/core';

const root = resolve(__dirname, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const json = (path: string) => JSON.parse(read(path));

const catalogue = json('public/catalogue/sorahnex-studio.json') as CatalogueFile;
const selection = json('public/catalogue/sorahnex-studio-selection.json') as SelectionFile;
const fiches = new Map<string, CatalogueModel>(
  [...catalogue.models, ...(selection.catalogue_complements ?? [])].map((model) => [model.id, model]),
);
const taxonomy = json('src/studio/catalogue/taxonomy.json') as Array<{ id: string }>;

const lot = json('livrables/pilote-3.5/lot-pilote.json') as any;
const docs = read('docs/PILOTE-PHASE-3.5.md');

function parseCsv(path: string): Array<Record<string, string>> {
  const lines = read(path).trim().split(/\r?\n/);
  const headerCells: string[] = [];
  let current = '';
  let quoted = false;
  for (const char of lines[0]) {
    if (char === '"') quoted = !quoted;
    else if (char === ',' && !quoted) { headerCells.push(current); current = ''; }
    else current += char;
  }
  headerCells.push(current);
  return lines.slice(1).map((line) => {
    const cells: string[] = [];
    current = '';
    quoted = false;
    for (let index = 0; index < line.length; index += 1) {
      const char = line[index];
      if (quoted && char === '"' && line[index + 1] === '"') { current += '"'; index += 1; }
      else if (char === '"') quoted = !quoted;
      else if (char === ',' && !quoted) { cells.push(current); current = ''; }
      else current += char;
    }
    cells.push(current);
    return Object.fromEntries(headerCells.map((key, index) => [key, cells[index] ?? '']));
  });
}

const muapi = new Map(parseCsv('preuves/muapi-modeles-prix-usd.csv').map((row) => [row.modele, row]));
const grille = new Map(parseCsv('preuves/grille-credits-modeles-marge50.csv').map((row) => [row.modele, row]));
const devis = parseCsv('preuves/devis-complets-863-modeles.csv');
const devisByModel = new Map<string, Array<Record<string, string>>>();
for (const row of devis) devisByModel.set(row.modele, [...(devisByModel.get(row.modele) ?? []), row]);
const matriceParams = parseCsv('livrables/pilote-3.5/matrice-parametres.csv');
const matriceExtend = parseCsv('livrables/pilote-3.5/matrice-extend.csv');
const coutsManquants = parseCsv('livrables/pilote-3.5/couts-manquants.csv');
const planMesure = parseCsv('livrables/pilote-3.5/plan-mesure-couts.csv');
const rapport = parseCsv('livrables/pilote-3.5/rapport-resultats-attendu.csv');

const SIX_SANS_INSTANTANE = [
  'nano-banana-3', 'nano-banana-3-edit', 'happywan-prime-spicy-text-to-video',
  'happywan-prime-reference-to-video', 'kimi-k3-1-pro-abliterated', 'happywan-prime-extend',
].sort();
const VIDEO_SANS_DEVIS = [
  'happywan-prime-spicy-text-to-video', 'happywan-prime-reference-to-video', 'happywan-prime-extend',
].sort();
const EXTEND_SELECTIONNES = [
  'flux-3-video-extend', 'seedance-2.5-intl-video-extend', 'seedance-2.5-video-extend',
  'pixverse-v6-extend', 'wan2.2-spicy-video-extend', 'seedance-2.5-flash-video-extend',
  'ltx-2.3-video-extend', 'happywan-prime-extend', 'seedance-v1.5-pro-video-extend',
].sort();

/** Schéma runtime minimal reproduit depuis la fiche statique (mêmes champs, mêmes bornes). */
function schemaOf(fiche: CatalogueModel): Json {
  const properties: Json = {};
  for (const param of fiche.params) {
    if (param.type === 'enum') {
      const values = param.options ?? [];
      const numeric = values.length > 0 && values.every((value) => typeof value === 'number');
      properties[param.key] = {
        type: numeric ? 'integer' : 'string',
        enum: values,
        ...(param.default !== undefined ? { default: param.default } : {}),
      };
    } else if (param.type === 'int' || param.type === 'number') {
      properties[param.key] = {
        type: param.type === 'int' ? 'integer' : 'number',
        ...(param.min !== undefined ? { minimum: param.min } : {}),
        ...(param.max !== undefined ? { maximum: param.max } : {}),
        ...(param.step !== undefined ? { step: param.step } : {}),
        ...(param.default !== undefined ? { default: param.default } : {}),
      };
    } else if (param.type === 'boolean') {
      properties[param.key] = { type: 'boolean', ...(param.default !== undefined ? { default: param.default } : {}) };
    } else if (param.type === 'array') {
      properties[param.key] = { type: 'array', items: { type: 'string' } };
    } else {
      properties[param.key] = { type: 'string', ...(param.default !== undefined ? { default: param.default } : {}) };
    }
  }
  return {
    schemas: {
      input_data: {
        type: 'object',
        endpoint_url: fiche.id,
        required: fiche.required.filter((key) => Object.hasOwn(properties, key)),
        properties,
      },
    },
  };
}

function verifierConfig(fiche: CatalogueModel, config: Json): void {
  const schema = schemaOf(fiche);
  expect(validateMuapiInput(schema, config), `${fiche.id}: schéma`).toMatchObject({ ok: true });
  expect(checkParamRules(fiche.id, config), `${fiche.id}: règles de paramètres`).toEqual({ ok: true });
  for (const key of fiche.required) expect(config, `${fiche.id}: requis ${key}`).toHaveProperty(key);
  if (fiche.duration && typeof config.duration === 'number') {
    if (fiche.duration.kind === 'select') expect(fiche.duration.options ?? []).toContain(config.duration);
    if (fiche.duration.kind === 'range') {
      expect(config.duration).toBeGreaterThanOrEqual(fiche.duration.min ?? 0);
      expect(config.duration).toBeLessThanOrEqual(fiche.duration.max ?? 0);
    }
  }
}

describe('Phase 3.5 — lot pilote', () => {
  it('couvre 15 modèles et les 14 catégories, sans aucun modèle déclaré vérifié', () => {
    expect(lot.phase).toBe('3.5');
    expect(lot.base_commit).toBe('a8cd0ac');
    expect(lot.statut).toBe('prepare_non_verifie');
    expect(lot.modeles).toHaveLength(15);
    expect(new Set(lot.modeles.map((model: any) => model.id)).size).toBe(15);
    expect([...lot.couverture.categories_couvertes].sort()).toEqual(taxonomy.map((entry) => entry.id).sort());
    expect(lot.couverture.categories_couvertes).toHaveLength(14);
    expect(lot.couverture.extend_dans_le_lot).toEqual(['flux-3-video-extend']);

    for (const model of lot.modeles) {
      const fiche = fiches.get(model.id);
      const pick = selection.models.find((entry) => entry.id === model.id);
      expect(fiche, model.id).toBeDefined();
      expect(pick, model.id).toBeDefined();
      expect(pick!.category).toBe(model.categorie);
      expect(model.identifiant_valide).toBe(true);
      expect(model.id).toMatch(/^[A-Za-z0-9._~-]{1,160}$/);
      expect(model.endpoint_estime).toBe(`/api/v1/models/${model.id}/estimate-cost`);
      expect(fiche!.required.every((key) => fiche!.params.some((param) => param.key === key))).toBe(true);
      expect(model.sortie_fiche.length, model.id).toBeGreaterThan(0);
      expect(model.verification).toEqual({
        statut: 'non_verifie', preuve_reelle: false,
        verification_requise: 'validation administrateur payante + sortie réelle',
      });
      expect(muapi.has(model.id), model.id).toBe(true);
      expect(grille.has(model.id), model.id).toBe(true);
      expect(model.grille_credits_indicative).toBe(creditsForCost(Number(muapi.get(model.id)!.prix_usd), DEFAULT_SETTINGS));
      expect(Number(grille.get(model.id)!.credits)).toBe(model.grille_credits_indicative);
      expect(model.devis_attendu).not.toBeNull();
      expect(model.devis_attendu.credits_min).toBe(creditsForCost(model.devis_attendu.cout_min_usd, DEFAULT_SETTINGS));
      expect(model.devis_attendu.credits_max).toBe(creditsForCost(model.devis_attendu.cout_max_usd, DEFAULT_SETTINGS));
      expect(model.alerte_ecart === null || typeof model.alerte_ecart === 'string').toBe(true);
    }

    const six = selection.models.filter((pick) => !muapi.has(pick.id)).map((pick) => pick.id).sort();
    expect(six).toEqual(SIX_SANS_INSTANTANE);
    for (const id of SIX_SANS_INSTANTANE) expect(lot.modeles.some((model: any) => model.id === id)).toBe(false);
  });

  it('calcule les totaux attendus et signale les écarts entre grille publique et devis', () => {
    const totalMin = lot.modeles.reduce((sum: number, model: any) => sum + model.devis_attendu.credits_min, 0);
    const totalMax = lot.modeles.reduce((sum: number, model: any) => sum + model.devis_attendu.credits_max, 0);
    const coutMin = Math.round(lot.modeles.reduce((sum: number, model: any) => sum + model.devis_attendu.cout_min_usd, 0) * 1e5) / 1e5;
    const coutMax = Math.round(lot.modeles.reduce((sum: number, model: any) => sum + model.devis_attendu.cout_max_usd, 0) * 1e5) / 1e5;
    expect(lot.totaux_attendus).toMatchObject({
      credits_min: totalMin, credits_max: totalMax, cout_usd_min: coutMin, cout_usd_max: coutMax,
    });
    expect([totalMin, totalMax]).toEqual([80, 82]);
    expect(coutMin).toBeCloseTo(5.77914, 5);
    expect(coutMax).toBeCloseTo(5.97914, 5);

    const parId = new Map<string, any>(lot.modeles.map((model: any) => [model.id, model]));
    for (const id of [
      'pixverse-v5.5-i2v', 'ltx-2-19b-lipsync', 'runway-aleph-v2v', 'flux-3-video-extend',
      'flux-1-dev-style-lora-trainer',
    ]) {
      expect(parId.get(id).alerte_ecart, id).toContain('Écart d’instantané');
    }
    expect(parId.get('flux-1-dev-style-lora-trainer').grille_credits_indicative).toBe(4);
    expect(parId.get('flux-1-dev-style-lora-trainer').devis_attendu.credits_min).toBe(31);
    expect(parId.get('flux-3-video-extend').grille_credits_indicative).toBe(4);
    expect(parId.get('flux-3-video-extend').devis_attendu.credits_min).toBe(16);
    expect(parId.get('pixverse-v5.5-i2v').devis_attendu.credits_min).toBe(4);
    expect(parId.get('runway-aleph-v2v').devis_attendu.credits_min).toBe(12);
  });

  it('valide les configurations et la matrice des paramètres et durées', () => {
    expect(matriceParams).toHaveLength(15);
    expect(matriceParams.map((row) => row.model_id)).toEqual(lot.modeles.map((model: any) => model.id));
    for (const model of lot.modeles) {
      const fiche = fiches.get(model.id)!;
      const row = matriceParams.find((entry) => entry.model_id === model.id)!;
      expect(row, model.id).toBeDefined();
      expect(JSON.parse(row.config_test_json)).toEqual(model.config_test);
      verifierConfig(fiche, model.config_test);
      for (const param of fiche.params) {
        expect(row.parametres_detail, `${model.id}: ${param.key}`).toContain(`${param.key}:${param.type}`);
      }
      expect(row.parametres_requis.split(';').filter(Boolean).sort()).toEqual([...fiche.required].sort());
      expect(row.sortie_fiche).toBe(model.sortie_fiche.join(';'));
      expect(Number(row.credits_attendus_min)).toBe(model.devis_attendu.credits_min);
      expect(Number(row.credits_attendus_max)).toBe(model.devis_attendu.credits_max);
      if (fiche.duration?.kind === 'range') {
        expect(Number(row.duree_min_s)).toBe(fiche.duration.min);
        expect(Number(row.duree_max_s)).toBe(fiche.duration.max);
      }
      if (fiche.duration?.kind === 'select') {
        expect(row.duree_options.split(';').map(Number)).toEqual(fiche.duration.options);
      }
    }
    const flux = lot.modeles.find((model: any) => model.id === 'flux-3-video-extend');
    expect(flux.duree).toMatchObject({ type: 'plage', min_s: '5', max_s: '20', defaut_s: '5' });
    expect(flux.contraintes).toContain('source vidéo < 50 Mo');
    expect(flux.contraintes).toContain('source vidéo < 15 s');
    const gpt = lot.modeles.find((model: any) => model.id === 'gpt-image-2.6-flare-text-to-image');
    expect(gpt.contraintes).toContain('aspect_ratio=auto');
  });
});

describe('Phase 3.5 — coûts manquants et corrections', () => {
  it('liste les six modèles sans instantané et les trois vidéos sans devis complet', () => {
    expect(coutsManquants.map((row) => row.model_id).sort()).toEqual(SIX_SANS_INSTANTANE);
    for (const row of coutsManquants) {
      expect(row.prix_public_csv, row.model_id).toBe('non publié');
      expect(row.grille_credits, row.model_id).toBe('');
      expect(row.devis_lignes, row.model_id).toBe('0');
      expect(row.correction_preparee.length, row.model_id).toBeGreaterThan(20);
      expect(Number(row.configurations_plan), row.model_id).toBeGreaterThanOrEqual(3);
      expect(['a_mesurer', 'partiel_a_completer']).toContain(row.statut_mesure);
    }
    const video = coutsManquants.filter((row) => row.devis_video_complet === 'non').map((row) => row.model_id).sort();
    expect(video).toEqual(VIDEO_SANS_DEVIS);
    expect(lot.devis_video_incomplets.map((entry: any) => entry.model_id).sort()).toEqual(VIDEO_SANS_DEVIS);

    const happywan = coutsManquants.find((row) => row.model_id === 'happywan-prime-extend')!;
    expect(happywan.manque).toContain('devis vidéo incomplet');
    expect(happywan.mesure_existante_usd).toContain('0.375');
    expect(happywan.mesure_existante_usd).toContain('13.5');
    expect(happywan.source_mesure_existante).toContain('20261216150400_studio_extend_measured_caps.sql');
    for (const id of SIX_SANS_INSTANTANE.filter((value) => value !== 'happywan-prime-extend')) {
      expect(coutsManquants.find((row) => row.model_id === id)!.mesure_existante_usd).toBe('aucune');
    }
    for (const id of ['nano-banana-3', 'nano-banana-3-edit']) {
      expect(coutsManquants.find((row) => row.model_id === id)!.sortie_statique).toBe('VIDE');
    }
  });

  it('prépare un plan de mesure valide pour chaque configuration manquante', () => {
    expect(planMesure).toHaveLength(33);
    expect(lot.plan_mesure_couts).toHaveLength(33);
    const parModele = new Map<string, Array<Record<string, string>>>();
    for (const row of planMesure) parModele.set(row.model_id, [...(parModele.get(row.model_id) ?? []), row]);
    expect([...parModele.keys()].sort()).toEqual(SIX_SANS_INSTANTANE);
    for (const [modelId, rows] of parModele) {
      expect(rows.length, modelId).toBeGreaterThanOrEqual(3);
      const fiche = fiches.get(modelId)!;
      for (const row of rows) {
        const config = JSON.parse(row.configuration_json);
        verifierConfig(fiche, config);
        expect(row.action_attendue).toContain('estimate-cost uniquement');
        expect(row.action_attendue).toContain('aucune génération');
        expect(row.configuration_id.length).toBeGreaterThan(0);
      }
      if (VIDEO_SANS_DEVIS.includes(modelId)) {
        expect(rows.some((row) => row.type_manque.includes('devis_video_incomplet'))).toBe(true);
        expect(rows.some((row) => /duration/.test(row.configuration_json))).toBe(true);
      }
    }
    const happywanExtend = planMesure.filter((row) => row.model_id === 'happywan-prime-extend');
    expect(happywanExtend.some((row) => JSON.parse(row.configuration_json).dynamic_range === 'hdr')).toBe(true);
    for (const row of happywanExtend) {
      const config = JSON.parse(row.configuration_json);
      if (config.dynamic_range === 'hdr') expect(config.resolution).toBe('4K');
    }
    expect(planMesure.some((row) => row.configuration_id === '8k-16x9' && row.model_id === 'nano-banana-3')).toBe(true);
    expect(planMesure.some((row) => row.configuration_json.includes('max_tokens'))).toBe(true);
    expect(planMesure.some((row) => row.configuration_json.includes('"audio":false'))).toBe(true);
  });
});

describe('Phase 3.5 — Extend compatible avec la vidéo source', () => {
  it('vérifie les 9 preuves de continuation et les contraintes de source', () => {
    expect(matriceExtend).toHaveLength(9);
    expect(matriceExtend.map((row) => row.model_id).sort()).toEqual(EXTEND_SELECTIONNES);
    const sql = read('livrables/N-extension-capabilities-2026-12-09.sql');
    for (const row of matriceExtend) {
      expect(sql, row.model_id).toContain(`('${row.model_id}', 'continuation'`);
      expect(row.extension_kind).toBe('continuation');
      expect(row.video_fields).toBe('video_url');
      expect(row.prompt_field).toBe('prompt');
      expect(row.duration_field).toBe('duration');
      expect(row.compatible_source_pilote).toBe('oui');
      expect(Number(row.duree_min_s)).toBeLessThanOrEqual(5);
      expect(Number(row.duree_max_s)).toBeGreaterThanOrEqual(5);
      expect(row.prix_public_usd.length, row.model_id).toBeGreaterThan(0);
    }
    const flux = matriceExtend.find((row) => row.model_id === 'flux-3-video-extend')!;
    expect(flux.jeu_pilote).toBe('oui');
    expect(flux.source_max_mo).toBe('50');
    expect(flux.source_max_s).toBe('15');
    expect(flux.source_mimes).toBe('');
    expect(flux.conditions_pilote).toContain('taille réelle < 50 Mo à confirmer');
    expect(matriceExtend.filter((row) => row.jeu_pilote === 'oui')).toHaveLength(1);

    const happywan = matriceExtend.find((row) => row.model_id === 'happywan-prime-extend')!;
    expect(happywan.source_mimes).toContain('video/mp4');
    expect(happywan.source_mimes).toContain('video/quicktime');
    expect(happywan.prix_public_usd).toBe('non publié');
    expect(happywan.devis_lignes).toBe('0');
    expect(happywan.mesure_existante_usd).toContain('0.375');

    const ltx = matriceExtend.find((row) => row.model_id === 'ltx-2.3-video-extend')!;
    expect(ltx.sortie_statique).toBe('VIDE');
    expect(ltx.note).toContain('Sortie statique vide');
    expect(lot.hypothese_source_video).toMatchObject({
      modele: 'seedance-pro-t2v-fast', duree_s: 5, resolution: '480p', limite_flux3_octets: 52428800, limite_flux3_duree_s: 15,
    });
  });
});

describe('Phase 3.5 — procédure, documentation et absence de secrets', () => {
  it('exécute les scripts hors ligne sans réseau et sans dépense', () => {
    const verif = execFileSync(process.execPath, ['scripts/pilote-3.5.mjs', '--verifier'], { cwd: root, encoding: 'utf8' });
    expect(verif).toContain('livrable(s) vérifié(s)');
    const mesure = execFileSync(process.execPath, ['scripts/pilote-3.5-mesure.mjs', '--plan'], { cwd: root, encoding: 'utf8' });
    expect(mesure).toContain('Mode HORS LIGNE');
    expect(mesure).toContain('33 configuration(s) prévue(s) pour 6 modèle(s)');
    expect(mesure).not.toContain('MUAPI_API_KEY');
    const admin = execFileSync(process.execPath, ['scripts/pilote-3.5-admin.mjs', '--plan'], { cwd: root, encoding: 'utf8' });
    expect(admin).toContain('Total attendu : 80–82 crédits');
    expect(admin).toContain('--confirmer-depense');
    expect(admin).toContain('SORAHNEX_ADMIN_JWT');
    const sourceMesure = read('scripts/pilote-3.5-mesure.mjs');
    expect(sourceMesure).toContain("if (!flag('--confirmer-mesure'))");
    expect(sourceMesure).not.toContain('MUAPI_API_KEY');
    expect(sourceMesure).not.toContain('process.env');
    const sourceAdmin = read('scripts/pilote-3.5-admin.mjs');
    expect(sourceAdmin).toContain("if (!flag('--confirmer-estimation'))");
    expect(sourceAdmin).toContain("if (!flag('--confirmer-depense'))");
    expect(sourceAdmin).not.toContain('process.env.MUAPI_API_KEY');
    expect(sourceAdmin).not.toContain('MUAPI_API_KEY ??');
  });

  it('documente le lot, les paramètres, les coûts manquants, les prérequis et les commandes', () => {
    for (const extrait of [
      '15 modèles', '14 catégories', '80 à 82 crédits', 'Aucun déploiement', 'Aucune migration appliquée',
      'Aucune génération fournisseur payante', 'Aucun débit de crédits', 'Aucune fusion',
      'matrice-parametres.csv', 'plan-mesure-couts.csv', 'lot-pilote.json', 'rapport-resultats-attendu.csv',
      'scripts/pilote-3.5-mesure.mjs', 'scripts/pilote-3.5-admin.mjs',
      'prevol-pilote-20261210.mjs', 'studio-runtime-validation.mjs', 'verify-authenticated.mjs',
      'MUAPI_API_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'SORAHNEX_USER_JWT', 'SORAHNEX_ADMIN_JWT',
      'SORAHNEX_TEST_EMAIL', 'SORAHNEX_TEST_PASSWORD', 'VITE_SUPABASE_URL',
      'validation administrateur', 'estimate-cost', 'PAID_VALIDATION_PENDING', 'verified_at',
      'Aucun appel réseau', 'non vérifié',
    ]) {
      expect(docs, extrait).toContain(extrait);
    }
    for (const id of [...SIX_SANS_INSTANTANE, ...EXTEND_SELECTIONNES]) expect(docs, id).toContain(id);
    expect(docs).not.toMatch(/sb_secret_|-----BEGIN [A-Z ]*PRIVATE KEY-----/);
    expect(docs).not.toContain('MUAPI_API_KEY=');
  });

  it('ne contient aucune signature de secret dans les livrables et scripts de phase', () => {
    const motifs = [
      /\bAIza[0-9A-Za-z_-]{30,}/,
      /\bsk-[A-Za-z0-9]{20,}/,
      /\bsk-or-v1-[A-Za-z0-9]{16,}/,
      /\bgsk_[A-Za-z0-9]{20,}/,
      /\bxai-[A-Za-z0-9]{20,}/,
      /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\./,
      /\bsb_secret_[A-Za-z0-9_-]{10,}/,
      /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/,
      /\bsb_publishable_[A-Za-z0-9_-]{10,}/,
    ];
    const fichiers = [
      'docs/PILOTE-PHASE-3.5.md',
      'scripts/pilote-3.5.mjs', 'scripts/pilote-3.5-mesure.mjs', 'scripts/pilote-3.5-admin.mjs',
      ...readdirSync(join(root, 'livrables/pilote-3.5')).map((name) => `livrables/pilote-3.5/${name}`),
    ];
    for (const fichier of fichiers) {
      const contenu = read(fichier);
      for (const motif of motifs) expect(motif.test(contenu), `${fichier} → ${motif}`).toBe(false);
    }
    expect(existsSync(join(root, 'tests/studio-phase35.test.ts'))).toBe(true);
  });

  it('fournit un rapport de résultats attendu vide côté observations réelles', () => {
    expect(rapport).toHaveLength(15);
    expect(rapport.map((row) => row.model_id)).toEqual(lot.modeles.map((model: any) => model.id));
    for (const row of rapport) {
      const model = lot.modeles.find((entry: any) => entry.id === row.model_id);
      expect(Number(row.credits_attendus_min), row.model_id).toBe(model.devis_attendu.credits_min);
      expect(Number(row.credits_attendus_max), row.model_id).toBe(model.devis_attendu.credits_max);
      expect(row.statut_avant).toContain('PAID_VALIDATION_PENDING');
      expect(row.verification_attendue_apres).toContain('verified_at');
      for (const colonne of [
        'resultat_observe', 'job_id', 'observe_le', 'statut_job_observe', 'cout_reel_usd',
        'credits_reels', 'credits_restaures', 'sortie_observee', 'operational_observe',
        'ecart_constate', 'decision',
      ]) {
        expect(row[colonne], `${row.model_id}: ${colonne}`).toBe('');
      }
    }
    expect(rapport.find((row) => row.model_id === 'flux-3-video-extend')!.dependances).toContain('seedance-pro-t2v-fast');
    expect(rapport.find((row) => row.model_id === 'ltx-2-19b-lipsync')!.dependances).toContain('elevenlabs-v4-turbo');
    expect(rapport.find((row) => row.model_id === 'ltx-2-19b-lipsync')!.dependances).toContain('gpt-image-2.6-flare-text-to-image');
    expect(rapport.find((row) => row.model_id === 'flux-1-dev-style-lora-trainer')!.dependances).toContain('asset_externe');
    expect(devisByModel.get('flux-3-video-extend')!.length).toBeGreaterThan(0);
    expect(devisByModel.has('happywan-prime-extend')).toBe(false);
  });
});
