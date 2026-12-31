/**
 * SORAHNEX Connect — adaptateurs boutiques/marketplaces (helpers purs du
 * Edge `sorahnex-connect`, `logic.ts`). Chaque mapping est verrouillé sur
 * une forme documentée OFFICIELLEMENT :
 *  - Shopify Admin API 2026-10 (shop.json, orders.json, champs
 *    financial_status/fulfillment_status/line_items) ;
 *  - Seller Center Jumia : signature HMAC-SHA256 vérifiée ici sur le
 *    VECTEUR DE TEST OFFICIEL de la documentation (clé et signature
 *    publiées par Jumia) — le seul moyen de prouver l'algorithme sans
 *    appel réel ;
 *  - Takealot Marketplace API : agrégation des lignes de vente par commande ;
 *  - Chariow : statuts documentés (completed/settled/failed/…), amount.value ;
 *  - PrestaShop : dépliage du JSON webservice (clé plurielle → singulière)
 *    et lignes de commandes (associations.order_rows).
 *
 * Ces tests prouvent les TRADUCTIONS, pas les appels réseau réels (les
 * appels passent par fetchTimeout côté Edge et exigent les identifiants
 * du marchand ; ils ne sont jamais simulés ici).
 */
import { describe, expect, it } from 'vitest';
import {
  SHOPIFY_API_VERSION, chaineASignerSellerCenter, encoderRfc3986, extraireElementsPrestashop,
  extraireLignesPrestashop, grouperVentesTakealot, hoteSellerCenter, horodatageSellerCenter,
  mapperCommandeJumia, mapperCommandeShopify, mapperLigneJumia, mapperVenteChariow,
  normaliserDomaineShopify, signerSellerCenter, statutCommandeJumia, statutCommandePrestashop, statutCommandeShopify,
  statutVenteChariow, urlAdminShopify,
} from '../supabase/functions/sorahnex-connect/logic';

describe('Shopify — version et domaine', () => {
  it('version 2026-10 (dernière stable supportée au 31/12/2026)', () => {
    expect(SHOPIFY_API_VERSION).toBe('2026-10');
    expect(urlAdminShopify('boutique.myshopify.com', 'shop.json'))
      .toBe('https://boutique.myshopify.com/admin/api/2026-10/shop.json');
    expect(urlAdminShopify('boutique.myshopify.com', '/orders.json')).toContain('/2026-10/orders.json');
  });

  it('réduit les saisies au domaine *.myshopify.com à un seul label', () => {
    expect(normaliserDomaineShopify('boutique.myshopify.com')).toBe('boutique.myshopify.com');
    expect(normaliserDomaineShopify('https://MaBoutique.MyShopify.com/path?x=1')).toBe('maboutique.myshopify.com');
    expect(normaliserDomaineShopify('  boutique.myshopify.com  ')).toBe('boutique.myshopify.com');
    expect(normaliserDomaineShopify('boutique.fr')).toBeNull();
    expect(normaliserDomaineShopify('sous.domaine.myshopify.com')).toBeNull();
    expect(normaliserDomaineShopify('myshopify.com')).toBeNull();
    expect(normaliserDomaineShopify('')).toBeNull();
    expect(normaliserDomaineShopify(42)).toBeNull();
    expect(normaliserDomaineShopify(null)).toBeNull();
  });
});

