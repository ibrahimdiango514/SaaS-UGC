import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

const adminSql = read('supabase/migrations/20261226090000_studio_catalog_verified_publication.sql');
const creditsSql = read('supabase/migrations/20261226090100_studio_credit_policy.sql');
const requestsSql = read('supabase/migrations/20261226090200_studio_content_requests.sql');
const layout = read('src/components/Layout.tsx');
const growthLayout = read('src/business/os/GrowthOsLayout.tsx');
const pricing = read('src/pages/StudioPricing.tsx');
const monteur = read('src/studio/MonteurCreation.tsx');
const briefWorkspace = read('src/business/growth/BriefStudioWorkspace.tsx');
const growWorkspace = read('src/business/BusinessGrowWorkspace.tsx');
const handoff = read('src/business/growth/StudioHandoffLink.tsx');
const contentClient = read('src/studio/runtime/contentRequests.ts');

describe('finalisation Studio — crédits permanents', () => {
  it('publie une politique sans expiration, reset, suppression ni frais', () => {
    expect(creditsSql).toContain("'credits_expire', false");
    expect(creditsSql).toContain("'monthly_reset', false");
    expect(creditsSql).toContain("'periodic_reset', false");
    expect(creditsSql).toContain("'automatic_deletion', false");
    expect(creditsSql).toContain("'storage_fee', false");
    expect(creditsSql).toContain("'subscription_required', false");
    expect(creditsSql).toContain("'refund_on_failure', true");
    expect(creditsSql).toContain("'ledger_traceable', true");
    // Aucun solde n'est modifié par cette migration.
    expect(creditsSql).not.toMatch(/(update|delete\s+from)\s+saas_ugc\.ugc_wallets/i);
  });

  it('affiche la règle de permanence sur la page crédits Studio', () => {
    expect(pricing).toContain('data-testid="studio-credits-permanence"');
    expect(pricing).toContain('Les crédits achetés n’expirent jamais.');
    expect(pricing).toContain('Aucun reset mensuel ou périodique');
    expect(pricing).toContain('Aucun frais de conservation');
    expect(pricing).not.toContain('Voir SORAHNEX Grow');
  });
});

describe('finalisation Studio — administration du catalogue', () => {
  it('bloque la publication sans vérification réelle', () => {
    expect(adminSql).toContain("if not coalesce(v_row.verified, false) then raise exception 'model_not_verified'; end if;");
    expect(adminSql).toContain("if not coalesce(v_row.verified, false) then v_reason := 'model_not_verified';");
    expect(adminSql).toContain("v_can_publish := coalesce(p_publish, false) and coalesce(r.publishable, false)");
    expect(adminSql).toContain("visibility = case when v_can_publish then 'published' else 'listed' end");
    expect(adminSql).not.toContain("visibility = case when p_publish then 'published' else 'listed' end");
  });
});

describe('finalisation Studio — séparation et communication sécurisée', () => {
  it('retire le sélecteur croisé Studio/Grow des navigations des deux espaces', () => {
    expect(layout).not.toContain('SpaceSwitcher');
    expect(growthLayout).not.toContain('SpaceSwitcher');
    expect(growthLayout).not.toContain('/app/studio');
  });

  it('enregistre les demandes de contenu via une API dédiée et propriétaire', () => {
    expect(requestsSql).toContain('create table if not exists saas_ugc.studio_content_requests');
    expect(requestsSql).toContain('enable row level security');
    expect(requestsSql).toContain('revoke all on table saas_ugc.studio_content_requests from public, anon, authenticated');
    expect(requestsSql).toContain("if v_uid is null then raise exception 'not_authenticated'; end if;");
    expect(requestsSql).toContain('where id = p_request_id and user_id = v_uid');
    expect(requestsSql).toContain("raise exception 'job_not_owned'");
    expect(requestsSql).toContain("raise exception 'file_not_owned'");
    expect(requestsSql).toContain("'consumesStudioCredits', false");
    // La demande de contenu ne touche jamais au portefeuille ni au registre.
    expect(requestsSql).not.toContain('ugc_wallets');
    expect(requestsSql).not.toContain('ugc_credit_ledger');
    expect(requestsSql).not.toContain('apply_wallet_delta');
  });

  it('branche Business Grow et Studio sur les RPC sécurisées', () => {
    expect(contentClient).toContain("rpc<StudioContentRequest>('studio_content_request_create'");
    expect(contentClient).toContain("rpc<{ requests?: StudioContentRequest[] }>('studio_content_request_list'");
    expect(contentClient).toContain("rpc<StudioContentRequest>('studio_content_request_update'");
    expect(contentClient).not.toContain('.from(');
    expect(briefWorkspace).toContain('StudioHandoffLink');
    expect(growWorkspace).toContain('StudioHandoffLink');
    expect(handoff).toContain("createStudioContentRequest('business_grow'");
    expect(handoff).toContain("navigate('/app/studio'");
    expect(monteur).toContain('listStudioContentRequests');
    expect(monteur).toContain('data-testid="studio-content-request"');
    expect(monteur).toContain("updateStudioContentRequest(requestId, 'in_progress'");
    expect(monteur).toContain("updateStudioContentRequest(requestId, 'completed'");
  });
});
