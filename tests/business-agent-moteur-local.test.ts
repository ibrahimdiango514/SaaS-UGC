import { describe, expect, it } from 'vitest';
import { analyserQuestion, type DonneesAgent } from '../src/business/agent/moteurLocal';
import type { Contact, CrmTask } from '../src/business/crm/model';
import type { Invoice } from '../src/business/sales/model';
import type { Product } from '../src/business/catalog/model';
import type { Receivable } from '../src/business/finance/model';
import type { ObligationReglementaire } from '../src/business/finance/conformite';

const AUJOURD = '2026-12-14';

function contact(partiel: Partial<Contact> & { id: string }): Contact {
  return {
    firstName: '', lastName: '', company: '', jobTitle: '', phone: '', whatsapp: '', email: '',
    address: '', city: '', country: '', source: '', type: 'client', tags: [], notes: '',
    owner: '', lastContactAt: '', nextAction: '', nextActionAt: '', status: 'actif',
    createdAt: '2026-01-01', updatedAt: '2026-01-01',
    ...partiel,
  };
}
function creance(partiel: Partial<Receivable> & { id: string }): Receivable {
  return {
    reference: partiel.id, contactId: '', description: '', initialAmount: null,
    issuedAt: '2026-11-01', dueDate: '2026-12-01', terms: '', status: 'en_retard',
    notes: '', owner: '', createdAt: '2026-11-01', updatedAt: '2026-11-01',
    ...partiel,
  };
}
function produit(partiel: Partial<Product> & { id: string }): Product {
  return {
    name: partiel.id, sku: '', category: '', kind: 'produit', description: '',
    price: null, cost: null, unit: 'unité', active: true, trackStock: false,
    initialStock: 0, lowStockThreshold: 0, createdAt: '2026-01-01',
    ...partiel,
  };
}
function facture(partiel: Partial<Invoice> & { id: string }): Invoice {
  return {
    number: partiel.id, contactId: '', orderId: '', quoteId: '', status: 'envoyee',
    issuedAt: '2026-12-10', dueDate: '2027-01-10', terms: '', notes: '', currency: 'XOF',
    lines: [], receivableId: '', createdAt: '2026-12-10', updatedAt: '2026-12-10',
    ...partiel,
  };
}
function tache(partiel: Partial<CrmTask> & { id: string }): CrmTask {
  return {
    title: partiel.id, type: 'autre', contactId: '', opportunityId: '', owner: '',
    priority: 'normale', dueDate: '', dueTime: '', status: 'a_faire', notes: '',
    outcome: '', nextAction: '', nextActionAt: '', completedAt: '',
    createdAt: '2026-12-01', updatedAt: '2026-12-01',
    ...partiel,
  };
}

const moussa = contact({ id: 'k-moussa', firstName: 'Moussa', lastName: 'Keïta', lastContactAt: '2026-12-12' });
const aicha = contact({ id: 'k-aicha', firstName: 'Aïcha', lastName: 'Diarra', lastContactAt: '2026-08-01' });
const fatou = contact({ id: 'k-fatou', firstName: 'Fatou', lastName: 'Sy', type: 'fournisseur', lastContactAt: '' });

const pagne = produit({ id: 'p-pagne', name: 'Pagne Premium', trackStock: true, initialStock: 3, lowStockThreshold: 10, cost: 4000, price: 9000 });
const huile = produit({ id: 'p-huile', name: 'Huile d’argan', trackStock: true, initialStock: 50, lowStockThreshold: 5, cost: 2000, price: 5000 });
const perte = produit({ id: 'p-perte', name: 'Sac artisanal', cost: 1500, price: 1000 });