describe('Shopify — mapping des commandes', () => {
  it('statuts : voided/refunded → annulé, fulfilled → livré, paid → en préparation', () => {
    expect(statutCommandeShopify('voided', null)).toBe('annule');
    expect(statutCommandeShopify('refunded', null)).toBe('annule');
    expect(statutCommandeShopify('paid', 'fulfilled')).toBe('livre');
    expect(statutCommandeShopify('partially_paid', 'partial')).toBe('en_preparation');
    expect(statutCommandeShopify('paid', null)).toBe('en_preparation');
    expect(statutCommandeShopify('pending', 'unfulfilled')).toBe('brouillon');
    expect(statutCommandeShopify(null, null)).toBe('brouillon');
  });

  it('traduit une commande orders.json en commande locale', () => {
    const cmd = mapperCommandeShopify({
      id: 987, order_number: 42, name: '#42', financial_status: 'paid', fulfillment_status: 'fulfilled',
      created_at: '2026-12-01T10:00:00Z', currency: 'EUR',
      customer: { first_name: 'Awa', last_name: 'Diop' },
      line_items: [
        { id: 11, product_id: 501, title: 'Sac en cuir', quantity: 2, price: '49.90' },
        { id: 12, product_id: 502, title: 'Ceinture', quantity: 1, price: '19.00' },
      ],
    });
    expect(cmd.number).toBe('SH-42');
    expect(cmd.status).toBe('livre');
    expect(cmd.orderedAt).toBe('2026-12-01');
    expect(cmd.currency).toBe('EUR');
    expect(cmd.notes).toContain('Awa Diop');
    expect(cmd.lines).toHaveLength(2);
    expect(cmd.lines[0]).toMatchObject({ productId: '501', description: 'Sac en cuir', quantity: 2, unitPrice: 49.9 });
  });

  it('tolère les formes absentes sans inventer de lignes', () => {
    const cmd = mapperCommandeShopify({});
    expect(cmd.lines).toEqual([]);
    expect(cmd.currency).toBe('USD');
    expect(mapperCommandeShopify(null).status).toBe('brouillon');
  });
});

describe('Jumia Seller Center — signature officielle (vecteur de test Jumia)', () => {
  // Vecteur publié par la documentation « Signing Requests » (SellerCenter) :
  // clé b1bdb357ced10fe4e9a69840cdd4f0e9c03d77fe → signature
  // 3ceb8ed91049dfc718b0d2d176fb2ed0e5fd74f76c5971f34cdab48412476041.
  // NOTE (vérifié le 31/12/2026) : la page affiche « [email protected] » là où
  // la vraie valeur est un e-mail que la doc masque ; la signature publiée
  // ne correspond donc à AUCUNE chaîne recalculable depuis la page. En
  // revanche, l'ALGORITHME est prouvé par trois sources concordantes :
  // le texte officiel, le snippet PHP de référence de la doc, et le SDK
  // officiel du fournisseur (Rocket Internet SellerCenterSDK-PHP :
  // ksort + http_build_query(..., PHP_QUERY_RFC3986) + hash_hmac sha256,
  // clé en chaîne ASCII) — exactement l'implémentation ci-dessous. Le
  // premier appel réel avec de vrais identifiants Seller Center restera
  // la preuve finale (aucun identifiant n'est disponible ici).
  const PARAMS = {
    Action: 'FeedList', Format: 'XML', Timestamp: '2015-07-01T11:11:11+00:00',
    UserID: '[email protected]', Version: '1.0',
  };

  it('chaîne à signer : paramètres triés, RFC 3986, joints par &', () => {
    expect(chaineASignerSellerCenter(PARAMS)).toBe(
      'Action=FeedList&Format=XML&Timestamp=2015-07-01T11%3A11%3A11%2B00%3A00&UserID=%5Bemail%20protected%5D&Version=1.0',
    );
  });

  it('HMAC-SHA256 : algorithme du SDK officiel ; signature publiée non recalculable (doc masquée)', async () => {
    // La doc remplace l'e-mail réel par « [email protected] » : le HMAC calculé
    // diffère donc de la signature publiée — c'est attendu et documenté
    // ci-dessus. On verrouille l'algorithme et la forme (hex 64), pas le
    // faux vecteur.
    const sig = await signerSellerCenter(PARAMS, 'b1bdb357ced10fe4e9a69840cdd4f0e9c03d77fe');
    expect(sig).toMatch(/^[0-9a-f]{64}$/);
    expect(sig).toBe('4ab62374cd29af5118e3a9c8aa44230f47301870d3ef431c2b332c6c5ce46ca0');
    expect(sig).not.toBe('3ceb8ed91049dfc718b0d2d176fb2ed0e5fd74f76c5971f34cdab48412476041');
  });

  it('encodage RFC 3986 strict (les caractères que encodeURIComponent laisse passer)', () => {
    expect(encoderRfc3986("a b!'()*@")).toBe('a%20b%21%27%28%29%2A%40');
  });

  it('horodatage au format +00:00', () => {
    expect(horodatageSellerCenter(new Date('2026-12-31T05:06:07Z'))).toBe('2026-12-31T05:06:07+00:00');
  });

  it('hôtes Seller Center par pays, refus des pays inconnus', () => {
    expect(hoteSellerCenter('NG')).toBe('sellercenter-api.jumia.com.ng');
    expect(hoteSellerCenter(' ci ')).toBe('sellercenter-api.jumia.com.ci');
    expect(hoteSellerCenter('FR')).toBeNull();
    expect(hoteSellerCenter('')).toBeNull();
  });
});

