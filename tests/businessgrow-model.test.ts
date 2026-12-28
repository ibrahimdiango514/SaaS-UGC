import { describe, expect, it } from 'vitest';
import {
  analyserDemandes, calculerKpis, calculerSentinelle, chiffresTelephone, concordancePreuve, construireBriefing,
  consommationVehicule, demandeFromRecord, ecartCloture, fiabiliteFournisseurs, listePiecesJointes, memeTelephone,
  normaliserTelephone, preuveFromRecord, produitsDormants, produitsSousSeuil,
  resumeParrainages, resumeProduction, soldeAccord, telephoneValide, trierTournee,
  type BGData, type DemandeEntrante,
} from '../src/businessgrow/model';
import { prevoirTresorerie, type EntreePrevision } from '../src/business/cash/prevision';

function bgData(partiel: Partial<BGData> = {}): BGData {
  return {
    contacts: [], opportunities: [], tasks: [], invoices: [], orders: [], receivables: [],
    payments: [], promises: [], expenses: [], products: [], movements: [], suppliers: [],
    purchases: [], receipts: [], demandes: [], rendezVous: [], production: [], accords: [],
    clotures: [], parrainages: [], ...partiel,
  };
}

describe('Répondre d\'abord — analyse des demandes', () => {
  it('trie les demandes en attente de la plus ancienne et calcule le délai médian', () => {
    const demandes: DemandeEntrante[] = [
      { id: '1', nom: 'A', telephone: '', canal: 'WhatsApp', message: '', statut: 'en_attente', resultat: '', creeLe: '2026-12-28T08:00:00Z', reponduLe: '', contactId: '', piecesJointes: [] },
      { id: '2', nom: 'B', telephone: '', canal: 'Appel', message: '', statut: 'repondu', resultat: '', creeLe: '2026-12-28T08:00:00Z', reponduLe: '2026-12-28T08:10:00Z', contactId: '', piecesJointes: [] },
      { id: '3', nom: 'C', telephone: '', canal: 'Appel', message: '', statut: 'conclu', resultat: '', creeLe: '2026-12-28T09:00:00Z', reponduLe: '2026-12-28T09:30:00Z', contactId: '', piecesJointes: [] },
    ];
    const analyse = analyserDemandes(demandes);
    expect(analyse.enAttente.map((d) => d.id)).toEqual(['1']);
    expect(analyse.delaiMedianMinutes).toBe(20);
    expect(analyse.total).toBe(3);
  });
});

describe('Coffre-fort de preuves — concordance', () => {
  it('signale les champs manquants sans prétendre de vérification opérateur', () => {
    const complet = concordancePreuve({
      id: 'p', type: 'paiement', reference: 'OM-1', montant: 5000, devise: 'XOF',
      expediteur: 'Aïcha', destinataire: 'Boutique', description: '', datePreuve: '2026-12-28', creeLe: '', piecesJointes: [],
    });
    expect(complet.niveau).toBe('complete');
    const partiel = concordancePreuve({
      id: 'p', type: 'paiement', reference: '', montant: null, devise: 'XOF',
      expediteur: 'Aïcha', destinataire: '', description: '', datePreuve: '', creeLe: '', piecesJointes: [],
    });
    expect(partiel.niveau).toBe('incomplete');
    expect(partiel.manquants).toContain('référence');
  });
});

describe('Caisse sous contrôle — écart de clôture', () => {
  it('calcule l\'écart déclaré moins attendu, null quand une valeur manque', () => {
    expect(ecartCloture({ id: 'c', date: '2026-12-28', employe: 'Moussa', attendu: 100000, declare: 98500, devise: 'XOF', note: '', creeLe: '', piecesJointes: [] })).toBe(-1500);
    expect(ecartCloture({ id: 'c', date: '2026-12-28', employe: 'Moussa', attendu: null, declare: 98500, devise: 'XOF', note: '', creeLe: '', piecesJointes: [] })).toBeNull();
  });
});

describe('Tournée commerciale — ordre par zone', () => {
  it('trie par zone puis met les visites faites en fin de zone', () => {
    const visites = trierTournee([
      { id: '1', jour: '2026-12-28', contactId: '', nom: 'B', zone: 'Marché', repere: '', ville: '', statut: 'planifiee', commandeRef: '', encaissement: null, note: '', piecesJointes: [] },
      { id: '2', jour: '2026-12-28', contactId: '', nom: 'A', zone: 'Gare', repere: '', ville: '', statut: 'planifiee', commandeRef: '', encaissement: null, note: '', piecesJointes: [] },
      { id: '3', jour: '2026-12-28', contactId: '', nom: 'C', zone: 'Marché', repere: '', ville: '', statut: 'faite', commandeRef: '', encaissement: 1000, note: '', piecesJointes: [] },
    ]);
    expect(visites.map((v) => v.id)).toEqual(['2', '1', '3']);
  });
});

