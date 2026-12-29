/**
 * Zernio Phase 5 — invariants de préparation commerciale (sources vérifiées,
 * aucun réseau, aucune publication réelle) :
 * - la liste des comptes n'est plus filtrée sur `connected` côté serveur :
 *   un compte déconnecté/en pause se propage au miroir local et s'affiche
 *   comme non utilisable, au lieu de rester figé sur `connected` ;
 * - les statuts de compte sont ramenés au vocabulaire local (CHECK SQL) ;
 * - le panneau exclut aussi les comptes `parked` des destinations et
 *   libelle chaque état de compte en français ;
 * - l'Agent IA dépose son brouillon dans le compositeur (même clé que le
 *   handoff Studio) aux deux points d'exécution — jamais d'envoi automatique ;
 * - aucun appel direct Zernio depuis le frontend (clé plateforme serveur).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (rel: string) => readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

describe('Phase 5 — statuts de compte propagés (déconnexion/pause visibles)', () => {
  it('Edge : la liste des comptes n\u2019impose plus le filtre status=connected', () => {
    const edge = read('supabase/functions/sorahnex-connect/index.ts');
    expect(edge).not.toContain('&status=connected');
    expect(edge).toContain('statutCompteNormalise');
    const vocabulaire = edge.slice(edge.indexOf('STATUTS_COMPTE_CONNUS'));
    expect(vocabulaire).toContain("'disconnected'");
    expect(vocabulaire).toContain("'parked'");
    expect(vocabulaire).toContain("'needs_reconnect'");
  });

  it('panneau : un compte en pause (parked) ne peut pas recevoir de publication', () => {
    const panneau = read('src/businessgrow/SocialZernio.tsx');
    expect(panneau).toContain("c.status !== 'parked'");
    expect(panneau).toContain('STATUT_COMPTE_LIBELLES');
    expect(panneau).toContain('En pause');
  });
});

describe('Phase 5 — pont Agent IA → compositeur (préremplissage, jamais d\u2019envoi)', () => {
  it('l\u2019agent écrit le brouillon localStorage aux deux points d\u2019exécution', () => {
    const agent = read('src/businessgrow/AgentIA.tsx');
    expect(agent).toContain('deposerBrouillonCompositeur');
    expect(agent).toContain("op.outil === 'preparer_publication_sociale'");
    expect(agent).toContain("p.outil === 'preparer_publication_sociale'");
    expect(agent).toContain("'sorahnex.socialDraft'");
  });

  it('le compositeur reconnaît la source agent dans sa bannière', () => {
    const panneau = read('src/businessgrow/SocialZernio.tsx');
    expect(panneau).toContain("d.source === 'agent'");
    expect(panneau).toContain('Agent IA');
    const handoff = read('src/studio/socialHandoff.ts');
    expect(handoff).toContain("'agent'");
  });
});

describe('Phase 5 — clé plateforme jamais côté client', () => {
  it('aucune URL Zernio dans le panneau social ni dans l\u2019agent', () => {
    expect(read('src/businessgrow/SocialZernio.tsx')).not.toContain('api.zernio.com');
    expect(read('src/businessgrow/AgentIA.tsx')).not.toContain('api.zernio.com');
  });
});
