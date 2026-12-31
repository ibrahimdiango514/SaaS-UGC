/**
 * SORAHNEX Connect — émetteur de webhooks sortants (helpers purs, logic.ts).
 *
 * Contrat verrouillé ici :
 * - signature `X-Sorahnex-Signature: t=<sec>,v1=<hex>` = HMAC-SHA256 du
 *   secret (octets UTF-8) sur `${t}.${corps brut}` — vecteur calculé
 *   indépendamment (Python hmac) et figé ci-dessous ;
 * - relances bornées : 5 tentatives, délais croissants puis capés ;
 * - comparaison du jeton système en temps constant.
 *
 * L'envoi réseau et la file de livraison vivent côté Edge/base (pg_cron +
 * pg_net) ; ce fichier ne prouve que les primitives déterministes.
 */
import { describe, expect, it } from 'vitest';
import {
  LIVRAISON_MAX_TENTATIVES, comparerConstantTemps, prochainDelaiLivraisonMs, signerWebhookSortant,
} from '../supabase/functions/sorahnex-connect/logic';

describe('signature des webhooks sortants', () => {
  it('vecteur HMAC-SHA256 figé (calcul indépendant)', async () => {
    const sig = await signerWebhookSortant(
      'test-secret-sorahnex', 1700000000, '{"event":"bg.commande","record_id":"123"}',
    );
    expect(sig).toBe('40422b5c7e07d58f8c4038b02524b94251be6ceed0b1d6fb6c7519942d35858b');
  });

  it('change avec le corps, l’horodatage et le secret', async () => {
    const base = await signerWebhookSortant('s1', 1700000000, 'corps');
    expect(await signerWebhookSortant('s1', 1700000000, 'autre-corps')).not.toBe(base);
    expect(await signerWebhookSortant('s1', 1700000001, 'corps')).not.toBe(base);
    expect(await signerWebhookSortant('s2', 1700000000, 'corps')).not.toBe(base);
    expect(base).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('relances bornées', () => {
  it('délais croissants 1 min → 5 min → 30 min → 2 h → 12 h', () => {
    expect(prochainDelaiLivraisonMs(0)).toBe(60_000);
    expect(prochainDelaiLivraisonMs(1)).toBe(300_000);
    expect(prochainDelaiLivraisonMs(2)).toBe(1_800_000);
    expect(prochainDelaiLivraisonMs(3)).toBe(7_200_000);
    expect(prochainDelaiLivraisonMs(4)).toBe(43_200_000);
  });

  it('capé au-delà, jamais négatif ni infini', () => {
    expect(prochainDelaiLivraisonMs(5)).toBe(43_200_000);
    expect(prochainDelaiLivraisonMs(99)).toBe(43_200_000);
    expect(prochainDelaiLivraisonMs(-3)).toBe(60_000);
  });

  it('plafond de tentatives', () => {
    expect(LIVRAISON_MAX_TENTATIVES).toBe(5);
  });
});

describe('jeton système (comparaison à temps constant)', () => {
  it('égal / différent / longueurs différentes', () => {
    expect(comparerConstantTemps('abc-123', 'abc-123')).toBe(true);
    expect(comparerConstantTemps('abc-123', 'abc-124')).toBe(false);
    expect(comparerConstantTemps('abc', 'abcd')).toBe(false);
    expect(comparerConstantTemps('', '')).toBe(true);
    expect(comparerConstantTemps('', 'x')).toBe(false);
  });
});
