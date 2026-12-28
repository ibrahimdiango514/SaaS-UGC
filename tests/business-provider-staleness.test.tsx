// @vitest-environment jsdom
// Reconstruction Business Grow (28 déc. 2026) : l'écran historique qui affichait
// l'alerte d'expiration des fournisseurs a été retiré avec l'ancien workspace.
// La règle métier (fenêtre de 24 h) reste testée ici depuis le registre partagé.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { providersNeedingVerification } from '../src/business/ai/registry';
import type { BusinessProviderStatus } from '../src/business/api';



const NOW = Date.parse('2026-11-11T22:00:00.000Z');

/**
 * Forme réellement renvoyée par `{action:'status'}` quand le dernier contrôle a
 * plus de 24 h : l'Edge Function expose alors `unverified` + `enabled: false`
 * alors que la base garde `enabled = true`.
 */
function staleStatus(overrides: Partial<BusinessProviderStatus> = {}): BusinessProviderStatus {
  return status({
    enabled: false,
    status: 'unverified',
    checked_at: '2026-11-10T18:55:21.962Z',
    verified_model_keys: [],
    ...overrides,
  });
}

function status(overrides: Partial<BusinessProviderStatus>): BusinessProviderStatus {
  return {
    provider_key: 'groq',
    display_name: 'Groq',
    enabled: true,
    status: 'available',
    config_status: 'configured',
    checked_at: '2026-11-11T21:00:00.000Z',
    verified_model_keys: ['openai/gpt-oss-120b'],
    ...overrides,
  };
}

// L'horloge est figée (Date seulement, les minuteries restent réelles) : sans
// cela, les contrôles « récents » des jeux de données finissent par dépasser
// 24 h d'ancienneté réelle et les tests de rendu échouent avec le temps.
beforeEach(() => { vi.useFakeTimers({ now: NOW, toFake: ['Date'] }); });
afterEach(() => { vi.useRealTimers(); });

describe('Validité réelle des contrôles fournisseur (24 h côté SQL)', () => {
  it('signale un fournisseur configuré dont le contrôle a expiré', () => {
    const stale = providersNeedingVerification([staleStatus()], NOW);
    expect(stale.map((provider) => provider.provider_key)).toEqual(['groq']);
  });

  it('ne signale rien quand le contrôle est récent', () => {
    expect(providersNeedingVerification([status({ checked_at: '2026-11-11T21:00:00.000Z' })], NOW)).toHaveLength(0);
  });

  it('signale un fournisseur configuré jamais contrôlé', () => {
    expect(providersNeedingVerification([status({ checked_at: null })], NOW)).toHaveLength(1);
  });

  it('ignore les fournisseurs non configurés et MuAPI (hors périmètre)', () => {
    const stale = providersNeedingVerification([
      status({ provider_key: 'gemini', config_status: 'missing', checked_at: null }),
      status({ provider_key: 'muapi', checked_at: null }),
    ], NOW);
    expect(stale).toHaveLength(0);
  });

  it('gère un statut absent sans erreur', () => {
    expect(providersNeedingVerification(null, NOW)).toEqual([]);
  });
});
