/**
 * SORAHNEX Connect — Phase 0 : invariants du registre et du modèle.
 *
 * Ce que ces tests garantissent :
 * - le catalogue est cohérent (ids uniques, guides présents, secrets signalés) ;
 * - l'activation déclarée de chaque connecteur prioritaire correspond à la
 *   réalité Phase 0 (Telegram testé en direct, boutiques/paiements en attente
 *   du déploiement groupé, webhooks configurables dès aujourd'hui) ;
 * - AUCUN secret ne peut être persisté dans les catégories client
 *   `bg2_connect_*` : les conversions record↔data ne contiennent que des
 *   métadonnées non sensibles, bornées en longueur ;
 * - les catégories respectent le motif SQL `^bg2_[a-z0-9_]{2,60}$` appliqué
 *   par les RPC `module_records` (sinon l'écriture serait rejetée).
 */
import { describe, expect, it } from 'vitest';
import { CONNECTORS, connecteurParId } from '../src/connect/registry';
import {
  CONNECT_CATEGORIES, connectionFromRecord, connectionToData,
  runFromRecord, runToData,
} from '../src/connect/model';

describe('registre des connecteurs', () => {
  it('contient les connecteurs prioritaires avec des ids uniques', () => {
    const ids = CONNECTORS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ['woocommerce', 'prestashop', 'telegram', 'paystack', 'flutterwave', 'webhooks']) {
      expect(ids).toContain(id);
    }
    expect(ids.length).toBeGreaterThanOrEqual(10);
  });

  it('chaque entrée a un guide pas-à-pas ; les connecteurs activables ont des champs', () => {
    for (const c of CONNECTORS) {
      expect(c.nom.length, c.id).toBeGreaterThan(0);
      expect(c.accroche.length, c.id).toBeGreaterThan(10);
      expect(c.etapes.length, c.id).toBeGreaterThanOrEqual(2);
      // Phase 2/3/évaluation : catalogue visible, aucun formulaire encore.
      const activable = c.activation === 'client_probe' || c.activation === 'backend_pending' || c.activation === 'config_only';
      if (activable) {
        expect(c.champs.length, c.id).toBeGreaterThanOrEqual(1);
        expect(c.champs.some((f) => f.required), `${c.id} sans champ requis`).toBe(true);
      }
    }
  });

  it('les champs secrets sont toujours des champs mot de passe', () => {
    for (const c of CONNECTORS) {
      for (const f of c.champs) {
        expect(f.name, `${c.id}.${f.name}`).toMatch(/^[a-z0-9_]+$/);
        if (f.secret) expect(f.kind, `${c.id}.${f.name}`).toBe('password');
      }
    }
  });

  it("l'activation Phase 0 est honnête par connecteur", () => {
    expect(connecteurParId('telegram')?.activation).toBe('client_probe');
    for (const id of ['woocommerce', 'prestashop', 'paystack', 'flutterwave', 'jumia', 'takealot', 'chariow']) {
      expect(connecteurParId(id)?.activation, id).toBe('backend_pending');
    }
    expect(connecteurParId('webhooks')?.activation).toBe('config_only');
    expect(connecteurParId('zernio')?.activation).toBe('phase2');
    expect(connecteurParId('amazon')?.activation).toBe('evaluation');
  });
});

describe('modèle de persistance Phase 0', () => {
  it('les catégories respectent le motif SQL bg2_*', () => {
    for (const cat of Object.values(CONNECT_CATEGORIES)) {
      expect(cat).toMatch(/^bg2_[a-z0-9_]{2,60}$/);
    }
  });

  it('connectionToData ne contient aucune clé à secret', () => {
    const data = connectionToData({
      provider: 'woocommerce', label: 'Ma boutique', status: 'connected',
      externalLabel: 'Ma Boutique', metadata: { hote: 'boutique.example' },
    }, '2026-12-28T00:00:00.000Z');
    const cles = Object.keys(data).join(' ').toLowerCase();
    for (const motif of ['token', 'secret', 'password', 'consumer', 'api_key', 'apikey', 'cle']) {
      expect(cles, motif).not.toContain(motif);
    }
    expect(data.provider).toBe('woocommerce');
    expect(data.createdAt).toBe('2026-12-28T00:00:00.000Z');
  });

  it('connectionFromRecord borne les longueurs et valide le statut', () => {
    const c = connectionFromRecord({
      provider: 'x'.repeat(80), label: 'L', status: 'statut-inventé',
      externalLabel: 'y'.repeat(500), metadata: { ok: 'v', nonTexte: 42 },
    });
    expect(c.provider.length).toBeLessThanOrEqual(40);
    expect(c.externalLabel?.length).toBeLessThanOrEqual(200);
    expect(c.status).toBe('test_ok');
    expect(c.metadata).toEqual({ ok: 'v' });
  });

  it('aller-retour complet connectionToData → connectionFromRecord', () => {
    const aller = connectionToData({
      provider: 'telegram', label: 'Alertes', status: 'test_ok', externalLabel: '@boutique_bot',
    }, '2026-12-28T10:00:00.000Z');
    const retour = connectionFromRecord(aller);
    expect(retour.provider).toBe('telegram');
    expect(retour.status).toBe('test_ok');
    expect(retour.externalLabel).toBe('@boutique_bot');
    expect(retour.createdAt).toBe('2026-12-28T10:00:00.000Z');
  });

  it("runToData/runFromRecord bornent et valident l'action", () => {
    const data = runToData({
      provider: 'woocommerce', connectionLabel: 'Boutique', action: 'sync',
      ok: true, detail: '12 commandes', at: '2026-12-28T10:00:00.000Z',
    });
    const retour = runFromRecord(data);
    expect(retour.action).toBe('sync');
    expect(retour.ok).toBe(true);
    expect(runFromRecord({ action: 'nimporte', ok: 'oui' }).action).toBe('connect');
    expect(runFromRecord({ action: 'nimporte', ok: 'oui' }).ok).toBe(false);
  });
});
