import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Chemins de génération et protection du catalogue.
 *
 * Vérifie qu'il n'existe qu'UN point de soumission fournisseur, que les deux
 * seuls chemins de création de tâche passent par les RPC qui contrôlent le
 * modèle, le devis et les crédits, et que les tables sensibles ne sont pas
 * exposées aux rôles client.
 *
 * Ce fichier lit le code et les migrations. Il ne prouve pas l'exécution :
 * c'est le rôle des tests PGlite (refus d'un modèle non publié).
 */

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const handler = read('supabase/functions/studio-runtime/handler.ts');
const startSql = read('supabase/migrations/20261209120300_studio_dynamic_quote_cache.sql');
const accessSql = read('supabase/migrations/20261209120000_studio_credits_access.sql');
const extensionSql = read('supabase/migrations/20261209120200_studio_extension_jobs.sql');
const adminSql = read('supabase/migrations/20261211140000_studio_admin_validation.sql');

describe('un seul chemin de soumission', () => {
  it('le fournisseur n’est appelé qu’à un seul endroit pour générer', () => {
    const appels = handler.match(/provider\(`\/api\/v1\/\$\{a\.endpoint\.path\}`/g) ?? [];
    expect(appels).toHaveLength(1);
  });

  it('seuls `start` et `extension_start` créent une tâche', () => {
    // Deux réponses normales et deux réponses de rejeu idempotent.
    const creations = handler.match(/job_id:\s*started\.id/g) ?? [];
    // start, extension_start et validation administrateur.
    expect(creations).toHaveLength(5);
    expect(handler.match(/await submit\(started\)/g) ?? []).toHaveLength(2);
    expect(handler).toContain("rpc('studio_runtime_start'");
    expect(handler).toContain("rpc('studio_extension_start'");
    expect(handler).toContain("if(action==='start')");
    expect(handler).toContain("if(action==='extension_start')");
  });

  it('le devis vérifie le modèle avant tout appel fournisseur', () => {
    expect(handler).toContain("if(!model||!assessment(model,ctx.plan).operational)error('MODEL_NOT_OPERATIONAL',409)");
    // Deux chemins de devis : génération et extension.
    expect((handler.match(/assessment\(model,ctx\.plan\)\.operational/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it('la soumission revalide le modèle une seconde fois', () => {
    expect(handler).toContain("if(adminValidation?(!a.endpoint.path||model.account_access!=='available'):(!a.operational||!a.endpoint.path))error('MODEL_NOT_OPERATIONAL',409)");
  });
});

describe('la base refuse un modèle non publié, quel que soit l’appel', () => {
  it('le démarrage exige activation, vérification, empreinte et accès', () => {
    for (const garde of [
      'or not c.enabled',
      'or c.verified_at is null',
      'or c.verified_hash is distinct from ugc_private.studio_spec_hash(q.model_id)',
      "and account_access = 'available'",
      'or q.credits <> ugc_private.studio_credits_for_cost(q.estimated_usd, c.billing)',
    ]) {
      expect(startSql).toContain(garde);
    }
  });

  it('la continuation exige une source vidéo et une capacité prouvée', () => {
    expect(extensionSql).toContain("if f.kind <> 'video' or f.mime_type not like 'video/%' then");
    expect(extensionSql).toContain("if not found then raise exception 'extension_not_supported'; end if;");
    expect(extensionSql).toContain("if not found or not c.enabled or c.credits is null or c.verified_at is null");
  });

  it('la continuation réutilise le démarrage contrôlé, sans second chemin', () => {
    expect(extensionSql).toContain('started := public.studio_runtime_start(p_quote_id, p_request_key);');
    expect(extensionSql).not.toContain('insert into saas_ugc.studio_runtime_jobs');
    expect(extensionSql).not.toContain("apply_wallet_delta");
  });
});

describe('aucun plafond de dépense Studio dans la chaîne de génération', () => {
  it('le démarrage ne consulte aucun plafond de campagne', () => {
    expect(startSql).not.toContain('pilot_budget');
    expect(handler).not.toContain('pilot_budget');
    expect(handler).not.toContain('admin_pilot_budget');
  });

  it('aucun budget global quotidien ne bloque le démarrage', () => {
    expect(startSql).not.toContain('daily_budget_exceeded');
    expect(handler).not.toContain('daily_budget_exceeded');
  });

  it('les protections de crédits restent en place', () => {
    // Réservation, refus de solde insuffisant, restitution et idempotence.
    expect(accessSql).toContain("raise exception 'insufficient_credits'");
    expect(startSql).toContain('apply_wallet_delta');
    expect(startSql).toContain('p_request_key');
  });
});

describe('validation payante administrateur', () => {
  it('exige une confirmation explicite côté Edge et côté base', () => {
    expect(handler).toContain("if(body!.confirm!==true)error('CONFIRMATION_REQUIRED',400)");
    expect(adminSql).toContain("if p_confirm is not true then raise exception 'confirmation_required'; end if;");
    expect(adminSql).toContain('perform ugc_private.reelora_assert_admin();');
  });

  it('n’active un modèle qu’après un succès réel et une sortie réelle', () => {
    expect(adminSql).toContain("if j.status is distinct from 'succeeded' then raise exception 'validation_not_succeeded'; end if;");
    expect(adminSql).toContain("raise exception 'validation_no_output'");
    expect(adminSql).toContain('enabled = true');
    expect(adminSql).toContain("verification_reference = 'admin-validation:'");
  });

  it('réserve les crédits et laisse la restitution aux RPC existantes', () => {
    expect(adminSql).toContain("'studio:validation-reserve:'");
    expect(adminSql).not.toContain("'capture'");
    expect(adminSql).not.toContain("'release'");
  });
});

describe('tables sensibles non exposées', () => {
  it('le Edge ne fait aucune écriture SQL directe', () => {
    expect(handler).not.toMatch(/insert\s+into\s+saas_ugc/i);
  });

  it('les RPC de devis et de démarrage sont réservées au service et aux authentifiés', () => {
    expect(startSql).toContain('revoke all on function public.studio_runtime_issue_quote');
    expect(startSql).toContain('grant execute on function public.studio_runtime_issue_quote(uuid, uuid, jsonb, numeric, text, integer) to service_role');
    expect(startSql).toContain('revoke all on function public.studio_runtime_start(uuid, uuid) from public, anon');
  });
});
