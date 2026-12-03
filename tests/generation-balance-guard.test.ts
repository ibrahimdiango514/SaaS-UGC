import { describe, expect, it } from 'vitest';
import { GENERATION_BLOCKED_MESSAGE, balanceGate } from '../supabase/functions/_shared/generation-guard';

describe('garde-fou de génération — refus sans solde vérifié', () => {
  it('refuse quand le solde est inconnu ou illisible', () => {
    expect(balanceGate({ status: 'error', balance_usd: null }, 0.4)).toBe('PROVIDER_BALANCE_UNAVAILABLE');
    expect(balanceGate({ status: 'ok', balance_usd: null }, 0.4)).toBe('PROVIDER_BALANCE_UNAVAILABLE');
    expect(balanceGate({ status: 'ok', balance_usd: Number.NaN }, 0)).toBe('PROVIDER_BALANCE_UNAVAILABLE');
  });

  it('refuse un solde nul ou négatif, même sans coût estimé', () => {
    expect(balanceGate({ status: 'ok', balance_usd: 0 }, 0)).toBe('PROVIDER_BALANCE_INSUFFICIENT');
    expect(balanceGate({ status: 'ok', balance_usd: -3 }, 0.1)).toBe('PROVIDER_BALANCE_INSUFFICIENT');
  });

  it('refuse un solde inférieur au coût estimé', () => {
    expect(balanceGate({ status: 'ok', balance_usd: 0.2 }, 0.4)).toBe('PROVIDER_BALANCE_INSUFFICIENT');
  });

  it('autorise seulement un solde positif qui couvre le coût', () => {
    expect(balanceGate({ status: 'ok', balance_usd: 0.4 }, 0.4)).toBeNull();
    expect(balanceGate({ status: 'ok', balance_usd: 12 }, 2.5)).toBeNull();
  });

  it('expose le message exact attendu par le propriétaire', () => {
    expect(GENERATION_BLOCKED_MESSAGE).toBe('Génération temporairement indisponible, recharge en cours.');
  });
});
