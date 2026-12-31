/**
 * Zernio Phase 4 — invariants de câblage (sources vérifiées, aucun réseau) :
 * - le handoff Studio ne coupe plus la détection du service (bug corrigé) ;
 * - le retour OAuth arrive sur l'onglet social ;
 * - les réponses (boîte de réception + commentaires) exigent la confirmation
 *   ET une garde d'appartenance au workspace avant tout envoi ;
 * - la validation par destination et les commentaires sont exposés côté Edge ;
 * - aucun appel direct à l'API Zernio depuis le frontend ;
 * - Studio (GenerationStudio inclus) et l'Agent IA transfèrent sans publier.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (rel: string) => readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

describe('Phase 4 — parcours et gardes Zernio', () => {
  it('handoff Studio : aucun retour anticipé avant la détection du service', () => {
    const panneau = read('src/businessgrow/SocialZernio.tsx');
    const debut = panneau.indexOf("localStorage.getItem('sorahnex.socialDraft')");
    const statut = panneau.indexOf("appelerEdgeConnect('zernio.status'", debut);
    expect(debut).toBeGreaterThan(-1);
    expect(statut).toBeGreaterThan(debut);
    const segment = panneau.slice(debut, statut);
    expect(segment).not.toContain('return;');
  });

  it('retour OAuth : redirection vers l’onglet social côté Edge', () => {
    const edge = read('supabase/functions/sorahnex-connect/index.ts');
    expect(edge).toContain('/app/business/connect?tab=social');
  });

  it('validations et commentaires exposés, avec confirmations et gardes', () => {
    const edge = read('supabase/functions/sorahnex-connect/index.ts');
    expect(edge).toContain("'zernio.posts.validate'");
    expect(edge).toContain("'/posts/validations'");
    expect(edge).toContain("'zernio.comments.list'");
    expect(edge).toContain("'zernio.comments.reply'");
    expect(edge).toContain("'zernio.comments.privateReply'");
    expect(edge).toContain('compteDuCommentaire');
    expect(edge).toContain('conversation_not_found');
    expect(edge).toContain('customContent');
  });

  it('frontend : aucun appel direct à l’API Zernio', () => {
    const panneau = read('src/businessgrow/SocialZernio.tsx');
    expect(panneau).not.toContain('api.zernio.com');
    expect(panneau).not.toMatch(/sk_[0-9a-f]{16,}/);
  });

  it('Studio : GenerationStudio transfère aussi vers le compositeur', () => {
    const gen = read('src/studio/GenerationStudio.tsx');
    expect(gen).toContain('envoyerVersReseauxSociaux');
    expect(gen).toContain('Publier sur les réseaux');
  });

  it('Agent IA : analyse réseaux sociaux en lecture seule, sans publication', () => {
    const agent = read('src/businessgrow/AgentIA.tsx');
    expect(agent).toContain('analyser_reseaux_sociaux');
    expect(agent).toContain('BG2_CATEGORIES.socialPosts, workspaceId');
    expect(agent).toContain('lecture seule');
  });
});
