/**
 * Zernio Phase 6 — création du webhook plateforme observable (31/12/2026) :
 * - l'Edge journalise la création du webhook et chaque échec (action
 *   « webhook » dans le journal des connexions), jamais quand il existe déjà ;
 * - le panneau affiche une alerte visible quand le webhook n'est pas confirmé,
 *   au lieu d'avaler l'échec en silence (best-effort signalé, jamais bloquant) ;
 * - le webhook est revérifié une fois par ouverture quand le profil est actif
 *   (auto-réparation idempotente côté serveur).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (rel: string) => readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

describe('Phase 6 — webhook Zernio : création et échecs journalisés côté Edge', () => {
  it('le bloc ensure journalise la création réussie et les échecs', () => {
    const edge = read('supabase/functions/sorahnex-connect/index.ts');
    const debut = edge.indexOf("act === 'zernio.webhook.ensure'");
    const fin = edge.indexOf('const ws = requireWorkspace()', debut);
    expect(debut).toBeGreaterThan(-1);
    expect(fin).toBeGreaterThan(debut);
    const bloc = edge.slice(debut, fin);
    expect(bloc).toContain('journalWebhook');
    expect(bloc).toContain("'zernio', 'webhook'");
    expect(bloc).toContain('Alertes temps réel non activées');
    expect(bloc).toContain('Alertes temps réel activées automatiquement.');
    expect(bloc).not.toContain('Webhook Zernio');
  });

  it('le webhook existant ne produit aucun journal (pas de bruit à l’ouverture)', () => {
    const edge = read('supabase/functions/sorahnex-connect/index.ts');
    const debut = edge.indexOf("act === 'zernio.webhook.ensure'");
    const existant = edge.indexOf('if (existant)', debut);
    const apresExistant = edge.indexOf('return json(200', existant);
    const segment = edge.slice(existant, apresExistant);
    expect(segment).not.toContain('journalWebhook');
  });
});

describe('Phase 6 — miroir des publications : mise à jour scopée workspace', () => {
  it('miroirPostModule met à jour via bg_update_scoped_module_record (workspace + catégorie)', () => {
    const edge = read('supabase/functions/sorahnex-connect/index.ts');
    const debut = edge.indexOf('async function miroirPostModule');
    const fin = edge.indexOf('async function', debut + 10);
    const corps = edge.slice(debut, fin === -1 ? undefined : fin);
    expect(corps).toContain('bg_update_scoped_module_record');
    expect(corps).toContain("p_category: 'bg2_social_posts'");
    expect(corps).not.toContain("rpc('bg_update_module_record'");
  });
});

describe('Phase 7 — webhooks sortants : URL revalidée et redirections refusées', () => {
  it('dispatchWebhooksSortants applique urlFournisseur avant tout fetch et refuse les redirections', () => {
    const edge = read('supabase/functions/sorahnex-connect/index.ts');
    const debut = edge.indexOf('async function dispatchWebhooksSortants');
    const fin = edge.indexOf('async function traiterWebhook', debut);
    const corps = edge.slice(debut, fin === -1 ? undefined : fin);
    expect(corps).toContain('urlFournisseur(url)');
    expect(corps).toContain("status: 'dead'");
    expect(corps).toContain("redirect: 'error'");
  });
});

describe('Phase 6 — panneau : échec du webhook visible, jamais avalé en silence', () => {
  it('assurerWebhook surface les échecs via alerteWebhook', () => {
    const panneau = read('src/businessgrow/SocialZernio.tsx');
    expect(panneau).toContain('assurerWebhook');
    expect(panneau).toContain('alerteWebhook');
    expect(panneau).toContain('Alertes temps réel indisponibles');
    expect(panneau).toContain('Alertes temps réel non confirmées');
    expect(panneau).not.toContain('(webhook Zernio)');
    expect(panneau).not.toContain("catch { /* best-effort */ }");
  });

  it('l’activation passe par assurerWebhook (best-effort signalé)', () => {
    const panneau = read('src/businessgrow/SocialZernio.tsx');
    expect(panneau).toContain('await assurerWebhook();');
  });

  it('le webhook est revérifié à l’ouverture quand le profil est actif', () => {
    const panneau = read('src/businessgrow/SocialZernio.tsx');
    expect(panneau).toContain('webhookVerifieRef');
    expect(panneau).toContain("etatService !== 'pret' || !profilActif");
  });
});
