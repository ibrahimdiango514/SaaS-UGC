/**
 * Suite commune à TOUS les connecteurs Business Grow (matrice d'audit).
 *
 * Ce fichier protège le mécanisme partagé, pas les réponses réseau :
 *  1. présence des champs obligatoires AVANT tout appel fournisseur — un
 *     formulaire incomplet ne part jamais ;
 *  2. validation de FORME propre à chaque fournisseur (préfixes, motifs,
 *     longueurs documentées), sans forme générique incompatible ;
 *  3. chaque entrée du registre ouvre soit un formulaire réellement câblé
 *     (sonde serveur), soit un état honnête (phase 3 / évaluation) ;
 *  4. les sondes vérifient les endpoints réellement synchronisés, jamais
 *     une ressource décorative ;
 *  5. aucun statut « connecté » n'est écrit avant le dépôt au coffre —
 *     les tests d'isolation et de coffre vivent dans chariow-connect.test.ts
 *     (handler réel de store-connect) et dans les tests migrations.
 *
 * Ces tests sont des contrôles de forme et de câblage en local : ils ne
 * prouvent aucune connexion réelle (aucune clé valide n'est détenue ici).
 */
import { describe, expect, it } from 'vitest';
import {
  CHAMPS_REQUIS_CONNECTEUR,
  validerChampsRequis,
  validerCleChariow,
  validerCleFlutterwave,
  validerClePaystack,
  validerClePrestashop,
  validerCleTakealot,
  validerClesWooCommerce,
  validerIdentifiantsJumia,
  validerJetonShopify,
  validerTokenTelegram,
} from '../supabase/functions/sorahnex-connect/logic';
import { CONNECTORS, connecteurParId } from '../src/connect/registry';

const CLE_LONGUE = (prefixe: string, n = 24) => `${prefixe}${'a'.repeat(Math.max(0, n - prefixe.length))}`;

describe('présence des champs obligatoires (avant tout appel réseau)', () => {
  it('chaque connecteur à formulaire déclare ses champs requis', () => {
    for (const id of ['woocommerce', 'prestashop', 'telegram', 'paystack', 'flutterwave', 'shopify', 'chariow', 'takealot', 'jumia', 'webhooks']) {
      expect(CHAMPS_REQUIS_CONNECTEUR[id]?.length, id).toBeGreaterThan(0);
    }
    // L'agrégateur social n'a aucun champ marchand à saisir.
    expect(CHAMPS_REQUIS_CONNECTEUR.zernio).toEqual([]);
  });

  it('les champs requis correspondent aux champs secrets du registre', () => {
    for (const def of CONNECTORS) {
      if (def.activation === 'evaluation' || def.activation === 'phase3') continue;
      const requis = CHAMPS_REQUIS_CONNECTEUR[def.id] ?? [];
      for (const champ of def.champs.filter((c) => c.required)) {
        expect(requis.some((r) => r.name === champ.name), `${def.id}.${champ.name}`).toBe(true);
      }
    }
  });

  it('un formulaire incomplet est refusé en nommant le champ manquant', () => {
    const res = validerChampsRequis('woocommerce', { url: 'https://boutique.example' });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.message).toContain('Consumer key');
      expect(res.message).toContain('Consumer secret');
    }
    expect(validerChampsRequis('chariow', {}).ok).toBe(false);
    expect(validerChampsRequis('chariow', { api_key: CLE_LONGUE('sk_') }).ok).toBe(true);
    // zernio : aucun champ marchand, jamais bloqué sur la présence.
    expect(validerChampsRequis('zernio', {}).ok).toBe(true);
  });
});