describe('Sentinelle trésorerie', () => {
  const entree: EntreePrevision = { aujourdhui: '2026-12-28', devise: 'XOF', tresorerieActuelle: 10000, creances: [
    { id: 'c1', reference: 'F-9', solde: 20000, devise: 'XOF', echeance: '2026-12-20', joursDeRetard: 8, statut: 'en_retard' },
  ], depenses: [
    { id: 'd1', label: 'Grande dépense', montant: 50000, date: '2026-12-30', statut: 'engagee', recurrence: 'aucune' },
  ] };
  it('détecte un trou proche et propose des leviers chiffrés', () => {
    const prevision = prevoirTresorerie(entree, 8);
    const s = calculerSentinelle(prevision, entree);
    expect(s.niveau).toBe('critique');
    expect(s.joursEstimes).toBe(0);
    expect(s.actions.length).toBeGreaterThan(0);
  });
  it('dit « sans données » plutôt qu\'un faux zéro quand tout est vide', () => {
    const vide: EntreePrevision = { aujourdhui: '2026-12-28', devise: 'XOF', tresorerieActuelle: 0, creances: [], depenses: [] };
    const s = calculerSentinelle(prevoirTresorerie(vide, 8), vide);
    expect(s.niveau).toBe('sans_donnees');
    expect(s.joursEstimes).toBeNull();
  });
});

describe('Rupture zéro et dormants (dérivés des mouvements)', () => {
  const produit = (extra: Record<string, unknown>) => ({
    id: 'p1', name: 'Riz', sku: 'R1', category: '', kind: 'produit', description: '', price: 1000, cost: 700,
    unit: 'sac', active: true, trackStock: true, initialStock: 10, lowStockThreshold: 5,
    createdAt: '2026-01-01T00:00:00.000Z', ...extra,
  }) as never;
  const mouvement = (quantity: number, occurredAt: string) => ({
    id: `m${quantity}-${occurredAt}`, productId: 'p1', type: quantity >= 0 ? 'entree' : 'sortie',
    quantity, reason: '', reference: '', occurredAt, orderId: '', lineId: '', createdAt: occurredAt,
  }) as never;

  it('signale le produit passé sous le seuil après une sortie', () => {
    const sous = produitsSousSeuil([produit({})], [mouvement(-8, '2026-12-20')]);
    expect(sous).toHaveLength(1);
    expect(sous[0].niveau).toBe('faible');
    expect(sous[0].stock).toBe(2);
  });

  it('détecte un dormant sans vente facturée depuis plus de 60 jours avec sa valeur', () => {
    const dormants = produitsDormants([produit({})], [mouvement(0, '2026-01-02')], [], 60, '2026-12-28');
    expect(dormants).toHaveLength(1);
    expect(dormants[0].valeurImmobilisee).toBe(7000);
  });
});

describe('Fiabilité fournisseurs', () => {
  it('compte retards et livraisons partielles par fournisseur', () => {
    const fournisseur = { id: 'f1', name: 'Sud Négoce', contactName: '', phone: '', email: '', address: '', city: '', country: '', category: '', notes: '', status: 'actif', createdAt: '' } as never;
    const achat = (status: string, expectedAt: string, receivedAt: string) => ({
      id: `a-${status}-${expectedAt}`, number: 'ACH-1', supplierId: 'f1', status, orderedAt: '2026-12-01',
      expectedAt, receivedAt, notes: '', currency: 'XOF', lines: [], expenseId: '', createdAt: '2026-12-01',
    }) as never;
    const fiab = fiabiliteFournisseurs([fournisseur], [
      achat('recu', '2026-12-05', '2026-12-10'),
      achat('recu_partiel', '2026-12-20', '2026-12-21'),
    ], '2026-12-28');
    expect(fiab[0].commandes).toBe(2);
    expect(fiab[0].recues).toBe(1);
    expect(fiab[0].partielles).toBe(1);
    expect(fiab[0].enRetard).toBe(2);
    expect(fiab[0].delaiMoyenJours).toBe(14.5);
  });
});

