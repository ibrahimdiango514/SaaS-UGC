/**
 * Outils « comptes connectés » et génération Studio de l'agent.
 *
 * Ce fichier verrouille le contrat des quatre propositions ajoutées
 * (lister_connexions, synchroniser_connecteur, publier_contenu_social,
 * generer_video_studio) côté normalisation backend — énumérations fermées,
 * niveaux de risque — et les helpers purs d'exécution frontend (choix du
 * compte de publication, libellé de devis, erreur de lien d'auth).
 *
 * Aucun appel réseau : l'exécution réelle (sync, publication, génération)
 * passe par les Edge existantes et n'a lieu qu'après confirmation explicite.
 */
import { describe, expect, it } from 'vitest';
import {
  OUTILS_LECTURE_MODELE,
  OUTILS_MODELE,
  normalizeToolProposalArguments,
  propositionDepuisAppelOutil,
} from '../supabase/functions/business-grow/intelligence';
import {
  choisirComptePublication,
  compteUtilisableAgent,
  libelleDevisStudio,
  type CompteSocialVue,
} from '../src/businessgrow/AgentIA';
import { lireErreurLienAuth } from '../src/pages/AuthCallback';

describe('outils comptes connectés — définitions et risques', () => {
  const noms = OUTILS_MODELE.map((o) => o.name);

  it('les quatre outils sont présentés au modèle', () => {
    for (const nom of ['lister_connexions', 'synchroniser_connecteur', 'publier_contenu_social', 'generer_video_studio']) {
      expect(noms, nom).toContain(nom);
    }
  });

  it('aucun des quatre ne s’exécute sans approbation (hors lectures immédiates)', () => {
    for (const nom of ['lister_connexions', 'synchroniser_connecteur', 'publier_contenu_social', 'generer_video_studio']) {
      expect(OUTILS_LECTURE_MODELE.has(nom), nom).toBe(false);
    }
  });

  it('les niveaux de risque reflètent la sensibilité réelle', () => {
    expect(propositionDepuisAppelOutil('lister_connexions', { summary: 'Vérifier mes connexions' })?.riskLevel).toBe('read_only');
    expect(propositionDepuisAppelOutil('synchroniser_connecteur', { provider: 'woocommerce', summary: 'Sync boutique' })?.riskLevel).toBe('write_requires_approval');
    expect(propositionDepuisAppelOutil('publier_contenu_social', { platform: 'instagram', content: 'Bonjour', summary: 'Publier' })?.riskLevel).toBe('external_publish_requires_approval');
    expect(propositionDepuisAppelOutil('generer_video_studio', { product: 'Huile', angle: 'Lancement', summary: 'Vidéo' })?.riskLevel).toBe('write_requires_approval');
  });

  it('un outil inconnu reste refusé', () => {
    expect(propositionDepuisAppelOutil('publier_partout', { summary: 'x' })).toBeNull();
  });
});