describe('validation de forme par fournisseur', () => {
  it('WooCommerce exige la paire ck_… / secret, sans inversion', () => {
    expect(validerClesWooCommerce(CLE_LONGUE('ck_'), CLE_LONGUE('cs_')).ok).toBe(true);
    expect(validerClesWooCommerce(CLE_LONGUE('cs_'), CLE_LONGUE('ck_')).ok).toBe(false);
    expect(validerClesWooCommerce('', CLE_LONGUE('cs_')).ok).toBe(false);
    expect(validerClesWooCommerce('ck_ courte', CLE_LONGUE('cs_')).ok).toBe(false);
  });

  it('Shopify exige un jeton shpat_… complet', () => {
    expect(validerJetonShopify(CLE_LONGUE('shpat_')).ok).toBe(true);
    expect(validerJetonShopify(CLE_LONGUE('shpss_')).ok).toBe(false);
    expect(validerJetonShopify('shpat_court').ok).toBe(false);
  });

  it('PrestaShop accepte une clé longue sans espace, refuse une clé courte', () => {
    expect(validerClePrestashop('a'.repeat(32)).ok).toBe(true);
    expect(validerClePrestashop('abc').ok).toBe(false);
    expect(validerClePrestashop('cle avec espace').ok).toBe(false);
  });

  it('Chariow exige le préfixe sk_ et une longueur plausible', () => {
    expect(validerCleChariow(CLE_LONGUE('sk_')).ok).toBe(true);
    expect(validerCleChariow(CLE_LONGUE('pk_')).ok).toBe(false);
    expect(validerCleChariow('sk_court').ok).toBe(false);
  });

  it('Telegram exige le format BotFather <id>:<secret>', () => {
    expect(validerTokenTelegram(`123456789:${'A'.repeat(35)}`).ok).toBe(true);
    expect(validerTokenTelegram('jeton-quelconque').ok).toBe(false);
    expect(validerTokenTelegram('').ok).toBe(false);
  });

  it('Paystack distingue clé secrète (sk_…) et clé publique (pk_…)', () => {
    expect(validerClePaystack(CLE_LONGUE('sk_live_')).ok).toBe(true);
    expect(validerClePaystack(CLE_LONGUE('sk_test_')).ok).toBe(true);
    expect(validerClePaystack(CLE_LONGUE('pk_live_')).ok).toBe(false);
  });

  it('Flutterwave exige le préfixe FLWSECK', () => {
    expect(validerCleFlutterwave(CLE_LONGUE('FLWSECK-')).ok).toBe(true);
    expect(validerCleFlutterwave(CLE_LONGUE('FLWPUBK-')).ok).toBe(false);
  });

  it('Takealot accepte une clé de vendeur sans format public imposé', () => {
    expect(validerCleTakealot('cle-vendeur-123456').ok).toBe(true);
    expect(validerCleTakealot('court').ok).toBe(false);
    expect(validerCleTakealot('avec espace').ok).toBe(false);
  });

  it('Jumia exige un pays pris en charge, un identifiant et une clé', () => {
    expect(validerIdentifiantsJumia('NG', 'vendeur@exemple.com', 'cle-longue-123').ok).toBe(true);
    expect(validerIdentifiantsJumia('XX', 'a@b.com', 'cle-longue-123').ok).toBe(false);
    expect(validerIdentifiantsJumia('NG', '', 'cle').ok).toBe(false);
    expect(validerIdentifiantsJumia('NG', 'a@b.com', '').ok).toBe(false);
  });
});

describe('honnêteté du registre (aucun formulaire décoratif)', () => {
  it('chaque connecteur activable a un formulaire câblé sur la sonde serveur', () => {
    for (const def of CONNECTORS) {
      if (def.activation === 'phase3' || def.activation === 'evaluation' || def.authType === 'aggregator') {
        expect(def.champs, def.id).toHaveLength(0);
        continue;
      }
      // Tous les connecteurs passent désormais par le serveur (Telegram
      // inclus) : plus aucun activation 'client_probe' navigateur.
      expect(def.activation, def.id).toBe('backend_pending');
      expect(def.champs.some((c) => c.required), def.id).toBe(true);
    }
  });

  it('les capacités PSP annoncent les notifications vérifiées, pas un import', () => {
    for (const id of ['paystack', 'flutterwave']) {
      const capacites = connecteurParId(id)?.capacites.join(' ') ?? '';
      expect(capacites, id).toMatch(/notifications/i);
      expect(capacites, id.toLowerCase()).not.toContain('remboursements');
    }
  });

  it('les webhooks sortants n’annoncent que l’événement émis', () => {
    const capacites = connecteurParId('webhooks')?.capacites.join(' ') ?? '';
    expect(capacites.toLowerCase()).not.toContain('alertes de stock');
    expect(capacites.toLowerCase()).not.toContain('paiements');
  });
});

describe('sondes sur les endpoints réellement synchronisés', () => {
  it('le code Edge lit les mêmes ressources en sonde et en synchronisation', async () => {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync('supabase/functions/sorahnex-connect/index.ts', 'utf8');
    // PrestaShop : /api/orders (commandes), plus /api/shops décoratif en sonde.
    expect(source).toContain('/api/orders?format=JSON&limit=1');
    expect(source).not.toMatch(/api\/shops\?format=JSON/);
    // WooCommerce : produits (jeton) ET commandes (endpoint synchronisé).
    expect(source).toContain('/wp-json/wc/v3/orders?per_page=1');
    // Shopify : orders.json en sonde principale (read_orders).
    expect(source).toContain("orders.json?limit=1");
    // Takealot / Jumia / Chariow : sondes déjà alignées sur la synchro.
    expect(source).toContain('api.takealot.com');
    expect(source).toContain('/sales');
  });
});