describe('Production, carnet, parrainage, accords', () => {
  it('calcule le taux de pertes par produit', () => {
    const resume = resumeProduction([
      { id: '1', date: '2026-12-27', mode: 'cuisine', produit: 'Jus', fabriquee: 100, pertes: 10, motifPertes: 'Surproduction', note: '', piecesJointes: [] },
      { id: '2', date: '2026-12-28', mode: 'cuisine', produit: 'Jus', fabriquee: 50, pertes: 5, motifPertes: '', note: '', piecesJointes: [] },
    ]);
    expect(resume[0]).toMatchObject({ produit: 'Jus', fabriquee: 150, pertes: 15, tauxPerte: 10 });
  });
  it('calcule la consommation L/100 km quand les km sont saisis', () => {
    const conso = consommationVehicule([
      { id: '1', vehicule: 'Hiace', conducteur: 'Ibra', date: '2026-12-28', kmDepart: 1000, kmArrivee: 1200, carburantLitres: 30, carburantCout: 18000, motif: 'Tournée', note: '', piecesJointes: [] },
    ]);
    expect(conso[0].litresPour100).toBe(15);
    expect(conso[0].cout).toBe(18000);
  });
  it('classe les prescripteurs par ventes converties', () => {
    const resume = resumeParrainages([
      { id: '1', prescripteurId: 'c1', prescripteurNom: 'Awa', filleulId: '', filleulNom: 'X', statut: 'client', montant: 50000, devise: 'XOF', date: '2026-12-01', piecesJointes: [] },
      { id: '2', prescripteurId: 'c1', prescripteurNom: 'Awa', filleulId: '', filleulNom: 'Y', statut: 'nouveau', montant: null, devise: 'XOF', date: '2026-12-02', piecesJointes: [] },
      { id: '3', prescripteurId: 'c2', prescripteurNom: 'Bob', filleulId: '', filleulNom: 'Z', statut: 'converti', montant: 10000, devise: 'XOF', date: '2026-12-03', piecesJointes: [] },
    ]);
    expect(resume[0].prescripteur).toBe('Awa');
    expect(resume[0].convertis).toBe(1);
    expect(resume[0].montant).toBe(50000);
  });
  it('calcule le solde restant d\'un accord', () => {
    const solde = soldeAccord({
      id: 'a', contactId: '', contactNom: 'X', receivableId: '', montantTotal: 300000, devise: 'XOF',
      echeances: [
        { date: '2026-12-01', montant: 100000, statut: 'payee' },
        { date: '2027-01-01', montant: 100000, statut: 'prevue' },
        { date: '2027-02-01', montant: 100000, statut: 'prevue' },
      ], statut: 'actif', note: '', piecesJointes: [],
    });
    expect(solde).toBe(200000);
  });
});

describe('Briefing quotidien assemblé depuis les données réelles', () => {
  it('place les demandes en attente en priorité 1', () => {
    const data = bgData({
      demandes: [{ id: 'd', nom: 'A', telephone: '', canal: 'WhatsApp', message: '', statut: 'en_attente', resultat: '', creeLe: '2026-12-28T08:00:00Z', reponduLe: '', contactId: '', piecesJointes: [] }],
    });
    const items = construireBriefing(data, null, '2026-12-28');
    expect(items[0].priorite).toBe(1);
    expect(items[0].feature).toBe('repondre');
  });
});

