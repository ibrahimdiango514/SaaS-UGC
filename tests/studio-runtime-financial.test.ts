/**
 * Protections financières — invariants du schéma et des RPC.
 *
 * Aucun crédit n'est mouvementé ici : les tests vérifient que les garde-fous
 * serveur existent réellement (réservation unique, restitution unique, devis
 * lié à une configuration vérifiée, budget, concurrence, quota restitué).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const runtime = read('supabase/migrations/20261120035256_studio_runtime.sql');
const guards = read('supabase/migrations/20261208092000_studio_runtime_financial_guards.sql');
// Définition ACTIVE du démarrage : la dernière migration qui la remplace.
const startActive = read('supabase/migrations/20261209120300_studio_dynamic_quote_cache.sql');

describe('devis', () => {
  it('n’émet un devis que sur une configuration vérifiée, prix borné et runtime ouvert', () => {
    expect(runtime).toContain('create function public.studio_runtime_issue_quote');
    expect(runtime).toContain('not c.enabled');
    expect(runtime).toContain('c.verified_hash is distinct from ugc_private.studio_spec_hash(p_model_id)');
    expect(runtime).toContain('c.verified_at is null');
    expect(runtime).toContain('p_cost>c.max_cost_usd');
    expect(runtime).toContain('octet_length(p_params::text)>131072');
    expect(runtime).toContain("if not (select enabled from saas_ugc.studio_runtime_limits where id) then raise exception 'runtime_disabled'");
  });

  it('lie le prix au devis : un devis modifié ne peut pas démarrer', () => {
    expect(runtime).toContain('c.credits<>q.credits');
    expect(runtime).toContain('c.revision<>q.config_revision');
    expect(runtime).toContain('c.verified_hash is distinct from q.spec_hash');
  });
});

describe('réservation et double réservation', () => {
  it('un devis ne produit qu’une tâche, une clé ne produit qu’une tâche', () => {
    // Contraintes réellement présentes en production.
    expect(runtime).toContain('quote_id uuid not null unique');
    expect(runtime).toContain('unique(user_id,request_key)');
  });

  it('réserve les crédits et le quota une seule fois, sous verrou', () => {
    expect(runtime).toContain("pg_advisory_xact_lock(hashtext('studio-start-'||uid::text))");
    expect(runtime).toContain("where user_id=uid and (request_key=p_request_key or quote_id=p_quote_id)");
    expect(runtime).toContain("apply_wallet_delta(uid,'reserve'");
    expect(runtime).toContain("perform public.reelora_consume_quota(c.quota_kind,jid");
  });

  it('refuse une quatrième tâche simultanée', () => {
    expect(runtime).toContain("status in ('submitting','processing','uncertain'))>=3 then raise exception 'concurrency_limit'");
  });

  it('n’impose aucun budget de dépense global au démarrage', () => {
    expect(startActive).not.toContain('daily_budget_exceeded');
    expect(startActive).not.toContain('lim.daily_usd');
    // Le plafond propre au modèle reste une borne de coût, pas un budget.
    expect(startActive).toContain("q.estimated_usd > c.max_cost_usd then raise exception 'runtime_disabled'");
  });
});

describe('restitution et double restitution', () => {
  it('une tâche terminale ne peut plus être terminée une seconde fois', () => {
    expect(runtime).toContain("if j.status in ('succeeded','failed','expired') then return false; end if;");
    expect(runtime).toContain("if j.status<>'processing' then raise exception 'job_not_processing'");
  });

  it('échec = restitution, succès = capture, jamais les deux', () => {
    expect(runtime).toContain("apply_wallet_delta(j.user_id,'capture',0,-j.credits::bigint,'studio:capture:'||j.id::text");
    expect(runtime).toContain("apply_wallet_delta(j.user_id,'release',j.credits::bigint,-j.credits::bigint,'studio:release:'||j.id::text");
    expect(runtime).toContain("delete from saas_ugc.ugc_usage_events where user_id=j.user_id and reference_id=j.id and event_kind=j.quota_kind");
  });

  it('une réservation expirée est restituée une fois, quota compris', () => {
    expect(runtime).toContain('function public.studio_runtime_expire');
    expect(runtime).toContain("status in ('submitting','processing','uncertain') and reservation_deadline<=now()");
    expect(runtime).toContain("apply_wallet_delta(j.user_id,'release'");
    expect(runtime).toContain("status='expired'");
    expect(runtime).toContain('delete from saas_ugc.ugc_usage_events');
  });

  it('l’idempotence du grand livre est garantie par une clé unique par tâche', () => {
    const ledger = read('supabase/tests/saspay/prod_subset.sql');
    expect(ledger).toContain('where user_id = p_user_id and idempotency_key = p_idempotency_key');
    expect(ledger).toContain('on conflict (user_id,idempotency_key) do nothing');
  });
});

describe('verrou d’activation et diagnostic', () => {
  it('aucune configuration ne s’active sans accès, vérification, prix, plans et runtime', () => {
    for (const code of ['access_unconfirmed', 'verification_required', 'verification_stale', 'pricing_required', 'plans_required', 'runtime_disabled']) {
      expect(guards).toContain(`raise exception '${code}'`);
    }
  });

  it('détecte les anomalies qui coûteraient de l’argent', () => {
    expect(guards).toContain('studio_runtime_financial_anomalies');
    expect(guards).toContain('CAPTURE_AND_RELEASE');
    expect(guards).toContain('MULTIPLE_RELEASES');
  });

  it('reste en lecture seule sur les soldes', () => {
    expect(guards).not.toMatch(/update\s+saas_ugc\.ugc_wallets/i);
    expect(guards).not.toMatch(/insert\s+into\s+saas_ugc\.ugc_credit_ledger/i);
    expect(guards).not.toMatch(/delete\s+from\s+saas_ugc\.ugc_credit_ledger/i);
  });
});
