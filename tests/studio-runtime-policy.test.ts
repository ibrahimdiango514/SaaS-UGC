/**
 * Politique de plans SORAHNEX Studio — vérifications statiques des migrations.
 *
 * Aucune migration n'est appliquée : ces tests garantissent que les fichiers
 * correctifs (a) créent bien les structures absentes en production, (b)
 * n'activent rien et n'approuvent aucun droit commercial, (c) ne réécrivent pas
 * les migrations historiques.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const policy = read('supabase/migrations/20261208090000_studio_plan_family_restore.sql');
const guards = read('supabase/migrations/20261208092000_studio_runtime_financial_guards.sql');
const paid = read('supabase/migrations/20261208100000_studio_paid_plans_only.sql');
// On ne garde que les instructions exécutables : les commentaires expliquent
// justement ce qui n'est PAS fait (« aucun enabled = true »).
const code = (sql: string) => sql.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n');

describe('structures de politique restaurées', () => {
  it('crée les cinq tables absentes en production', () => {
    for (const table of [
      'studio_quota_families', 'studio_family_rules', 'studio_plan_quotas',
      'studio_plan_families', 'studio_family_policy_rules',
    ]) {
      expect(policy).toContain(`create table if not exists saas_ugc.${table}`);
    }
  });

  it('expose les RPC attendues par studio-runtime', () => {
    for (const fn of [
      'studio_runtime_plan_matrix', 'studio_set_plan_family', 'studio_set_plan_quota',
      'studio_family_policy_proposals', 'studio_propose_family_policy',
      'studio_approve_family_policy', 'studio_apply_plan_policy', 'studio_runtime_quotas',
    ]) {
      expect(policy).toContain(`function public.${fn}`);
    }
  });

  it('relie quota_kind aux familles au lieu d’une liste fermée', () => {
    expect(policy).toContain('drop constraint if exists studio_runtime_configs_quota_kind_check');
    expect(policy).toContain('references saas_ugc.studio_quota_families(family)');
    expect(policy).toContain('ugc_usage_events_event_kind_check');
  });

  it('reprend les quotas existants sans inventer de valeur commerciale', () => {
    expect(policy).toContain('max_scripts_per_month');
    expect(policy).toContain('max_prompts_per_month');
    expect(policy).toContain('max_videos_per_month');
    // Les familles nouvelles restent des propositions explicitement non approuvées.
    expect(policy).toContain("true, false, 'proposition de politique");
    // L'approbation n'existe que dans l'acte d'administration dédié, jamais au
    // chargement de la migration (aucun `update ... set approved = true` hors fonction).
    const executable = code(policy);
    expect(executable).not.toMatch(/^\s*update .*set approved = true/im);
  });

  it('n’active aucune configuration et ne pose aucune validation', () => {
    const executable = code(policy);
    expect(executable).not.toMatch(/set\s+enabled\s*=\s*true/i);
    expect(executable).not.toMatch(/verified_at\s*=\s*now\(\)/i);
    expect(executable).not.toContain('studio_runtime_limits set enabled');
  });

  it('préserve une configuration gérée manuellement', () => {
    expect(policy).toContain("c.plans_source = 'policy'");
    expect(policy).toContain('allowed_plans = d.plans');
    expect(policy).not.toContain('revision = revision + 1');
  });

  it('ne modifie aucune migration historique', () => {
    const files = readdirSync(join(process.cwd(), 'supabase/migrations')).filter((f) => f.endsWith('.sql'));
    const historical = files.filter((f) => f < '20261208090000');
    expect(historical.length).toBeGreaterThan(0);
    for (const file of historical) {
      const content = read(`supabase/migrations/${file}`);
      expect(content).not.toContain('SORAHNEX Studio — restauration de la politique');
    }
  });
});

describe('verrou d’activation et protections financières', () => {
  it('interdit toute activation sans accès attesté et validation à jour', () => {
    expect(guards).toContain('studio_runtime_config_guard');
    expect(guards).toContain("raise exception 'access_unconfirmed'");
    expect(guards).toContain("raise exception 'verification_required'");
    expect(guards).toContain("raise exception 'verification_stale'");
    expect(guards).toContain("raise exception 'plans_required'");
    expect(guards).toContain("raise exception 'runtime_disabled'");
    expect(guards).toContain('before update of enabled on saas_ugc.studio_runtime_configs');
  });

  it('borne le budget quotidien sans le modifier', () => {
    expect(guards).toContain('daily_usd >= 0 and daily_usd <= 10000');
    expect(guards).toContain('check (not enabled or daily_usd > 0)');
    expect(guards).not.toContain('update saas_ugc.studio_runtime_limits');
  });

  it('expose la dépense du jour et les anomalies de grand livre', () => {
    expect(guards).toContain('function public.studio_runtime_spend_snapshot');
    expect(guards).toContain('function public.studio_runtime_financial_state');
    expect(guards).toContain('function public.studio_runtime_financial_anomalies');
    for (const reason of ['CAPTURE_AND_RELEASE', 'SUCCEEDED_WITHOUT_CAPTURE', 'FAILED_WITHOUT_RELEASE', 'MULTIPLE_CAPTURES']) {
      expect(guards).toContain(reason);
    }
  });

  it('ne touche ni au grand livre ni aux crédits', () => {
    expect(guards).not.toMatch(/insert into saas_ugc\.ugc_credit_ledger/i);
    expect(guards).not.toMatch(/update saas_ugc\.ugc_wallets/i);
    expect(guards).not.toContain('apply_wallet_delta');
  });
});

describe('offres payantes uniquement', () => {
  it('désactive le plan gratuit sans supprimer sa ligne', () => {
    expect(paid).toContain("where plan_key = 'free' and active");
    expect(paid).toContain('set active = false');
    expect(paid).not.toContain('delete from saas_ugc.ugc_plans');
  });

  it('supprime les droits et quotas du plan gratuit', () => {
    expect(paid).toContain("delete from saas_ugc.studio_plan_families where plan_key = 'free'");
    expect(paid).toContain("delete from saas_ugc.studio_plan_quotas where plan_key = 'free'");
    expect(paid).toContain("raise exception 'free_plan_not_offered'");
  });

  it('désactive le bonus de crédits automatique', () => {
    expect(paid).toContain("setting_key = 'signup_bonus'");
    expect(paid).toContain(`'{"enabled": false}'::jsonb`);
  });

  it('refuse tout quota ou accès sans abonnement payant', () => {
    expect(paid.match(/p\.plan_key <> 'free'/g)?.length ?? 0).toBeGreaterThan(2);
    expect(paid.match(/raise exception 'subscription_required'/g)?.length ?? 0).toBeGreaterThan(2);
  });

  it('prépare la matrice sans activer ni valider aucun modèle', () => {
    expect(paid).toContain("c.plans_source = 'policy'");
    expect(paid).toContain('allowed_plans = d.plans');
    expect(paid).not.toMatch(/set[^;]*enabled\s*=\s*true/);
    expect(paid).not.toMatch(/set[^;]*verified_(at|hash)\s*=/);
  });
});