const base: DonneesAgent = {
  aujourdHui: AUJOURD,
  entreprise: 'Boutique Démo',
  contacts: [moussa, aicha, fatou],
  taches: [tache({ id: 't1', title: 'Confirmer la livraison du marché de Noël', priority: 'urgente', dueDate: '2026-12-14', contactId: 'k-moussa' })],
  opportunites: [],
  factures: [
    facture({ id: 'F-2026-110', issuedAt: '2026-11-20', lines: [{ id: 'l1', productId: 'p-huile', description: 'Huile', quantity: 20, unitPrice: 5000, discountPct: 0, taxPct: 0 }] }),
    facture({ id: 'F-2026-108', issuedAt: '2026-12-05', lines: [{ id: 'l2', productId: 'p-perte', description: 'Sac', quantity: 10, unitPrice: 1000, discountPct: 0, taxPct: 0 }] }),
  ],
  produits: [pagne, huile, perte],
  mouvements: [],
  creances: [
    creance({ id: 'r1', reference: 'F-2026-110', contactId: 'k-moussa', initialAmount: 111000, dueDate: '2026-11-27' }),
    creance({ id: 'r2', reference: 'F-2026-108', contactId: 'k-aicha', initialAmount: 30000, dueDate: '2026-12-13' }),
  ],
  paiements: [],
  relances: [],
  litigesChiffres: [],
  depenses: [],
  obligations: [{
    id: 'o1', libelle: 'Déclaration mensuelle (exemple déclaré)', organisme: 'Portail officiel',
    pays: 'ML', cadence: 'ponctuelle', jourDuMois: null, moisDepart: null, moisAnnuel: null,
    dateUnique: '2026-12-01', source: 'Portail officiel consulté', verifieLe: '2026-11-20',
    suspendue: false, notes: '', updatedAt: '2026-11-20',
  } satisfies ObligationReglementaire],
  actionsConformite: [],
  concurrents: [
    { id: 'c1', name: 'Boutique Nord', prix: 4500, devise: 'XOF', releveLe: '2026-12-10' },
  ],
  signaux: [],
  prevision: null,
};