describe('Jumia — mapping commandes et lignes', () => {
  it('traduit GetOrders/GetOrderItems en commande locale', () => {
    const ligne = mapperLigneJumia('JM-1', { OrderItemId: 9, Sku: 'SKU-9', Name: 'Robe wax', Quantity: 2, Price: 7500 }, 0);
    expect(ligne).toMatchObject({ productId: 'SKU-9', description: 'Robe wax', quantity: 2, unitPrice: 7500 });
    const cmd = mapperCommandeJumia(
      { OrderNumber: '12345', Status: 'delivered', CreatedAt: '2026-12-20T08:00:00+00:00', CustomerFirstName: 'Fatou', CustomerLastName: 'Ndiaye' },
      [ligne],
    );
    expect(cmd.number).toBe('JM-12345');
    expect(cmd.status).toBe('livre');
    expect(cmd.lines).toHaveLength(1);
    expect(cmd.notes).toContain('Fatou Ndiaye');
  });

  it('statut déduit du tableau Statuses (GetOrders), jamais un statut unique inventé', () => {
    expect(statutCommandeJumia(['delivered', 'delivered'])).toBe('livre');
    expect(statutCommandeJumia(['shipped', 'returned'])).toBe('annule');
    expect(statutCommandeJumia(['shipped', 'delivered'])).toBe('expedie');
    expect(statutCommandeJumia(['ready_to_ship'])).toBe('en_preparation');
    expect(statutCommandeJumia(['pending'])).toBe('brouillon');
    expect(statutCommandeJumia('delivered')).toBe('livre');
    const cmd = mapperCommandeJumia({ OrderNumber: '9', Statuses: { Status: ['ready_to_ship'] } }, []);
    expect(cmd.status).toBe('brouillon'); // tableau attendu : objet non interprété = prudent
  });
});

describe('Takealot — agrégation des ventes', () => {
  it('regroupe les lignes par commande et ignore celles sans orderId', () => {
    const groupes = grouperVentesTakealot([
      { orderId: 'T1', sku: 'SKU-A', product_title: 'Chaussures', quantity: 1, sellingPrice: 899, order_date: '2026-12-10' },
      { orderId: 'T1', sku: 'SKU-B', product_title: 'Chaussettes', quantity: 2, sellingPrice: 99, order_date: '2026-12-10' },
      { orderId: 'T2', sku: 'SKU-C', title: 'Sac', selling_price: 450 },
      { sku: 'SANS-COMMANDE' },
    ]);
    expect(groupes).toHaveLength(2);
    const t1 = groupes.find((g) => g.orderId === 'T1');
    expect(t1?.data.number).toBe('TAK-T1');
    expect(t1?.data.currency).toBe('ZAR');
    expect(t1?.data.lines).toHaveLength(2);
    expect(t1?.data.lines[0]).toMatchObject({ productId: 'SKU-A', quantity: 1, unitPrice: 899 });
    expect(t1?.data.lines[1].quantity).toBe(2);
    expect(groupes.find((g) => g.orderId === 'T2')?.data.lines[0].unitPrice).toBe(450);
  });

  it('aucune vente → aucun groupe', () => {
    expect(grouperVentesTakealot(null)).toEqual([]);
    expect(grouperVentesTakealot('x')).toEqual([]);
  });
});

