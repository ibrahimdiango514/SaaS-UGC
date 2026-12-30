/**
 * Phase 2 Studio : vérifications statiques et calculs sans paiement réel.
 * Aucun appel réseau, aucune écriture en base, aucune génération facturée.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { creditsForXof } from '../src/lib/studioCredits';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const M1 = read('supabase/migrations/20261222120000_studio_credits_50_single_library.sql');
const M2 = read('supabase/migrations/20261222180000_studio_phase2_isolated_purchase_runtime_catalog.sql');
const PRICING = read('src/pages/StudioPricing.tsx');
const SETTLE = M2.slice(
  M2.indexOf('create or replace function public.vyora_payment_studio_settle'),
  M2.indexOf('-- 8. Catalogue'),
);
const PURCHASE = M2.slice(
  M2.indexOf('create or replace function ugc_private.studio_purchase_order'),
  M2.indexOf('-- 6. Runtime'),
);
const ISSUE = M2.slice(
  M2.indexOf('create or replace function public.studio_runtime_issue_quote'),
  M2.indexOf('create or replace function public.studio_runtime_start'),
);
const START = M2.slice(
  M2.indexOf('create or replace function public.studio_runtime_start'),
  M2.indexOf('-- 7. Paiement en ligne'),
);
const PUBLISH = M1.slice(
  M1.indexOf('-- 6. Publication sécurisée'),
  M1.indexOf('commit;', M1.indexOf('-- 6. Publication sécurisée')),
);

describe('Packs et recharge : calculs sans paiement réel', () => {
  it('les trois packs valent exactement 100 FCFA le crédit', () => {
    expect(creditsForXof(5000, 100)).toBe(50);
    expect(creditsForXof(15000, 100)).toBe(150);
    expect(creditsForXof(35000, 100)).toBe(350);
    expect(creditsForXof(7000, 100)).toBe(70);
  });

  it('la configuration serveur fixe 50 %, frais 0 et aucun barème dégressif', () => {
    expect(M1).toContain("'target_margin_percent', 50");
    expect(M1).toContain("'processing_cost_usd', 0");
    expect(M1).toContain("'credits', 50");
    expect(M1).toContain("'credits', 150");
    expect(M1).toContain("'credits', 350");
    expect(M1).toContain("'min_credits', 1, 'max_credits', null, 'xof_per_credit', 100");
    expect(M2).not.toContain("'xof_per_credit', 95");
    expect(M2).not.toContain("'xof_per_credit', 90");
    expect(M2).not.toContain('degressive_recharge');
  });

  it('le serveur calcule la recharge à 100 FCFA le crédit', () => {
    expect(M2).toContain('v_credits := p_amount_xof / 100');
    expect(M2).toContain("'xof_per_credit', 100");
    expect(M2).not.toContain('studio_recharge_credits(');
  });
});

describe('Circuit d’achat Studio isolé et idempotent', () => {
  it('le pack et la recharge ne passent jamais par le circuit générique ML', () => {
    expect(PURCHASE).not.toContain('public.ugc_create_recharge_order(');
    expect(PURCHASE).toContain("ugc_private.vyora_studio_price(p_kind, p_pack_key, p_amount_xof)");
    expect(PURCHASE).toContain("p_kind not in ('pack', 'custom')");
    expect(PURCHASE).toContain("raise exception 'saspay_provider_name_reserved'");
    expect(PRICING).toContain("rpc<{ credits?: number; price_xof?: number; status?: string }>('studio_purchase_recharge'");
    expect(PRICING).not.toContain('ugc_create_recharge_order');
  });

  it('vérifie le prix exact et refuse toute incohérence pack/crédits', () => {
    expect(PURCHASE).toContain('v_price_xof <> v_credits * 100');
    expect(M2).toContain('v_price <> v_credits * 100');
    expect(PURCHASE).toContain("raise exception 'invalid_pack_values'");
  });

  it('garantit l’idempotence : verrou, commande existante, aucun double crédit', () => {
    expect(PURCHASE).toContain("perform pg_advisory_xact_lock(hashtextextended('studio-order:' || v_user::text, 0))");
    expect(PURCHASE).toContain('where o.user_id = v_user and o.idempotency_key = v_key');
    expect(PURCHASE).toContain("raise exception 'idempotency_key_reused'");
    expect(PURCHASE).toContain("'reused', true");
    expect(PURCHASE).toContain("'reused', false");
  });

  it('la confirmation en ligne crédite le bon nombre de crédits et conserve le prix de base', () => {
    expect(SETTLE).toContain("if v_order.status in ('paid', 'refunded') then");
    expect(SETTLE).toContain("'already_paid', 'credited', false");
    expect(SETTLE).toContain('public.ugc_confirm_recharge(');
    expect(SETTLE).toContain('v_order.credits_to_grant');
    expect(SETTLE).toContain("v_order.pricing_snapshot->>'price_xof'");
    expect(SETTLE).toContain('v_base_xof');
  });
});

describe('Runtime : refus serveur du gratuit et contrôles de solde', () => {
  it('studio_runtime_issue_quote refuse tout modèle non payant ou non vérifié', () => {
    expect(ISSUE).toContain("if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;");
    expect(ISSUE).toContain("or c.billing is distinct from 'metered'");
    expect(ISSUE).toContain('or c.verified_at is null');
    expect(ISSUE).toContain('or p_cost is null or p_cost <= 0 or p_cost > c.max_cost_usd');
    expect(ISSUE).toContain('ugc_private.studio_credits_for_margin(p_cost)');
    expect(ISSUE).not.toMatch(/billing\s*=\s*'free'\s+then\s+0/);
  });

  it('le chemin commercial refuse le gratuit, l audit interne accepte le free déclaré mesuré nul', () => {
    const handler = read('supabase/functions/studio-runtime/handler.ts');
    const core = read('supabase/functions/studio-runtime/core.ts');
    // Devis Edge : aucun gratuit (la base refuse aussi : issue_quote + start).
    expect(handler).toContain("model.runtime_config.billing!=='metered'||extractProviderCurrency");
    expect(handler).toContain("cost===null||cost<=0||cost>Number(model.runtime_config.max_cost_usd)");
    expect(handler).not.toContain("billing==='free'?cost===0");
    expect(handler).toContain("if(config.billing==='metered'&&Number.isFinite(value)&&value>0");
    // Audit interne (estimate-cost seul) : `free` seulement si mesuré exactement 0.
    expect(handler).toContain("(model.runtime_config.billing==='free'&&cost===0)||(model.runtime_config.billing==='metered'&&cost>0)");
    expect(core).not.toContain("const free=c.billing==='free'");
    expect(core).toContain("c.billing==='metered' && Number(c.max_cost_usd)>0");
  });

  it('studio_runtime_start refuse abonnement/gratuit, vérifie solde et réserve', () => {
    expect(START).toContain("if v_mode is distinct from 'credits' then raise exception 'subscription_not_available'; end if;");
    expect(START).toContain('or c.billing is distinct from \'metered\'');
    expect(START).toContain('or q.credits <> v_credits');
    expect(START).toContain('v_available < q.credits');
    expect(START).toContain("raise exception 'insufficient_credits'");
    expect(START).toContain("apply_wallet_delta(\n    uid, 'reserve', -q.credits::bigint, q.credits::bigint");
    expect(START).toContain('where id = p_quote_id and user_id = uid');
    expect(START).toContain('where user_id = uid and (request_key = p_request_key or quote_id = p_quote_id)');
    expect(START).not.toContain('reelora_consume_quota');
  });
});

describe('Publication sécurisée et anciens abonnements', () => {
  it('aucune publication automatique ; seuls les modèles vérifiés sont publiables', () => {
    expect(M1).not.toContain('select ugc_private.studio_publish_ready_selection(20)');
    expect(M1).toContain('select ugc_private.studio_enforce_catalog_publication(20)');
    expect(PUBLISH).toContain('c.verified_at is not null');
    expect(PUBLISH).toContain('c.verified_hash = ugc_private.studio_spec_hash(cm.model_id)');
    expect(PUBLISH).toContain("raise exception 'model_not_verified_or_unavailable'");
    expect(PUBLISH).toContain('if v_count >= 20 then raise exception \'category_published_limit_reached\'');
    expect(PUBLISH).toContain('r.rn > p_limit');
    expect(M2).toContain('where c.is_open and s.listed > 0');
  });

  it('ferme les anciens plans et souscriptions sans supprimer l’historique', () => {
    expect(M2).toContain('update saas_ugc.ugc_plans');
    expect(M2).toContain('update public.reelora_plans');
    expect(M2).toContain("set status = 'cancelled'");
    expect(M2).toContain("raise exception 'subscription_offer_disabled'");
    expect(M2).not.toMatch(/delete\s+from\s+saas_ugc\.ugc_(plans|subscriptions|recharge_orders)/i);
    expect(M2).not.toContain('saas_business');
  });
});