describe('Business Intelligence — KPI depuis les vraies écritures', () => {
  it('calcule CA, encaissements, top client et série sur la période', () => {
    const facture = {
      id: 'f1', number: 'F-1', contactId: 'c1', orderId: '', quoteId: '', status: 'envoyee',
      issuedAt: '2026-12-10', dueDate: '2026-12-20', terms: '', notes: '', currency: 'XOF',
      lines: [{ id: 'l1', productId: 'p1', description: 'Riz', quantity: 2, unitPrice: 1000, discountPct: 0, taxPct: 0 }],
      receivableId: '', createdAt: '2026-12-10', updatedAt: '2026-12-10',
    } as never;
    const paiement = {
      id: 'pay1', receivableId: 'r1', amount: 1500, paidAt: '2026-12-12', method: 'mobile_money',
      reference: 'OM-1', note: '', author: 'Moussa', clientRequestId: '', cancelled: false,
      cancellationReason: '', cancelledAt: '', createdAt: '2026-12-12',
    } as never;
    const contact = {
      id: 'c1', firstName: 'Aïcha', lastName: 'Diarra', company: '', jobTitle: '', phone: '', whatsapp: '',
      email: '', address: '', city: '', country: '', source: '', type: 'client', tags: [], notes: '',
      owner: '', lastContactAt: '2026-12-10', nextAction: '', nextActionAt: '', status: 'actif',
      createdAt: '2026-01-01', updatedAt: '2026-12-10',
    } as never;
    const kpis = calculerKpis(bgData({ invoices: [facture], payments: [paiement], contacts: [contact] }), '2026-12-01', '2026-12-31');
    expect(kpis.chiffreAffaires).toBe(2000);
    expect(kpis.encaissements).toBe(1500);
    expect(kpis.topClients[0].nom).toBe('Aïcha Diarra');
    expect(kpis.serie).toHaveLength(31);
    expect(kpis.serie.find((pt) => pt.label === '2026-12-10')?.valeur).toBe(2000);
    expect(kpis.serie.find((pt) => pt.label === '2026-12-01')?.valeur).toBe(0);
    expect(kpis.devise).toBe('XOF');
  });
  it('ignore les brouillons dans le CA (pas de vente fictive)', () => {
    const brouillon = {
      id: 'f2', number: 'F-2', contactId: 'c1', orderId: '', quoteId: '', status: 'brouillon',
      issuedAt: '2026-12-10', dueDate: '', terms: '', notes: '', currency: 'XOF',
      lines: [{ id: 'l1', productId: 'p1', description: 'Riz', quantity: 5, unitPrice: 1000, discountPct: 0, taxPct: 0 }],
      receivableId: '', createdAt: '', updatedAt: '',
    } as never;
    const kpis = calculerKpis(bgData({ invoices: [brouillon] }), '2026-12-01', '2026-12-31');
    expect(kpis.chiffreAffaires).toBe(0);
  });
});

describe('Numéros de téléphone — normalisation, validité, doublons', () => {
  it('normalise les formats saisis vers une forme comparable', () => {
    expect(normaliserTelephone('+223 70 12 34 56')).toBe('+22370123456');
    expect(normaliserTelephone('00223.70.12.34.56')).toBe('+22370123456');
    expect(normaliserTelephone('(+223) 70-12-34-56')).toBe('+22370123456');
    expect(normaliserTelephone('70 12 34 56')).toBe('70123456');
    expect(normaliserTelephone('   ')).toBe('');
    expect(chiffresTelephone('+223 70 12 34 56')).toBe('22370123456');
  });

  it('valide entre 8 et 15 chiffres significatifs', () => {
    expect(telephoneValide('+22370123456')).toBe(true);
    expect(telephoneValide('70123456')).toBe(true);
    expect(telephoneValide('12345')).toBe(false);
    expect(telephoneValide('')).toBe(false);
    expect(telephoneValide('+223701234567890123')).toBe(false);
  });

  it('détecte le même numéro avec ou sans indicatif pays', () => {
    expect(memeTelephone('+22370123456', '70 12 34 56')).toBe(true);
    expect(memeTelephone('0022370123456', '+22370123456')).toBe(true);
    expect(memeTelephone('+22370123456', '+22370123457')).toBe(false);
    expect(memeTelephone('', '+22370123456')).toBe(false);
    // suffixe trop court : jamais assimilé à un autre numéro
    expect(memeTelephone('+2231234', '1234')).toBe(false);
  });
});

describe('Pièces jointes des fiches — analyse défensive', () => {
  it('ne garde que des identifiants non vides et sans doublon', () => {
    expect(listePiecesJointes([' a ', '', 42, null, 'a', 'b'])).toEqual(['a', 'b']);
    expect(listePiecesJointes(undefined)).toEqual([]);
    expect(listePiecesJointes('fichier-1')).toEqual([]);
    expect(listePiecesJointes(Array.from({ length: 30 }, (_, i) => `f${i}`))).toHaveLength(20);
  });

  it('lit les pièces jointes stockées dans la fiche (aller-retour)', () => {
    const demande = demandeFromRecord({
      id: 'd1',
      data: { nom: 'Aïcha', telephone: '+22370123456', piecesJointes: ['fichier-1', 'fichier-2'] },
    });
    expect(demande.piecesJointes).toEqual(['fichier-1', 'fichier-2']);
    const preuve = preuveFromRecord({ id: 'p1', data: { reference: 'OM-1' } });
    expect(preuve.piecesJointes).toEqual([]);
  });
});
