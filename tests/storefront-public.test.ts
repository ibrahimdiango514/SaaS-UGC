// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  VITRINE_PAGE_VERSION, chargeDeVitrine, lienPublique, vitrineDepuisPartage,
} from '../src/business/storefront/public';

/**
 * Vitrine publique : page partageable sans backend dédié.
 *
 * Deux risques sont couverts :
 *  1. l'aller-retour — la charge est encodée dans le fragment et relue sans
 *     perte (accents, décimales, produits) ;
 *  2. la fuite — un lien ne contient QUE la vitrine publiée, jamais un secret,
 *     un identifiant de workspace ou de session.
 */

const produits = [
  { name: 'Savon karité', description: 'Savon artisanal au karité pur', price: 1_500, kind: 'produit' },
  { name: 'Consultation', description: 'Conseil en ligne', price: 25_000, kind: 'service' },
  { name: 'Sur devis', description: '', price: null, kind: 'produit' },
];

const vitrine = () => chargeDeVitrine({
  workspaceName: 'Maison Karité',
  headline: 'Savonnerie artisanale',
  description: 'Découvrez notre gamme de produits naturels.',
  contactEmail: 'CONTACT@exemple.fr',
  contactPhone: '+223 76 12 34 56',
  products: produits,
});

describe('Vitrine publique — aller-retour', () => {
  it('relit la vitrine sans perdre les accents ni les produits', () => {
    const lien = lienPublique(vitrine(), 'maison-karite', 'https://sorahnex.test');
    expect(lien.startsWith('https://sorahnex.test/boutique/maison-karite#')).toBe(true);
    const fragment = lien.slice(lien.indexOf('#') + 1);
    const relu = vitrineDepuisPartage(fragment);
    expect(relu).not.toBeNull();
    expect(relu?.workspaceName).toBe('Maison Karité');
    expect(relu?.headline).toBe('Savonnerie artisanale');
    expect(relu?.description).toBe('Découvrez notre gamme de produits naturels.');
    expect(relu?.contactEmail).toBe('contact@exemple.fr');
    expect(relu?.contactPhone).toBe('+223 76 12 34 56');
    expect(relu?.products).toHaveLength(3);
    expect(relu?.products[0]).toMatchObject({ name: 'Savon karité', price: 1_500, kind: 'produit' });
    expect(relu?.products[2].price).toBeNull();
  });

  it('encode l’adresse courte dans le chemin (jamais brut)', () => {
    const lien = lienPublique(vitrine(), 'ma boutique/avec espaces', 'https://sorahnex.test');
    expect(lien).toMatch(/^https:\/\/sorahnex\.test\/boutique\/[^#]+#/);
    expect(lien).not.toContain(' ');
    expect(lien).toContain('ma%20boutique');
  });

  it('produit un lien sans slug (/boutique#…) quand l’adresse est absente', () => {
    const lien = lienPublique(vitrine(), '', 'https://sorahnex.test');
    expect(lien.startsWith('https://sorahnex.test/boutique#')).toBe(true);
  });

  it('ne contient que la vitrine : aucun secret, aucun identifiant', () => {
    const fragment = lienPublique(vitrine(), 'maison-karite', '').split('#')[1];
    const base64 = fragment.replace(/-/g, '+').replace(/_/g, '/');
    const binaire = atob(base64 + '==='.slice((base64.length + 3) % 4));
    const charge = new TextDecoder().decode(Uint8Array.from(binaire, (c) => c.charCodeAt(0)));
    expect(charge).not.toMatch(/token|jwt|session|access_token|apikey|supabase/i);
    expect(charge).not.toMatch(/workspace_id|user_id|storefront:settings/i);
    expect(JSON.parse(charge)).toMatchObject({ v: VITRINE_PAGE_VERSION, w: 'Maison Karité' });
  });
});

describe('Vitrine publique — bornes et refus', () => {
  it('ignore une charge absente, tronquée ou malformée', () => {
    expect(vitrineDepuisPartage('')).toBeNull();
    expect(vitrineDepuisPartage('#nimportequoi')).toBeNull();
    const valide = lienPublique(vitrine(), 'maison-karite', '').split('#')[1];
    expect(vitrineDepuisPartage(valide.slice(0, 12))).toBeNull();
  });

  it('refuse une charge d’une autre version', () => {
    const charge = btoa(JSON.stringify({ v: 99, w: 'X' })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(vitrineDepuisPartage(charge)).toBeNull();
  });

  it('borne le nombre de produits partagés', () => {
    const nombreux = Array.from({ length: 80 }, (_, index) => ({
      name: `Produit ${index}`, description: '', price: 100 + index, kind: 'produit',
    }));
    const lien = lienPublique(chargeDeVitrine({
      workspaceName: 'X', headline: 'X', description: '', contactEmail: '', contactPhone: '', products: nombreux,
    }), 'x', '');
    const relu = vitrineDepuisPartage(lien.split('#')[1]);
    expect(relu?.products).toHaveLength(60);
  });

  it('ignore les produits invalides et le prix non numérique', () => {
    const charge = btoa(JSON.stringify({ v: 1, w: 'X', h: 'X', d: '', e: '', p: '', pa: '', pr: [['Produit', 'd', 'NaN', 'produit']] }))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const relu = vitrineDepuisPartage(charge);
    expect(relu?.products).toHaveLength(1);
    expect(relu?.products[0].price).toBeNull();
  });
});
