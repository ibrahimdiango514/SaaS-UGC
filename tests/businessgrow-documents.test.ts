import { describe, expect, it } from 'vitest';
import {
  SEUIL_RELANCE_DEVIS_JOURS, categorieSuiviDevis, consultationReelle,
  evenementDocumentFromRecord, evenementDocumentToData, evenementsPourDocument,
  joursSansReponseDevis, lignesSuiviDevis,
  partageFromRecord, type EnregistrementPartage, type EvenementDocument,
} from '../src/businessgrow/model';
import type { Quote } from '../src/business/sales/model';
import { jetonDepuisFragment, lienPartageSecurise } from '../src/business/sales/shareApi';
import { nextNumber } from '../src/business/sales/model';

function partage(partiel: Partial<EnregistrementPartage>): EnregistrementPartage {
  return {
    id: 'p1', documentKind: 'devis', documentId: 'd1', documentNumber: 'DEV-2026-0001',
    mode: 'fragment', shareId: '', creeLe: '2026-12-01T10:00:00Z', vues: null,
    premierApercuLe: '', dernierApercuLe: '', reponse: '', reponduLe: '',
    ...partiel,
  };
}
function evenement(partiel: Partial<EvenementDocument>): EvenementDocument {
  return {
    id: 'e1', documentKind: 'devis', documentId: 'd1', documentNumber: 'DEV-2026-0001',
    type: 'cree', detail: '', date: '2026-12-01T10:00:00Z', auteur: 'Propriétaire',
    ...partiel,
  };
}

describe('Consultation réelle — jamais déduite d’un lien fragment', () => {
  it('un partage fragment seul ne produit aucun « consulté »', () => {
    const rep = consultationReelle([partage({ mode: 'fragment' })], 'devis', 'd1');
    expect(rep.consulte).toBe(false);
    expect(rep.vues).toBe(0);
  });

  it('un partage sécurisé sans aperçu enregistré n’est pas consulté', () => {
    const rep = consultationReelle([partage({ mode: 'securise', shareId: 's1', vues: 0 })], 'devis', 'd1');
    expect(rep.consulte).toBe(false);
  });

  it('un partage sécurisé avec premier aperçu horodaté est consulté, vues cumulées', () => {
    const rep = consultationReelle([
      partage({ id: 'p1', mode: 'securise', shareId: 's1', vues: 2, premierApercuLe: '2026-12-02T09:00:00Z', dernierApercuLe: '2026-12-03T09:00:00Z' }),
      partage({ id: 'p2', mode: 'securise', shareId: 's2', vues: 1, premierApercuLe: '2026-12-01T08:00:00Z', dernierApercuLe: '2026-12-01T08:00:00Z' }),
      partage({ id: 'p3', documentId: 'autre-doc', mode: 'securise', shareId: 's3', vues: 9, premierApercuLe: '2026-12-01T08:00:00Z' }),
    ], 'devis', 'd1');
    expect(rep.consulte).toBe(true);
    expect(rep.dernierApercuLe).toBe('2026-12-03T09:00:00Z');
    expect(rep.vues).toBe(3);
  });
});

describe('Historique des documents', () => {
  it('filtre par document et trie chronologiquement', () => {
    const evs = [
      evenement({ id: 'e2', type: 'envoye', date: '2026-12-02T10:00:00Z' }),
      evenement({ id: 'e1', type: 'cree', date: '2026-12-01T10:00:00Z' }),
      evenement({ id: 'e3', documentId: 'autre', date: '2026-12-01T09:00:00Z' }),
    ];
    expect(evenementsPourDocument(evs, 'devis', 'd1').map((e) => e.id)).toEqual(['e1', 'e2']);
  });

  it('mappe les enregistrements bruts sans inventer de champs', () => {
    const e = evenementDocumentFromRecord({
      id: 'e9',
      data: { documentKind: 'facture', documentId: 'f1', documentNumber: 'FAC-2026-0003', type: 'paiement', detail: 'Paiement de 1000', date: '2026-12-05T10:00:00Z' },
    });
    expect(e.type).toBe('paiement');
    expect(e.auteur).toBe('');
    const p = partageFromRecord({ id: 'p9', data: { documentKind: 'devis', mode: 'fragment' } });
    expect(p.vues).toBeNull();
    expect(p.premierApercuLe).toBe('');
  });
});

describe('Liens de partage sécurisés', () => {
  it('aller-retour jeton dans le fragment', () => {
    const lien = lienPartageSecurise('tok-abc123XYZ_-' + 'a'.repeat(24), 'https://exemple.ml');
    expect(lien).toContain('/partage/document#s=');
    const fragment = lien.slice(lien.indexOf('#'));
    expect(jetonDepuisFragment(fragment)).toBe('tok-abc123XYZ_-' + 'a'.repeat(24));
  });

  it('rejette les fragments qui ne sont pas des jetons', () => {
    expect(jetonDepuisFragment('#eyJ2IjoxfQ')).toBeNull();
    expect(jetonDepuisFragment('#s=trop-court')).toBeNull();
    expect(jetonDepuisFragment('')).toBeNull();
  });
});

