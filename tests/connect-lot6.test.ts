/**
 * SORAHNEX Connect — Lot 6 (préparation) : honnêteté des statuts et
 * révocation réelle à la déconnexion.
 *
 * Ce que ces tests garantissent :
 * - le statut `configured` (« Configurée », historique) ne promet aucune
 *   connexion établie : il existe dans le modèle, est lu depuis les
 *   enregistrements et survit au cycle record↔data ; les webhooks sortants
 *   sont depuis passés par le coffre serveur (émetteur réel) ;
 * - le badge du catalogue Découvrir reflète le statut réel persisté, jamais
 *   un libellé codé en dur ;
 * - la déconnexion d'une connexion établie côté serveur demande sa
 *   révocation à l'Edge (`connector.disconnect`) avant le retrait local, et
 *   l'Edge sait résoudre la connexion par (workspace, provider) quand le
 *   miroir local ne conserve pas l'identifiant serveur ;
 * - le test de connexion renvoie le message réel de la sonde fournisseur.
 *
 * Aucun déploiement, aucune migration appliquée : préparation vérifiée en
 * local uniquement (activation sur autorisation explicite).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CONNECTION_STATUS_LIBELLES, connectionFromRecord, connectionToData,
} from '../src/connect/model';

const racine = path.resolve(import.meta.dirname ?? path.join(process.cwd(), 'tests'), '..');
const lire = (rel: string) => readFileSync(path.join(racine, rel), 'utf8');

describe('statut « configurée » (configuration sans service actif)', () => {
  it('le libellé existe et ne promet aucune connexion établie', () => {
    expect(CONNECTION_STATUS_LIBELLES.configured).toBe('Configurée');
    expect(CONNECTION_STATUS_LIBELLES.connected).toBe('Connectée');
  });

  it('est lu depuis un enregistrement et le cycle record↔data le préserve', () => {
    const brut: Record<string, unknown> = {
      provider: 'webhooks', label: 'Make — commandes', status: 'configured',
      metadata: { hote: 'hook.eu1.make.com' },
    };
    expect(connectionFromRecord(brut).status).toBe('configured');
    const allerRetour = connectionToData(connectionFromRecord(brut), '2026-12-29T00:00:00.000Z');
    expect(allerRetour.status).toBe('configured');
    expect(connectionFromRecord(allerRetour).status).toBe('configured');
  });

  it('un statut inconnu retombe prudemment sur « test_ok » (jamais « connected »)', () => {
    expect(connectionFromRecord({ provider: 'webhooks', label: 'x', status: 'etabli' }).status).toBe('test_ok');
  });

  it('l’assistant webhook passe par le serveur (plus de branche locale)', () => {
    const source = lire('src/businessgrow/Connect.tsx');
    // Plus aucune branche qui enregistrerait une configuration locale seule :
    // les webhooks suivent le chemin backend_pending (test + connector.save),
    // comme les autres fournisseurs.
    expect(source).not.toContain("status: 'configured'");
    expect(source).not.toContain("activation === 'config_only'");
    expect(source).toContain("'connector.save'");
    // Le seul `status: 'connected'` est celui d'un enregistrement réellement
    // confirmé par l'Edge (connector.save réussi) : jamais promis autrement.
    const occurrences = source.split("status: 'connected'").length - 1;
    expect(occurrences).toBe(1);
  });
});

describe('honnêteté de la page Connect', () => {
  it('le badge du catalogue utilise le statut persisté (aucun « Connectée » en dur)', () => {
    const source = lire('src/businessgrow/Connect.tsx');
    expect(source).not.toMatch(/<BadgeStatut\s+texte="Connectée"/);
    expect(source).toContain('CONNECTION_STATUS_LIBELLES[statutFournisseur]');
  });

  it('la déconnexion établie demande la révocation serveur avant le retrait local', () => {
    const source = lire('src/businessgrow/Connect.tsx');
    expect(source).toContain("appelerEdgeConnect('connector.disconnect', { provider, workspaceId })");
    const bloc = source.slice(source.indexOf('const deconnecter'), source.indexOf('const onglets'));
    expect(bloc).toContain("statut === 'connected'");
    // L'appel Edge précède le retrait du miroir local.
    expect(bloc.indexOf("appelerEdgeConnect('connector.disconnect'")).toBeLessThan(bloc.indexOf('connexionsStore.remove(id)'));
  });

  it('après enregistrement, la page relit les connexions (autre instance de useRecords)', () => {
    const source = lire('src/businessgrow/Connect.tsx');
    expect(source).toContain('await connexionsStore.reload();');
  });

  it('le journal de déconnexion ne prétend jamais une révocation non obtenue', () => {
    const source = lire('src/businessgrow/Connect.tsx');
    expect(source).toContain('aucune révocation serveur n’était applicable');
    expect(source).toContain('la révocation côté serveur a échoué');
  });
});

describe('Edge sorahnex-connect (préparation)', () => {
  const edge = () => lire('supabase/functions/sorahnex-connect/index.ts');

  it('connector.test renvoie le message réel de la sonde', () => {
    expect(edge()).toContain('message: r.message');
  });

  it('connector.disconnect résout la connexion par (workspace, provider)', () => {
    const source = edge();
    const bloc = source.slice(source.indexOf("act === 'connector.disconnect'"));
    expect(bloc).toContain('connexionWorkspace(workspaceId, provider)');
    // Toujours scopé : connexion d'un autre workspace = introuvable.
    expect(bloc).toContain("conn.workspace_id !== workspaceId");
  });

  it('aucun secret plateforme n’est renvoyé au navigateur', () => {
    const source = edge();
    expect(source).not.toMatch(/json\(200,[^)]*ZERNIO_API_KEY/);
    expect(source).not.toMatch(/Bearer `\$\{env\('ZERNIO_API_KEY'\)\}`[^`]*url/i);
  });
});
