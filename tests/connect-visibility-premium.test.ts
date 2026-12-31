/**
 * Lot du 31/12/2026 — invisibilité du fournisseur technique, comptes
 * sociaux premium et correctifs Chariow/origine (préparation locale,
 * aucun déploiement) :
 * - le champ « workspace » part bien dans connector.save (cause racine de
 *   l’erreur « Espace de travail manquant » après un test Chariow vert) ;
 * - l’Edge business-grow autorise l’origine de production actuelle ;
 * - aucun libellé client (registre, catalogue social) ne nomme le
 *   fournisseur technique des réseaux sociaux ;
 * - le panneau affiche logo du réseau, nom réel du compte, date de
 *   connexion et un bloc « Gérer » branché sur les sections existantes.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONNECTORS, connecteurParId } from '../src/connect/registry';
import { SOCIAL_PLATFORMS } from '../src/connect/social-platforms';
import { texteClientSansNomFournisseur } from '../src/connect/model';

const racine = path.resolve(import.meta.dirname ?? path.join(process.cwd(), 'tests'), '..');
const lire = (rel: string) => readFileSync(path.join(racine, rel), 'utf8');

describe('correctif Chariow — le workspace part dans l’enregistrement', () => {
  const connect = () => lire('src/businessgrow/Connect.tsx');

  it('connector.save transmet workspaceId (et le test aussi)', () => {
    const source = connect();
    expect(source).toContain("'connector.save', { provider: def.id, workspaceId,");
    expect(source).toContain("'connector.test', { provider: def.id, workspaceId:");
    expect(source).toContain("'connector.disconnect', { provider, workspaceId }");
    expect(source).toContain("'connector.sync', { provider: c.data.provider, workspaceId }");
  });

  it('l’assistant refuse d’enregistrer sans entreprise active', () => {
    expect(connect()).toContain('Aucune entreprise active : impossible d’enregistrer cette connexion');
  });

  it('le registre Chariow annonce les portées réellement vérifiées', () => {
    const chariow = connecteurParId('chariow');
    expect(chariow?.activation).toBe('backend_pending');
    const champ = chariow?.champs.find((c) => c.name === 'api_key');
    expect(champ?.placeholder).toContain('sk_live_');
    expect(champ?.hint).toMatch(/store\.read/);
    expect(champ?.hint).toMatch(/sales\.read/);
    expect(chariow?.etapes.join(' ')).toMatch(/ne commence par « sk_ »|commence par « sk_ »/);
  });

  it('l’Edge vérifie boutique ET ventes, puis ne passe « connected » qu’après le coffre', () => {
    const edge = lire('supabase/functions/sorahnex-connect/index.ts');
    expect(edge).toContain('validerCleChariow(f.api_key');
    expect(edge).toContain("'https://api.chariow.com/v1/store'");
    expect(edge).toContain("'https://api.chariow.com/v1/sales?per_page=1'");
    expect(edge).toMatch(/sales\.read/);
    const save = edge.slice(edge.indexOf("act === 'connector.save'"), edge.indexOf("act === 'connector.disconnect'"));
    expect(save).toContain("p_status: 'pending'");
    expect(save).toContain("p_status: 'connected'");
    expect(save).toContain("'secret_store_failed'");
    expect(save.indexOf("p_status: 'pending'")).toBeLessThan(save.indexOf("p_status: 'connected'"));
    // connector.sync se résout par (workspace, provider), comme disconnect.
    const sync = edge.slice(edge.indexOf("act === 'connector.sync'"));
    expect(sync).toContain('connexionWorkspace(workspaceId, provider)');
  });
});

describe('origine de production — business-grow', () => {
  it('l’origine actuelle et ses aperçus sont dans la liste codée', () => {
    const edge = lire('supabase/functions/business-grow/index.ts');
    expect(edge).toContain("'https://saas-ugc-sorahnex.netlify.app'");
    expect(edge).toContain("'https://deploy-preview-*--saas-ugc-sorahnex.netlify.app'");
    const production = edge.slice(edge.indexOf('const productionOrigins'));
    expect(production).toContain('https://saas-ugc-sorahnex.netlify.app');
  });
});

describe('fournisseur technique invisible pour l’utilisateur', () => {
  it('aucun champ affichable du registre ne le nomme', () => {
    for (const def of CONNECTORS) {
      const visible = [def.nom, def.accroche, ...def.capacites, ...def.etapes, ...def.champs.flatMap((c) => [c.label, c.hint ?? '', c.placeholder ?? ''])].join(' ');
      expect(visible, def.id).not.toMatch(/Zernio/i);
    }
  });

  it('aucun libellé du catalogue social ne le nomme', () => {
    for (const p of SOCIAL_PLATFORMS) {
      const visible = [p.nom, p.accroche, p.selection ?? '', p.restriction ?? '', ...p.operations].join(' ');
      expect(visible, p.slug).not.toMatch(/Zernio/i);
    }
  });

  it('le panneau social n’affiche plus les anciennes phrases du fournisseur', () => {
    const panneau = lire('src/businessgrow/SocialZernio.tsx');
    for (const phrase of [
      'clé API Zernio',
      'profil Zernio',
      'écrans officiels Zernio',
      'Alertes temps réel (webhook Zernio)',
      'Métriques renvoyées par Zernio',
      'Vérification du service Zernio',
    ]) {
      expect(panneau).not.toContain(phrase);
    }
  });

  it('le sanitiseur client neutralise les anciens libellés persistés', () => {
    expect(texteClientSansNomFournisseur('Réseaux sociaux (Zernio)')).toBe('Réseaux sociaux');
    expect(texteClientSansNomFournisseur('Profil Zernio actif')).toBe('espace réseaux sociaux actif');
    expect(texteClientSansNomFournisseur("La clé API Zernio est absente")).toBe('La clé service des réseaux sociaux est absente');
  });
});

describe('comptes sociaux — présentation premium branchée sur les données', () => {
  const panneau = () => lire('src/businessgrow/SocialZernio.tsx');

  it('logo du réseau, avatar, nom réel et date de connexion sont affichés', () => {
    const source = panneau();
    expect(source).toContain('<LogoReseau');
    expect(source).toContain('avatarUrl');
    expect(source).toContain('nomReelCompte');
    expect(source).toContain('dateConnexionCompte');
    expect(source).toContain('Connecté le');
    expect(source).toContain('connectedAt');
  });

  it('plusieurs comptes d’un même réseau sont regroupés et distingués', () => {
    const source = panneau();
    expect(source).toContain('groupesComptes');
    expect(source).toContain('etiquetteCompte(c)');
  });

  it('« Gérer » propose uniquement des actions réelles des sections A–E', () => {
    const source = panneau();
    expect(source).toMatch(/>\s*Gérer\s*<\/button>/);
    expect(source).toContain('Choisir pour une publication');
    expect(source).toContain('Voir les statistiques');
    expect(source).toContain('Ouvrir les messages');
    expect(source).toContain('Reconnecter');
    expect(source).toContain('Déconnecter');
  });

  it('l’Edge enrichit la date de connexion avant renvoi au panneau', () => {
    const edge = lire('supabase/functions/sorahnex-connect/index.ts');
    expect(edge).toContain('connectedAt: str(a.connectedAt');
    expect(edge).toContain('datesLocales.get(c.id)');
  });
});