describe('Moteur local de l’agent — analyses depuis les données réelles', () => {
  it('relances : total réellement dû et proposition planifier_relance', () => {
    const rep = analyserQuestion('Quels clients dois-je relancer ?', base);
    expect(rep.intention).toBe('relances');
    expect(rep.texte).toMatch(/141[\s ]000/);
    expect(rep.texte).toContain('F-2026-110');
    expect(rep.propositions.some((p) => p.outil === 'planifier_relance')).toBe(true);
  });

  it('relance d’un client nommé sans créance échue : rien à relancer, aucune invention', () => {
    const rep = analyserQuestion('Relance Fatou Sy', base);
    expect(rep.texte).toContain('aucune créance échue');
    expect(rep.propositions).toEqual([]);
  });

  it('urgences : priorités déterministes du socle', () => {
    const rep = analyserQuestion('Quels sont les trois problèmes les plus urgents ?', base);
    expect(rep.intention).toBe('urgences');
    expect(rep.texte).toMatch(/priorités|Critique|Haute/);
  });

  it('marges : vente à perte détectée + tâche de révision proposée', () => {
    const rep = analyserQuestion('Analyse mes marges et les ventes à perte', base);
    expect(rep.intention).toBe('marges');
    expect(rep.texte).toContain('Sac artisanal');
    expect(rep.texte).toContain('vendu à perte');
    expect(rep.propositions.some((p) => p.outil === 'creer_tache')).toBe(true);
  });

  it('stocks : rupture anticipée sur le Pagne Premium', () => {
    const rep = analyserQuestion('Quels produits risquent une rupture de stock ?', base);
    expect(rep.intention).toBe('stocks');
    expect(rep.texte).toContain('Pagne Premium');
    expect(rep.propositions.some((p) => p.outil === 'creer_tache' && String(p.arguments.titre).includes('Pagne'))).toBe(true);
  });

  it('clients inactifs : la cliente sans nouvelles, jamais le fournisseur', () => {
    const rep = analyserQuestion('Quels clients risquent de devenir inactifs ?', base);
    expect(rep.intention).toBe('inactifs');
    expect(rep.texte).toContain('Diarra');
    expect(rep.texte).not.toContain('Fatou Sy');
  });

  it('tâches prioritaires : la tâche urgente du jour', () => {
    const rep = analyserQuestion('Quelles sont mes tâches prioritaires ?', base);
    expect(rep.intention).toBe('taches');
    expect(rep.texte).toContain('livraison du marché de Noël');
  });

  it('échéances : obligation déclarée en retard, avec sa source', () => {
    const rep = analyserQuestion('Quelles échéances et obligations sont en retard ?', base);
    expect(rep.intention).toBe('echeances');
    expect(rep.texte).toContain('Déclaration mensuelle');
    expect(rep.texte).toContain('en retard');
    expect(rep.texte).toContain('Portail officiel consulté');
  });

  it('échéances sans aucune obligation déclarée : aucune règle inventée', () => {
    const rep = analyserQuestion('Mes échéances de conformité ?', { ...base, obligations: [] });
    expect(rep.texte).toContain('Aucune obligation déclarée');
  });

  it('veille : prix du concurrent relevé relu avec sa date', () => {
    const rep = analyserQuestion('Que disent mes observations sur mes concurrents ?', base);
    expect(rep.intention).toBe('veille');
    expect(rep.texte).toContain('Boutique Nord');
    expect(rep.texte).toMatch(/4[\s ]500/);
  });

  it('observation explicite : proposition prête avec concurrent et montant', () => {
    const rep = analyserQuestion('Enregistre une observation : le concurrent Boutique Nord est à 4 200', base);
    expect(rep.intention).toBe('veille-observation');
    const p = rep.propositions.find((x) => x.outil === 'enregistrer_observation_veille');
    expect(p?.arguments.competitorId).toBe('c1');
    expect(p?.arguments.metricValue).toBe(4200);
  });

  it('studio : brief préparé depuis les chiffres, aucune génération', () => {
    const rep = analyserQuestion('Prépare une vidéo Studio pour mon produit le plus vendu', base);
    expect(rep.intention).toBe('studio');
    const p = rep.propositions.find((x) => x.outil === 'preparer_video_studio');
    expect(p).toBeTruthy();
    const brief = p?.arguments.brief as { product?: string } | undefined;
    expect(brief?.product).toBe('Huile d’argan');
  });

  it('création de tâche depuis une phrase libre', () => {
    const rep = analyserQuestion('Crée une tâche : Appeler le comptable', base);
    expect(rep.intention).toBe('tache-creer');
    expect(rep.propositions[0]?.outil).toBe('creer_tache');
    expect(String(rep.propositions[0]?.arguments.titre)).toContain('Appeler le comptable');
  });

  it('planification CRM pour un client nommé', () => {
    const rep = analyserQuestion('Planifie une action pour Moussa Keïta', base);
    expect(rep.intention).toBe('crm-planifier');
    expect(rep.propositions[0]?.outil).toBe('planifier_action_crm');
    expect(rep.propositions[0]?.arguments.contactId).toBe('k-moussa');
  });

  it('rapport : agrège les modules et propose son enregistrement', () => {
    const rep = analyserQuestion('Prépare un rapport de situation', base);
    expect(rep.intention).toBe('rapport');
    expect(rep.texte).toContain('Rapport de situation');
    expect(rep.propositions.some((p) => p.outil === 'preparer_rapport')).toBe(true);
  });

  it('données vides : aucune priorité fabriquée', () => {
    const vide: DonneesAgent = {
      aujourdHui: AUJOURD, contacts: [], taches: [], opportunites: [], factures: [],
      produits: [], mouvements: [], creances: [], paiements: [], relances: [],
      litigesChiffres: [], depenses: [], obligations: [], actionsConformite: [],
      concurrents: [], signaux: [], prevision: null,
    };
    const rep = analyserQuestion('Quels sont les problèmes urgents ?', vide);
    expect(rep.texte).toContain('Aucune priorité détectée');
    const rep2 = analyserQuestion('Qui dois-je relancer ?', vide);
    expect(rep2.texte).toContain('rien à relancer');
  });

  it('question inconnue : repli honnête sur les priorités, intention null', () => {
    const rep = analyserQuestion('Quel temps fait-il demain ?', base);
    expect(rep.intention).toBeNull();
    expect(rep.texte).toContain('priorités du moment');
  });
});