describe('normalisation des arguments (énumérations fermées)', () => {
  it('synchroniser_connecteur ne garde que les connecteurs réellement synchronisables', () => {
    expect(normalizeToolProposalArguments('synchroniser_connecteur', { provider: 'Shopify', summary: 'Sync' }).provider).toBe('shopify');
    expect(normalizeToolProposalArguments('synchroniser_connecteur', { provider: 'wordpress', summary: 'Sync' }).provider).toBe('');
    expect(normalizeToolProposalArguments('synchroniser_connecteur', { summary: 'Sync' }).provider).toBe('');
  });

  it('publier_contenu_social refuse les plateformes non connectables et borne le contenu', () => {
    const refuse = normalizeToolProposalArguments('publier_contenu_social', { platform: 'reddit', content: 'x', summary: 's' });
    expect(refuse.platform).toBe('');
    const snap = normalizeToolProposalArguments('publier_contenu_social', { platform: 'snapchat', content: 'x', summary: 's' });
    expect(snap.platform).toBe('');
    const ok = normalizeToolProposalArguments('publier_contenu_social', {
      platform: 'Instagram', texte: 'a'.repeat(3000), accountId: 'acc-1', summary: 's',
    });
    expect(ok.platform).toBe('instagram');
    expect(ok.accountId).toBe('acc-1');
    expect(String(ok.content).length).toBeLessThanOrEqual(2000);
  });

  it('generer_video_studio conserve brief + modèle + ratio validés seulement', () => {
    const args = normalizeToolProposalArguments('generer_video_studio', {
      product: 'Huile d’argan', angle: 'Lancement', hook: 'Le secret', model_id: 'modele-video-1', preferredRatio: '4:3', summary: 'Vidéo pub',
    });
    expect(args.product).toBe('Huile d’argan');
    expect(args.modeleId).toBe('modele-video-1');
    expect(args.preferredRatio).toBeUndefined();
    const ratio = normalizeToolProposalArguments('generer_video_studio', { product: 'P', angle: 'A', ratio: '9:16', summary: 's' });
    expect(ratio.preferredRatio).toBe('9:16');
  });
});

describe('choix du compte de publication (frontend)', () => {
  const comptes: CompteSocialVue[] = [
    { id: 'ig-1', platform: 'instagram', status: 'connected' },
    { id: 'ig-2', platform: 'instagram', status: 'disconnected' },
    { id: 'tk-1', platform: 'tiktok', status: 'needs_reconnection', needsReconnection: true },
    { id: 'fb-1', platform: 'facebook', status: 'connected' },
  ];

  it('compteUtilisableAgent exclut déconnecté, parqué et à reconnecter', () => {
    expect(compteUtilisableAgent(comptes[0])).toBe(true);
    expect(compteUtilisableAgent(comptes[1])).toBe(false);
    expect(compteUtilisableAgent(comptes[2])).toBe(false);
    expect(compteUtilisableAgent({ id: 'x', platform: 'threads', status: 'parked' })).toBe(false);
  });

  it('choisit le compte utilisable de la plateforme, ou le compte désigné', () => {
    expect(choisirComptePublication(comptes, 'instagram')?.id).toBe('ig-1');
    expect(choisirComptePublication(comptes, 'instagram', 'ig-2')).toBeNull();
    expect(choisirComptePublication(comptes, 'tiktok')).toBeNull();
    expect(choisirComptePublication(comptes, 'youtube')).toBeNull();
    expect(choisirComptePublication(comptes, 'facebook', 'fb-1')?.id).toBe('fb-1');
  });
});

describe('libellé de devis Studio', () => {
  it('affiche crédits, prix FCFA et solde après génération depuis le devis réel', () => {
    const libelle = libelleDevisStudio({ credits: 120, balance: 500, pricing: { price_xof: 6000 } });
    expect(libelle).toContain('120 crédit(s)');
    expect(libelle).toContain('6000 FCFA');
    expect(libelle).toContain('380 crédits');
  });

  it('reste factuel sans prix fournisseur', () => {
    expect(libelleDevisStudio({ credits: 40, balance: 40 })).toContain('solde après génération 0 crédits');
  });
});

describe('lien d’authentification expiré ou invalide', () => {
  it('détecte otp_expired dans le hash', () => {
    expect(lireErreurLienAuth('#access_token=x&type=recovery&error=access_denied&error_code=otp_expired', '')).toContain('expiré');
  });

  it('décode la description d’erreur et couvre les paramètres de recherche', () => {
    const msg = lireErreurLienAuth('', '?error=access_denied&error_description=Email+link+is+invalid');
    expect(msg).toContain('Email link is invalid');
  });

  it('aucune erreur = null (parcours normal inchangé)', () => {
    expect(lireErreurLienAuth('#access_token=x&refresh_token=y&type=recovery', '')).toBeNull();
    expect(lireErreurLienAuth('', '')).toBeNull();
  });
});