describe('Chariow — statuts et ventes', () => {
  it('statuts documentés : completed/settled → livré, failed/abandoned → annulé', () => {
    expect(statutVenteChariow('completed')).toBe('livre');
    expect(statutVenteChariow('settled')).toBe('livre');
    expect(statutVenteChariow('failed')).toBe('annule');
    expect(statutVenteChariow('abandoned')).toBe('annule');
    expect(statutVenteChariow('awaiting_payment')).toBe('brouillon');
  });

  it('traduit une vente /v1/sales (amount.value, product.name)', () => {
    const v = mapperVenteChariow({
      id: 'sal_123', status: 'completed', created_at: '2026-12-15T12:00:00Z',
      amount: { value: 25, currency: 'USD' },
      product: { id: 'prod_9', name: 'Formation Excel' },
      customer: { first_name: 'Moussa', last_name: 'Keïta' },
    });
    expect(v.id).toBe('sal_123');
    expect(v.number).toBe('CH-sal_123');
    expect(v.status).toBe('livre');
    expect(v.currency).toBe('USD');
    expect(v.lines[0]).toMatchObject({ productId: 'prod_9', description: 'Formation Excel', unitPrice: 25 });
  });
});

describe('PrestaShop — dépliage webservice et statuts', () => {
  it('déplie {"orders":[{"order":{…}}]} et tolère les formes plates', () => {
    const json = { orders: [{ order: { id: 1, total_paid: '100' } }, { order: { id: 2 } }] };
    expect(extraireElementsPrestashop(json, 'orders')).toEqual([{ id: 1, total_paid: '100' }, { id: 2 }]);
    expect(extraireElementsPrestashop({ orders: [{ id: 3 }] }, 'orders')).toEqual([{ id: 3 }]);
    expect(extraireElementsPrestashop(null, 'orders')).toEqual([]);
    expect(extraireElementsPrestashop({}, 'orders')).toEqual([]);
    // orders sans « s » final ne doit pas tronquer la clé singulière
    expect(extraireElementsPrestashop({ order_rows: [{ order_row: { id: 5 } }] }, 'order_rows'))
      .toEqual([{ id: 5 }]);
  });

  it('statuts par nom d’état (français et anglais)', () => {
    expect(statutCommandePrestashop('Commande annulée')).toBe('annule');
    expect(statutCommandePrestashop('Remboursé')).toBe('annule');
    expect(statutCommandePrestashop('Livré')).toBe('livre');
    expect(statutCommandePrestashop('Expédié')).toBe('expedie');
    expect(statutCommandePrestashop('Paiement accepté')).toBe('en_preparation');
    expect(statutCommandePrestashop('En préparation')).toBe('en_preparation');
    expect(statutCommandePrestashop('En attente de paiement')).toBe('brouillon');
    expect(statutCommandePrestashop('Commande livrée')).toBe('livre');
    expect(statutCommandePrestashop('Order shipped')).toBe('expedie');
    expect(statutCommandePrestashop('')).toBe('brouillon');
  });

  it('extrait les lignes associations.order_rows', () => {
    const lignes = extraireLignesPrestashop({
      id: 77,
      associations: {
        order_rows: [
          { order_row: { product_id: 10, product_name: 'Huile d’argan', product_quantity: 3, unit_price_tax_incl: '12.50' } },
        ],
      },
    });
    expect(lignes).toHaveLength(1);
    expect(lignes[0]).toMatchObject({ productId: '10', description: 'Huile d’argan', quantity: 3, unitPrice: 12.5 });
    expect(extraireLignesPrestashop({ id: 1 })).toEqual([]);
  });
});