describe('Numérotation des documents', () => {
  it('séquence par type et par année, sans collision avec l’existant', () => {
    const existants = ['DEV-2026-0001', 'DEV-2026-0007', 'FAC-2026-0003', 'DEV-2025-0099'];
    expect(nextNumber('devis', existants, new Date('2026-06-01T00:00:00Z'))).toBe('DEV-2026-0008');
    expect(nextNumber('facture', existants, new Date('2026-06-01T00:00:00Z'))).toBe('FAC-2026-0004');
    expect(nextNumber('commande', [], new Date('2026-06-01T00:00:00Z'))).toBe('CMD-2026-0001');
  });
});


function devisTest(partiel: Partial<Quote>): Quote {
  return {
    id: 'q1', number: 'DEV-2026-0001', contactId: 'c1', status: 'envoye',
    issuedAt: '2026-12-01', expiresAt: '2026-12-31', terms: '', notes: '',
    currency: 'XOF',
    lines: [{ id: 'l1', productId: '', description: 'Riz', quantity: 2, unitPrice: 18500, discountPct: 0, taxPct: 0 }],
    orderId: '', createdAt: '2026-12-01T09:00:00Z', updatedAt: '2026-12-20T09:00:00Z',
    ...partiel,
  };
}

describe('Suivi des devis envoyés sans réponse', () => {
  const AUJOURD_HUI = '2026-12-25';

  it('attend le seuil avant de proposer la relance', () => {
    // updatedAt = 20/12, aujourd'hui 25/12 → 5 jours ≥ seuil
    expect(SEUIL_RELANCE_DEVIS_JOURS).toBe(3);
    expect(joursSansReponseDevis(devisTest({}), AUJOURD_HUI)).toBe(5);
    expect(categorieSuiviDevis(devisTest({}), AUJOURD_HUI)).toBe('a_relancer');
    // marquage envoyé il y a 1 jour → en attente
    expect(categorieSuiviDevis(devisTest({ updatedAt: '2026-12-24T09:00:00Z' }), AUJOURD_HUI)).toBe('en_attente');
  });

  it('classe les statuts répondus et expirés depuis les données réelles', () => {
    expect(categorieSuiviDevis(devisTest({ status: 'accepte' }), AUJOURD_HUI)).toBe('accepte');
    expect(categorieSuiviDevis(devisTest({ status: 'converti' }), AUJOURD_HUI)).toBe('accepte');
    expect(categorieSuiviDevis(devisTest({ status: 'refuse' }), AUJOURD_HUI)).toBe('refuse');
    expect(categorieSuiviDevis(devisTest({ status: 'brouillon' }), AUJOURD_HUI)).toBe('brouillon');
    // envoyé mais validité dépassée → expiré, même si le seuil n'est pas atteint serait faux ici (5 j) :
    expect(categorieSuiviDevis(devisTest({ expiresAt: '2026-12-24' }), AUJOURD_HUI)).toBe('expire');
    // expiré récent : 1 jour sans réponse mais validité dépassée → expire prime sur en_attente
    expect(categorieSuiviDevis(devisTest({ updatedAt: '2026-12-24T09:00:00Z', expiresAt: '2026-12-20' }), AUJOURD_HUI)).toBe('expire');
    // statut expire explicite
    expect(categorieSuiviDevis(devisTest({ status: 'expire' }), AUJOURD_HUI)).toBe('expire');
  });

  it('jours sans réponse : jamais négatif, repli sur issuedAt', () => {
    expect(joursSansReponseDevis(devisTest({ updatedAt: '2026-12-26T09:00:00Z' }), AUJOURD_HUI)).toBe(0);
    expect(joursSansReponseDevis(devisTest({ updatedAt: '', issuedAt: '2026-12-22' }), AUJOURD_HUI)).toBe(3);
    expect(joursSansReponseDevis(devisTest({ updatedAt: '', issuedAt: '' }), AUJOURD_HUI)).toBeNull();
  });

  it('lignes triées pour la relance, avec le total calculé des lignes', () => {
    const lignes = lignesSuiviDevis([
      devisTest({ id: 'q-recent', number: 'DEV-2026-0002', updatedAt: '2026-12-24T09:00:00Z' }),
      devisTest({ id: 'q-vieux', number: 'DEV-2026-0003' }),
      devisTest({ id: 'q-accepte', number: 'DEV-2026-0004', status: 'accepte' }),
    ], AUJOURD_HUI);
    expect(lignes.map((l) => l.quote.id)).toEqual(['q-vieux', 'q-recent', 'q-accepte']);
    expect(lignes[0].total).toBe(37000);
    expect(lignes[0].joursSansReponse).toBe(5);
  });

  it('l’événement « relance » survit à l’aller-retour record ↔ données', () => {
    const donnees = evenementDocumentToData({
      documentKind: 'devis', documentId: 'q1', documentNumber: 'DEV-2026-0001',
      type: 'relance', detail: 'Relance copiée via WhatsApp', date: '2026-12-25T10:00:00Z', auteur: 'Propriétaire',
    });
    const relise = evenementDocumentFromRecord({ id: 'e9', data: donnees });
    expect(relise.type).toBe('relance');
    expect(relise.detail).toContain('copiée');
  });
});
