// @vitest-environment jsdom
/**
 * /app/abonnement — recharges SaaSPay, levier dégressif par tranche, absence de
 * formule mensuelle.
 *
 * Aucun appel réseau, aucun crédit consommé : le serveur est simulé par le
 * miroir TypeScript du calcul (`supabase/functions/_shared/studioRecharge.ts`),
 * qui doit rester identique aux fonctions SQL de la migration.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DEFAULT_LADDER, creditsForAmount, isNeverDecreasing, normalizeLadder, priceForCredits, quoteRecharge, tierMargins,
} from '../supabase/functions/_shared/studioRecharge';

const rpc = vi.fn();
const listRecharges = vi.fn();
const listLedger = vi.fn();
const redeemPromo = vi.fn();
const getPaymentOptions = vi.fn();

vi.mock('../src/lib/api', () => ({
  rpc: (...args: unknown[]) => rpc(...args),
  listRecharges: (...args: unknown[]) => listRecharges(...args),
  listLedger: (...args: unknown[]) => listLedger(...args),
  redeemPromo: (...args: unknown[]) => redeemPromo(...args),
}));
vi.mock('../src/lib/payments', () => ({
  getPaymentOptions: (...args: unknown[]) => getPaymentOptions(...args),
}));
vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ quota: { credits: 12 }, refreshQuota: vi.fn(async () => undefined) }),
}));
vi.mock('../src/context/ToastContext', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }),
}));
vi.mock('../src/components/PaymentDialog', () => ({
  default: ({ open, item, title }: { open: boolean; item: unknown; title: string }) =>
    (open ? <div data-testid="payment-dialog" data-item={JSON.stringify(item)}>{title}</div> : null),
}));

import Subscription from '../src/pages/Subscription';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

const LADDER = {
  min_xof: 5000,
  max_xof: 1000000,
  step_xof: 1000,
  rounding_xof: 100,
  tiers: [
    { min_credits: 1, max_credits: 499, xof_per_credit: 100 },
    { min_credits: 500, max_credits: 4999, xof_per_credit: 95 },
    { min_credits: 5000, max_credits: null, xof_per_credit: 90 },
  ],
};

const GRID = {
  credit_value_xof: 100,
  target_margin_percent: 60,
  packs: [
    { pack_key: 'creator', label: 'Essentiel', price_xof: 5000, credits: 50 },
    { pack_key: 'pro_creator', label: 'Créateur', price_xof: 15000, credits: 150, recommended: true },
    { pack_key: 'studio_business', label: 'Studio', price_xof: 35000, credits: 350 },
  ],
  degressive_recharge: LADDER,
};

const options = (available: boolean) => ({
  product: 'studio',
  available,
  reason: available ? null : 'PAYMENTS_DISABLED',
  message: available ? null : 'Le paiement en ligne n’est pas encore activé.',
  mode: 'test',
  flows: ['softpay', 'checkout'],
  price: null,
  countries: [],
});

beforeEach(() => {
  rpc.mockReset(); listRecharges.mockReset(); listLedger.mockReset(); redeemPromo.mockReset(); getPaymentOptions.mockReset();
  listRecharges.mockResolvedValue([]);
  listLedger.mockResolvedValue([]);
  rpc.mockImplementation(async (name: string, args?: Record<string, unknown>) => {
    if (name === 'studio_credit_grid') return GRID;
    if (name === 'studio_recharge_quote') return quoteRecharge(Number(args?.p_amount_xof));
    throw new Error(`rpc inattendue : ${name}`);
  });
});
afterEach(cleanup);

describe('Levier dégressif — calcul par tranche', () => {
  it('donne les mêmes crédits que les packs pour un même montant', () => {
    expect(creditsForAmount(5000)).toBe(50);
    expect(creditsForAmount(15000)).toBe(150);
    expect(creditsForAmount(35000)).toBe(350);
  });

  it('ne fait jamais baisser le prix total quand les crédits augmentent', () => {
    expect(isNeverDecreasing(DEFAULT_LADDER)).toBe(true);
    expect(priceForCredits(499)).toBeLessThan(priceForCredits(500) as number);
    // Paliers annoncés : 5 000 crédits = 477 500 FCFA.
    expect(priceForCredits(5000)).toBe(477_500);
  });

  it('applique le tarif de chaque tranche, jamais au total entier', () => {
    // 499 crédits à 100 FCFA, puis 1 crédit à 95 : 49 900 + 95 = 49 995 → 50 000.
    expect(priceForCredits(500)).toBe(50_000);
    // Le prix marginal baisse réellement aux paliers.
    expect(priceForCredits(5001)).toBe(477_600);
  });

  it('démarre à 5 000 FCFA, par pas de 1 000, jusqu’à 1 000 000', () => {
    expect(creditsForAmount(4000)).toBeNull();
    expect(creditsForAmount(5500)).toBeNull();
    expect(creditsForAmount(1_001_000)).toBeNull();
    expect(quoteRecharge(1_000_000)?.credits).toBeGreaterThan(quoteRecharge(5000)!.credits);
  });

  it('refuse un barème incohérent (trou, palier plus cher, tranche ouverte absente)', () => {
    expect(normalizeLadder(LADDER)).not.toBeNull();
    expect(normalizeLadder({ ...LADDER, tiers: LADDER.tiers.slice(0, 2) })).toBeNull();
    expect(normalizeLadder({ ...LADDER, tiers: [
      { min_credits: 1, max_credits: 100, xof_per_credit: 90 },
      { min_credits: 101, max_credits: null, xof_per_credit: 100 },
    ] })).toBeNull();
    expect(normalizeLadder({ ...LADDER, tiers: [{ min_credits: 2, max_credits: null, xof_per_credit: 100 }] })).toBeNull();
  });

  it('affiche la marge du propriétaire aux paliers : 58 % et 56 %', () => {
    const margins = tierMargins(DEFAULT_LADDER, 100, 60);
    expect(margins.map((row) => row.margin_percent)).toEqual([60, 58, 56]);
  });
});

describe('/app/abonnement — aucune formule mensuelle', () => {
  const renderPage = () => render(<MemoryRouter><Subscription /></MemoryRouter>);

  it('n’affiche ni « Formules disponibles », ni « Demander cette formule », ni les formules', async () => {
    getPaymentOptions.mockResolvedValue(options(false));
    renderPage();
    await waitFor(() => expect(screen.getByText('Essentiel')).toBeTruthy());
    expect(screen.queryByText(/Formules disponibles/)).toBeNull();
    expect(screen.queryByText(/Demander cette formule/)).toBeNull();
    expect(screen.queryByText(/Facturation assistée/)).toBeNull();
    expect(screen.queryByText(/Découverte/)).toBeNull();
    expect(screen.queryByText(/Entreprise/)).toBeNull();
    expect(rpc.mock.calls.map(([name]) => name)).not.toContain('reelora_request_plan_change');
  });

  it('ne lit plus les formules mensuelles dans le code de la page', () => {
    const source = read('src/pages/Subscription.tsx');
    expect(source).not.toMatch(/listPlans|requestPlanChange|reelora_plans/);
    expect(source).not.toMatch(/Formules disponibles|Demander cette formule|Facturation assistée/);
  });
});

describe('/app/abonnement — packs et levier', () => {
  const renderPage = () => render(<MemoryRouter><Subscription /></MemoryRouter>);

  it('affiche les packs lus en base, sans prix en dur', async () => {
    getPaymentOptions.mockResolvedValue(options(false));
    renderPage();
    await waitFor(() => expect(screen.getByTestId('pack-prix-creator').textContent).toContain('5'));
    const source = read('src/pages/Subscription.tsx');
    expect(source).toContain("rpc<Partial<CreditGrid>>('studio_credit_grid')");
    expect(source).not.toMatch(/price_xof:\s*(5000|15000|35000)/);
  });

  it('met à jour les crédits et le montant à chaque déplacement du levier', async () => {
    getPaymentOptions.mockResolvedValue(options(false));
    renderPage();
    await waitFor(() => expect(screen.getByLabelText('Levier du montant en FCFA')).toBeTruthy());
    fireEvent.change(screen.getByLabelText('Levier du montant en FCFA'), { target: { value: '15000' } });
    await waitFor(() => expect(screen.getByTestId('levier-credits').textContent).toContain('150 crédits'));
    expect(rpc.mock.calls.filter(([name]) => name === 'studio_recharge_quote').at(-1)?.[1]).toEqual({ p_amount_xof: 15000 });
    fireEvent.change(screen.getByLabelText('Levier du montant en FCFA'), { target: { value: '5000' } });
    await waitFor(() => expect(screen.getByTestId('levier-credits').textContent).toContain('50 crédits'));
  });
});

describe('/app/abonnement — recharges reliées à SaaSPay', () => {
  const renderPage = () => render(<MemoryRouter><Subscription /></MemoryRouter>);

  it('sans configuration SaaSPay, le bouton reste désactivé et l’écran le dit', async () => {
    getPaymentOptions.mockResolvedValue(options(false));
    renderPage();
    await waitFor(() => expect(screen.getByText('Essentiel')).toBeTruthy());
    await waitFor(() => expect(screen.getByTestId('levier-credits').textContent).toContain('crédits'));
    expect(screen.getByTestId('paiement-inactif').textContent).toMatch(/Paiement non encore activé/);
    for (const button of screen.getAllByRole('button', { name: 'Acheter' })) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    }
    // Aucun dialogue de paiement, aucune commande créée sans encaissement possible.
    expect(screen.queryByTestId('payment-dialog')).toBeNull();
  });

  it('avec SaaSPay, « Acheter » ouvre le checkout avec le montant du levier', async () => {
    getPaymentOptions.mockResolvedValue(options(true));
    renderPage();
    await waitFor(() => expect(screen.getByTestId('levier-credits').textContent).toContain('50 crédits'));
    fireEvent.change(screen.getByLabelText('Levier du montant en FCFA'), { target: { value: '35000' } });
    await waitFor(() => expect(screen.getByTestId('levier-credits').textContent).toContain('350 crédits'));
    const buttons = screen.getAllByRole('button', { name: 'Acheter' });
    expect((buttons.at(-1) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(buttons.at(-1) as HTMLButtonElement);
    await waitFor(() => expect(screen.getByTestId('payment-dialog').getAttribute('data-item'))
      .toBe(JSON.stringify({ kind: 'custom', amount_xof: 35000 })));
  });

  it('avec SaaSPay, « Acheter » un pack n’envoie que sa clé', async () => {
    getPaymentOptions.mockResolvedValue(options(true));
    renderPage();
    await waitFor(() => expect(screen.getByText('Essentiel')).toBeTruthy());
    fireEvent.click(screen.getAllByRole('button', { name: 'Acheter' })[0]);
    await waitFor(() => expect(screen.getByTestId('payment-dialog').getAttribute('data-item'))
      .toBe(JSON.stringify({ kind: 'pack', pack_key: 'creator' })));
  });

  it('le webhook confirme une commande une seule fois, même reçu deux fois', () => {
    const sql = read('supabase/migrations/20261113100000_vyora_saspay_payments.sql');
    // Événement de webhook unique par (fournisseur, identifiant d'événement).
    expect(sql).toMatch(/insert into saas_ugc\.ugc_webhook_events[\s\S]{0,200}on conflict \(provider, provider_event_id\) do nothing/);
    // Commande verrouillée puis rendue telle quelle si déjà payée : pas de second crédit.
    expect(sql).toMatch(/select \* into v_order from saas_ugc\.ugc_recharge_orders o where o\.id = p_order_id for update/);
    expect(sql).toMatch(/if v_order\.status = 'paid' then return ugc_private\.vyora_studio_order_json\(v_order\); end if;/);
    // « Payé » est terminal : une commande réglée ne repasse pas en attente.
    expect(sql).toMatch(/paid_order_is_terminal/);
  });

  it('le devis et l’achat passent par le serveur, jamais par un prix local', () => {
    const source = read('src/pages/Subscription.tsx');
    expect(source).toContain("rpc<RechargeQuote>('studio_recharge_quote'");
    expect(source).not.toMatch(/creditsForAmount|priceForCredits/);
    const migration = read('supabase/migrations/20261203150000_studio_recharge_degressive.sql');
    expect(migration).toContain('create or replace function public.studio_recharge_quote');
    expect(migration).toContain("where setting_key = 'studio_recharge_ladder'");
  });
});
