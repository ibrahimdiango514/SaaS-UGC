// SORAHNEX — garde-fou « catalogue de fournisseurs NON figé ».
//
// Décision du 2026-12-25 : les anciens fournisseurs de langage de l'Agent IA
// (FreeLLMAPI et le registre multi-fournisseurs) sont SUPPRIMÉS du code.
// Aucune liste de fournisseurs ne doit réapparaître ; un éventuel nouveau
// fournisseur fera l'objet d'une intégration propre ultérieure.
//
// Ces tests échouent dès qu'une liste réapparaît — c'est leur seule raison d'être.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');

/** Fournisseurs antérieurement écrits en dur : toute réapparition est une régression. */
const LEGACY_PROVIDER_IDS = [
  'deepseek', 'mistral', 'grok', 'openrouter', 'openai', 'anthropic', 'llm7', 'gonka', 'kilo',
];

describe('registre dynamique — aucun catalogue de fournisseurs figé', () => {
  it('la migration additive ne crée AUCUN fournisseur (pas de fournisseur fictif)', () => {
    const migration = read('supabase/migrations/20261114140000_vyora_ai_provider_dynamic_registry.sql');
    // Aucune insertion AU NIVEAU DU SCRIPT : le seul `insert` admis est celui de
    // la fonction d'administration (appelée explicitement par un administrateur),
    // jamais une ligne créée par la migration elle-même.
    const scriptOnly = migration.slice(0, migration.indexOf('create or replace function public.vyora_ai_admin_provider_upsert'));
    expect(scriptOnly).not.toMatch(/insert\s+into\s+saas_business\.ai_providers/i);
    // Elle ne fait que compléter les lignes déjà présentes.
    expect(migration).toMatch(/update\s+saas_business\.ai_providers/i);
    // Aucune clé : uniquement le NOM de la variable qui la porte.
    expect(migration).toMatch(/api_key_env/);
    expect(migration).not.toMatch(/sk-[A-Za-z0-9]{10,}|gsk_[A-Za-z0-9]{10,}/);
  });

  it('les fichiers de test et sources ne réintroduisent pas de catalogue hérité', () => {
    // On autorise les mentions historiques dans les migrations (données) et la
    // documentation (procédure de réception), jamais dans le code applicatif.
    const sources = readdirSync(join(root, 'src'), { recursive: true })
      .filter((entry): entry is string => typeof entry === 'string' && entry.endsWith('.ts'))
      .map((entry) => `src/${entry.replaceAll('\\', '/')}`)
      .filter((file) => !file.endsWith('.test.ts'));

    for (const file of sources) {
      const source = read(file);
      for (const provider of LEGACY_PROVIDER_IDS) {
        // Interdit uniquement sous forme de tableau/union de fournisseurs.
        expect(source, `${file} contient une liste de fournisseurs (${provider})`)
          .not.toMatch(new RegExp(`[[,]\\s*'${provider}'\\s*,`));
      }
    }
  });
});
