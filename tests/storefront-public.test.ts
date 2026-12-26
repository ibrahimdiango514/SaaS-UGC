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

describe('Vitrine publique — limites d’URL et stabilité du lien', () => {
  it('reste sous le seuil pour une vitrine réaliste', () => {
    const lien = lienPublique(vitrine(), 'maison-karite', 'https://sorahnex.test');
    expect(lien.length).toBeLessThan(2_000);
  });

  it('dépasse le seuil avec 60 produits remplis — l’interface doit le dire', () => {
    const nombreux = Array.from({ length: 60 }, (_, index) => ({
      name: `Produit ${index} — ${'x'.repeat(180)}`,
      description: `Description détaillée du produit numéro ${index} ${'y'.repeat(380)}`,
      price: 1_500 + index, kind: 'produit',
    }));
    const lien = lienPublique(chargeDeVitrine({
      workspaceName: 'Maison Karité — Coopérative artisanale locale',
      headline: 'Savonnerie artisanale et soins naturels pour votre rituel maison',
      description: 'Découvrez notre gamme complète. '.repeat(4),
      contactEmail: 'contact@exemple.test',
      contactPhone: '+223 76 12 34 56',
      products: nombreux,
    }), 'maison-karite', 'https://sorahnex.test');
    // Constat : elle dépasse le seuil de transmission mobile → l'interface doit alerter.
    expect(lien.length).toBeGreaterThan(2_000);
  });

  it('conserve l’horodatage de PUBLICATION, pas l’heure du clic', () => {
    const charge = chargeDeVitrine({
      workspaceName: 'Maison Karité', headline: 'H', description: 'D',
      contactEmail: 'a@b.fr', contactPhone: '',
      publishedAt: '2026-11-01T08:00:00.000Z',
      products: [],
    });
    expect(charge.publishedAt).toBe('2026-11-01T08:00:00.000Z');
    // Sans date explicite, on retombe sur l'heure du jour (défaut documenté).
    const charge2 = chargeDeVitrine({
      workspaceName: 'X', headline: 'H', description: '', contactEmail: '', contactPhone: '', products: [],
    });
    expect(new Date(charge2.publishedAt).getTime()).not.toBeNaN();
  });

  it('ne modifie jamais le lien d’origine : chaque lien est une photographie', () => {
    const premier = lienPublique(chargeDeVitrine({
      workspaceName: 'X', headline: 'Ancien titre', description: '', contactEmail: '', contactPhone: '',
      publishedAt: '2026-11-01T08:00:00.000Z', products: [],
    }), 'maison-karite', 'https://sorahnex.test');
    const nouveau = lienPublique(chargeDeVitrine({
      workspaceName: 'X', headline: 'Nouveau titre', description: '', contactEmail: '', contactPhone: '',
      publishedAt: '2026-11-02T08:00:00.000Z', products: [],
    }), 'maison-karite', 'https://sorahnex.test');
    expect(premier).not.toBe(nouveau);
    // Le lien d'origine contient toujours l'ANCIEN titre — c'est la limite du partage par lien.
    const relu = vitrineDepuisPartage(premier.split('#')[1]);
    expect(relu?.headline).toBe('Ancien titre');
  });

  it('survit à un contenu contenant du HTML/JavaScript : l’encodage le relit tel quel', () => {
    const payload = chargeDeVitrine({
      workspaceName: '<img src=x onerror=alert(1)>',
      headline: '<script>alert(1)</script>',
      description: '<a href="javascript:alert(1)">cliquez</a>',
      contactEmail: 'a@b.fr', contactPhone: '',
      products: [{ name: '<img src=x onerror=alert(1)>', description: '<b>gras</b>', price: 1, kind: 'produit' }],
    });
    const relu = vitrineDepuisPartage(lienPublique(payload, 'x', '').split('#')[1]);
    // La charge relit les chaînes SANS exécution : le rendu React échappe,
    // l'HTML exporté échappe avec `escape()` — vérifier que le payload est stable.
    expect(relu?.headline).toBe('<script>alert(1)</script>');
    expect(relu?.products[0].name).toBe('<img src=x onerror=alert(1)>');
    expect(relu?.workspaceName).toBe('<img src=x onerror=alert(1)>');
  });

  it('un lien tronqué par la messagerie échoue proprement au lieu de corrompre', () => {
    const complet = lienPublique(vitrine(), 'maison-karite', '').split('#')[1];
    // Coupe un fragment (comme le fait une messagerie) : la charge devient
    // invalide et la page doit afficher son état d'attente, jamais un rendu partiel.
    const tronque = complet.slice(0, Math.floor(complet.length / 2));
    expect(vitrineDepuisPartage(tronque)).toBeNull();
  });
});
