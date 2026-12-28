// Captures d'interface Business Grow 2 — données de démonstration 100 % locales,
// interceptées dans le navigateur (aucune donnée réelle, aucun appel externe utile).
import { chromium as pwChromium } from 'playwright-core';
import sparticuz from '@sparticuz/chromium';
import { mkdirSync } from 'node:fs';

const BASE = 'http://localhost:5173';
const OUT = 'docs/captures-business-grow';
mkdirSync(OUT, { recursive: true });

const isoJour = (offset) => { const d = new Date(); d.setDate(d.getDate() - offset); return d.toISOString().slice(0, 10); };
const isoDateTime = (offset, heure = '09:30') => `${isoJour(offset)}T${heure}:00Z`;
const AUJ = isoJour(0);

const rec = (id, data, jours = 1) => ({
  id, category: '', data, created_at: isoDateTime(jours), updated_at: isoDateTime(jours),
  user_id: 'u-demo', workspace_id: 'ws-demo',
});

// --- Contacts ---
const contacts = [
  ['c1', 'Aïcha', 'Diarra', 'client', 'Bamako', '+22370111223', 'Fatou', isoJour(2), 'Rappeler pour la commande de riz'],
  ['c2', 'Moussa', 'Keïta', 'client', 'Kayes', '+22366223344', 'Moussa', isoJour(9), 'Proposer l\'accord échelonné'],
  ['c3', 'Fatou', 'Sow', 'client', 'Bamako', '+22376123456', 'Fatou', isoJour(75), 'Relancer : inactif depuis 75 j'],
  ['c4', 'Ibrahim', 'Touré', 'prospect', 'Sikasso', '+22390112233', 'Moussa', '', ''],
  ['c5', 'Mariam', 'Coulibaly', 'client', 'Bamako', '+22370198765', 'Fatou', isoJour(1), 'Livraison demain'],
  ['c6', 'Bakary', 'Sy', 'client', 'Mopti', '+22365234567', '', isoJour(120), ''],
].map(([id, firstName, lastName, type, city, phone, owner, lastContactAt, nextAction]) => rec(id, {
  firstName, lastName, company: '', jobTitle: '', phone, whatsapp: phone, email: '', address: '',
  city, country: 'Mali', source: 'Boutique', type, tags: [], notes: '', owner,
  lastContactAt, nextAction, nextActionAt: lastContactAt ? isoJour(-1) : '', status: 'actif',
}, 30));

// --- Produits & mouvements ---
const produits = [
  rec('p1', { name: 'Riz parfumé 25 kg', sku: 'RIZ-25', category: 'Épicerie', kind: 'produit', description: '', price: 18500, cost: 14200, unit: 'sac', active: true, trackStock: true, initialStock: 0, lowStockThreshold: 10, createdAt: isoDateTime(200) }, 200),
  rec('p2', { name: 'Huile de tournesol 5 L', sku: 'HUI-5', category: 'Épicerie', kind: 'produit', description: '', price: 6500, cost: 4900, unit: 'bidon', active: true, trackStock: true, initialStock: 0, lowStockThreshold: 8, createdAt: isoDateTime(200) }, 200),
  rec('p3', { name: 'Sucre en poudre 1 kg', sku: 'SUC-1', category: 'Épicerie', kind: 'produit', description: '', price: 1200, cost: 890, unit: 'paquet', active: true, trackStock: true, initialStock: 0, lowStockThreshold: 50, createdAt: isoDateTime(200) }, 200),
  rec('p4', { name: 'Savon de ménage (pack de 6)', sku: 'SAV-6', category: 'Entretien', kind: 'produit', description: '', price: 2400, cost: null, unit: 'pack', active: true, trackStock: true, initialStock: 0, lowStockThreshold: 6, createdAt: isoDateTime(200) }, 200),
];
const mouvements = [
  rec('m1', { productId: 'p1', type: 'entree', quantity: 60, reason: 'Réception fournisseur', reference: 'ACH-12', occurredAt: isoJour(9), orderId: '', lineId: '', createdAt: isoDateTime(9) }, 9),
  rec('m2', { productId: 'p1', type: 'sortie', quantity: -38, reason: 'Vente', reference: '', occurredAt: isoJour(3), orderId: '', lineId: '', createdAt: isoDateTime(3) }, 3),
  rec('m3', { productId: 'p2', type: 'entree', quantity: 40, reason: 'Réception', reference: 'ACH-13', occurredAt: isoJour(6), orderId: '', lineId: '', createdAt: isoDateTime(6) }, 6),
  rec('m4', { productId: 'p2', type: 'sortie', quantity: -29, reason: 'Vente', reference: '', occurredAt: isoJour(1), orderId: '', lineId: '', createdAt: isoDateTime(1) }, 1),
  rec('m5', { productId: 'p3', type: 'entree', quantity: 60, reason: 'Réception', reference: 'ACH-10', occurredAt: isoJour(40), orderId: '', lineId: '', createdAt: isoDateTime(40) }, 40),
  rec('m6', { productId: 'p3', type: 'sortie', quantity: -47, reason: 'Vente', reference: '', occurredAt: isoJour(35), orderId: '', lineId: '', createdAt: isoDateTime(35) }, 35),
  rec('m7', { productId: 'p4', type: 'entree', quantity: 30, reason: 'Réception', reference: 'ACH-11', occurredAt: isoJour(70), orderId: '', lineId: '', createdAt: isoDateTime(70) }, 70),
];

// --- Factures (séries sur ~60 jours pour des KPI vivants) ---
const lignes = (items) => items.map(([productId, description, quantity, unitPrice], i) => ({
  id: `l${i}-${productId}`, productId, description, quantity, unitPrice, discountPct: 0, taxPct: 0,
}));
const factures = [];
const plans = [
  [58, 'c5', [['p1', 'Riz parfumé 25 kg', 4, 18500]], 'payee'],
  [52, 'c1', [['p2', 'Huile de tournesol 5 L', 6, 6500]], 'payee'],
  [45, 'c2', [['p1', 'Riz parfumé 25 kg', 8, 18500], ['p3', 'Sucre en poudre 1 kg', 20, 1200]], 'payee'],
  [38, 'c6', [['p2', 'Huile de tournesol 5 L', 10, 6500]], 'payee'],
  [31, 'c1', [['p1', 'Riz parfumé 25 kg', 3, 18500]], 'partiellement_payee'],
  [24, 'c5', [['p3', 'Sucre en poudre 1 kg', 30, 1200], ['p2', 'Huile de tournesol 5 L', 4, 6500]], 'payee'],
  [17, 'c2', [['p1', 'Riz parfumé 25 kg', 6, 18500]], 'en_retard'],
  [10, 'c1', [['p2', 'Huile de tournesol 5 L', 8, 6500], ['p1', 'Riz parfumé 25 kg', 2, 18500]], 'payee'],
  [6, 'c5', [['p1', 'Riz parfumé 25 kg', 5, 18500]], 'envoyee'],
  [3, 'c1', [['p3', 'Sucre en poudre 1 kg', 25, 1200]], 'envoyee'],
  [1, 'c2', [['p2', 'Huile de tournesol 5 L', 5, 6500]], 'envoyee'],
].forEach(([j, contactId, items, status], i) => {
  factures.push(rec(`f${i + 1}`, {
    number: `F-2026-${String(104 + i)}`, contactId, orderId: '', quoteId: '', status,
    issuedAt: isoJour(j), dueDate: isoJour(Math.max(0, j - 10)), terms: '', notes: '', currency: 'XOF',
    lines: lignes(items), receivableId: `r${i + 1}`, createdAt: isoDateTime(j), updatedAt: isoDateTime(j),
  }, j));
});

// --- Créances & paiements ---
const receivables = [
  rec('r7', { reference: 'F-2026-110', contactId: 'c2', description: 'Riz 25 kg × 6', initialAmount: 111000, issuedAt: isoJour(17), dueDate: isoJour(12), terms: '', status: 'en_retard', notes: '', owner: 'Moussa', createdAt: isoDateTime(17), updatedAt: isoDateTime(2) }, 17),
  rec('r5', { reference: 'F-2026-108', contactId: 'c1', description: 'Riz 25 kg × 3', initialAmount: 55500, issuedAt: isoJour(31), dueDate: isoJour(1), terms: '', status: 'partiellement_payee', notes: '', owner: 'Fatou', createdAt: isoDateTime(31), updatedAt: isoDateTime(2) }, 31),
];
const payments = [
  rec('pay1', { receivableId: 'r5', amount: 25500, paidAt: isoJour(20), method: 'mobile_money', reference: 'OM-8841', note: '', author: 'Fatou', clientRequestId: '', cancelled: false, cancellationReason: '', cancelledAt: '', createdAt: isoDateTime(20) }, 20),
  rec('pay2', { receivableId: 'r1', amount: 74000, paidAt: isoJour(50), method: 'mobile_money', reference: 'OM-7710', note: '', author: 'Moussa', clientRequestId: '', cancelled: false, cancellationReason: '', cancelledAt: '', createdAt: isoDateTime(50) }, 50),
  rec('pay3', { receivableId: 'r2', amount: 39000, paidAt: isoJour(44), method: 'especes', reference: '', note: '', author: 'Fatou', clientRequestId: '', cancelled: false, cancellationReason: '', cancelledAt: '', createdAt: isoDateTime(44) }, 44),
  rec('pay4', { receivableId: 'r3', amount: 172000, paidAt: isoJour(37), method: 'virement', reference: 'VIR-552', note: '', author: 'Moussa', clientRequestId: '', cancelled: false, cancellationReason: '', cancelledAt: '', createdAt: isoDateTime(37) }, 37),
  rec('pay5', { receivableId: 'r8', amount: 89000, paidAt: isoJour(9), method: 'mobile_money', reference: 'OM-9902', note: '', author: 'Fatou', clientRequestId: '', cancelled: false, cancellationReason: '', cancelledAt: '', createdAt: isoDateTime(9) }, 9),
  rec('pay6', { receivableId: 'r6', amount: 62000, paidAt: isoJour(23), method: 'especes', reference: '', note: '', author: 'Moussa', clientRequestId: '', cancelled: false, cancellationReason: '', cancelledAt: '', createdAt: isoDateTime(23) }, 23),
];

// --- Dépenses, fournisseurs, achats ---
const expenses = [
  rec('e1', { label: 'Loyer boutique — Médina', category: 'Loyer', supplier: '', amount: 150000, incurredAt: isoJour(5), paidAt: isoJour(4), method: 'virement', reference: 'VIR-601', notes: '', status: 'payee', recurrence: 'mensuelle', createdAt: isoDateTime(5) }, 5),
  rec('e2', { label: 'Salaires (2 employés)', category: 'Salaires', supplier: '', amount: 210000, incurredAt: isoJour(2), paidAt: isoJour(2), method: 'mobile_money', reference: 'OM-1204', notes: '', status: 'payee', recurrence: 'mensuelle', createdAt: isoDateTime(2) }, 2),
  rec('e3', { label: 'Carburant tournées', category: 'Transport', supplier: '', amount: 45000, incurredAt: isoJour(1), paidAt: '', method: 'especes', reference: '', notes: '', status: 'engagee', recurrence: 'aucune', createdAt: isoDateTime(1) }, 1),
  rec('e4', { label: 'Électricité boutique', category: 'Énergie', supplier: '', amount: 38000, incurredAt: isoJour(0), paidAt: '', method: 'especes', reference: '', notes: '', status: 'engagee', recurrence: 'mensuelle', createdAt: isoDateTime(0) }, 0),
];
const suppliers = [
  rec('s1', { name: 'Sud Négoce SARL', contactName: 'Karim Bah', phone: '+22320202020', email: '', address: '', city: 'Bamako', country: 'Mali', category: 'Grossiste', notes: '', status: 'actif', createdAt: isoDateTime(120) }, 120),
  rec('s2', { name: 'Africa Trading', contactName: 'Sofia Ndiaye', phone: '+22330303030', email: '', address: '', city: 'Dakar', country: 'Sénégal', category: 'Grossiste', notes: '', status: 'actif', createdAt: isoDateTime(120) }, 120),
];
const purchases = [
  rec('a1', { number: 'ACH-12', supplierId: 's1', status: 'recu', orderedAt: isoJour(14), expectedAt: isoJour(11), receivedAt: isoJour(9), notes: '', currency: 'XOF', lines: [], expenseId: '', createdAt: isoDateTime(14) }, 14),
  rec('a2', { number: 'ACH-13', supplierId: 's2', status: 'recu_partiel', orderedAt: isoJour(12), expectedAt: isoJour(9), receivedAt: isoJour(6), notes: '', currency: 'XOF', lines: [], expenseId: '', createdAt: isoDateTime(12) }, 12),
];

// --- CRM ---
const opportunities = [
  rec('o1', { title: 'Commande mensuelle restaurant', contactId: 'c5', stage: 'proposition', amount: 450000, currency: 'XOF', probability: 65, expectedCloseAt: isoJour(-7), owner: 'Fatou', product: '', source: '', notes: '', lostReason: '', nextAction: 'Relancer jeudi', nextActionAt: isoJour(0), createdAt: isoDateTime(12), updatedAt: isoDateTime(1) }, 12),
  rec('o2', { title: 'Approvisionnement boutique Kayes', contactId: 'c2', stage: 'negociation', amount: 800000, currency: 'XOF', probability: 80, expectedCloseAt: isoJour(-3), owner: 'Moussa', product: '', source: '', notes: '', lostReason: '', nextAction: 'Envoyer le devis', nextActionAt: isoJour(0), createdAt: isoDateTime(20), updatedAt: isoDateTime(2) }, 20),
  rec('o3', { title: 'Nouvelle cliente Instagram', contactId: 'c4', stage: 'contacte', amount: 90000, currency: 'XOF', probability: 20, expectedCloseAt: '', owner: 'Moussa', product: '', source: 'Instagram', notes: '', lostReason: '', nextAction: '', nextActionAt: '', createdAt: isoDateTime(4), updatedAt: isoDateTime(4) }, 4),
  rec('o4', { title: 'Renouvellement trimestriel', contactId: 'c1', stage: 'gagne', amount: 600000, currency: 'XOF', probability: 100, expectedCloseAt: isoJour(15), owner: 'Fatou', product: '', source: '', notes: '', lostReason: '', nextAction: '', nextActionAt: '', createdAt: isoDateTime(15), updatedAt: isoDateTime(10) }, 15),
];
const tasks = [
  rec('t1', { title: 'Relancer Moussa Keïta (accord)', type: 'relance', contactId: 'c2', opportunityId: '', owner: 'Fatou', priority: 'urgente', dueDate: isoJour(1), dueTime: '', status: 'a_faire', notes: '', outcome: '', nextAction: '', nextActionAt: '', completedAt: '', createdAt: isoDateTime(3), updatedAt: isoDateTime(3) }, 3),
  rec('t2', { title: 'Livrer Mariam Coulibaly', type: 'suivi', contactId: 'c5', opportunityId: '', owner: 'Moussa', priority: 'elevee', dueDate: AUJ, dueTime: '', status: 'a_faire', notes: '', outcome: '', nextAction: '', nextActionAt: '', completedAt: '', createdAt: isoDateTime(1), updatedAt: isoDateTime(1) }, 1),
  rec('t3', { title: 'Appeler Ibrahim Touré', type: 'appel', contactId: 'c4', opportunityId: 'o3', owner: 'Moussa', priority: 'normale', dueDate: isoJour(-2), dueTime: '', status: 'a_faire', notes: '', outcome: '', nextAction: '', nextActionAt: '', completedAt: '', createdAt: isoDateTime(2), updatedAt: isoDateTime(2) }, 2),
];
const activities = [
  rec('ac1', { contactId: 'c1', opportunityId: '', type: 'appel', summary: 'Appel de suivi — commande reçue', occurredAt: isoJour(2), author: 'Fatou', createdAt: isoDateTime(2) }, 2),
  rec('ac2', { contactId: 'c2', opportunityId: 'o2', type: 'whatsapp', summary: 'Devis envoyé par WhatsApp', occurredAt: isoJour(2), author: 'Moussa', createdAt: isoDateTime(2) }, 2),
];

// --- Catégories bg2 ---
const demandes = [
  rec('d1', { nom: 'Sékou Sangaré', telephone: '+22370155667', canal: 'WhatsApp', message: 'Prix du riz parfumé × 10 sacs pour un mariage samedi ?', statut: 'en_attente', resultat: '', creeLe: isoDateTime(0, '08:12'), reponduLe: '', contactId: '' }, 0),
  rec('d2', { nom: 'Bintou Koné', telephone: '+22376100987', canal: 'Appel manqué', message: 'Veut 5 bidons d\'huile, demande le stock exact', statut: 'en_attente', resultat: '', creeLe: isoDateTime(0, '07:45'), reponduLe: '', contactId: '' }, 0),
  rec('d3', { nom: 'Adama Maïga', telephone: '+22390114523', canal: 'WhatsApp', message: 'Commande de 20 paquets de sucre', statut: 'conclu', resultat: 'Vente conclue', creeLe: isoDateTime(1, '10:00'), reponduLe: isoDateTime(1, '10:25'), contactId: '' }, 1),
];
const rendezVous = [
  rec('rdv1', { contactId: 'c5', nom: 'Mariam Coulibaly', date: AUJ, heure: '10:30', motif: 'Signature du contrat mensuel', statut: 'confirme', rappeleLe: isoDateTime(1) }, 2),
  rec('rdv2', { contactId: 'c2', nom: 'Moussa Keïta', date: AUJ, heure: '15:00', motif: 'Négociation commande Kayes', statut: 'prevu', rappeleLe: '' }, 2),
  rec('rdv3', { contactId: 'c3', nom: 'Fatou Sow', date: AUJ, heure: '16:30', motif: 'Présentation des promos', statut: 'prevu', rappeleLe: '' }, 3),
];
const visites = [
  rec('v1', { jour: AUJ, contactId: 'c2', nom: 'Moussa Keïta', zone: 'Marché de Kayes', repere: '2e boutique après l\'entrée principale', ville: 'Kayes', statut: 'planifiee', commandeRef: '', encaissement: null, note: '' }, 1),
  rec('v2', { jour: AUJ, contactId: 'c5', nom: 'Mariam Coulibaly', zone: 'Hamdallaye', repere: 'Rue 12, maison bleue', ville: 'Bamako', statut: 'planifiee', commandeRef: '', encaissement: null, note: '' }, 1),
  rec('v3', { jour: AUJ, contactId: 'c1', nom: 'Aïcha Diarra', zone: 'ACI 2000', repere: 'En face de la pharmacie', ville: 'Bamako', statut: 'faite', commandeRef: 'CMD-331', encaissement: 55500, note: '' }, 1),
];
const production = [
  rec('pr1', { date: isoJour(1), mode: 'cuisine', produit: 'Jus de gingembre 1 L', fabriquee: 40, pertes: 3, motifPertes: 'Surproduction du soir', note: '' }, 1),
  rec('pr2', { date: AUJ, mode: 'atelier', produit: 'Packs promo savon', fabriquee: 25, pertes: 0, motifPertes: '', note: '' }, 0),
];
const preuves = [
  rec('pv1', { type: 'paiement', reference: 'OM-9902', montant: 89000, devise: 'XOF', expediteur: 'Aïcha Diarra', destinataire: 'Boutique (Fatou)', description: 'Paiement facture F-2026-111', datePreuve: isoJour(9), creeLe: isoDateTime(9) }, 9),
  rec('pv2', { type: 'livraison', reference: 'BL-2041', montant: null, devise: 'XOF', expediteur: 'Boutique', destinataire: 'Moussa Keïta, Kayes', description: 'Livraison 6 sacs de riz', datePreuve: isoJour(3), creeLe: isoDateTime(3) }, 3),
];
const clotures = [
  rec('cl1', { date: isoJour(1), employe: 'Fatou Sow', attendu: 148500, declare: 148500, devise: 'XOF', note: 'RAS', creeLe: isoDateTime(1, '21:05') }, 1),
  rec('cl2', { date: isoJour(2), employe: 'Moussa Keïta', attendu: 96500, declare: 94000, devise: 'XOF', note: 'Écart de 2 500 — à revoir en revue hebdo', creeLe: isoDateTime(2, '21:12') }, 2),
];
const accords = [
  rec('acc1', { contactId: 'c2', contactNom: 'Moussa Keïta', receivableId: 'r7', montantTotal: 111000, devise: 'XOF', echeances: [
    { date: isoJour(5), montant: 37000, statut: 'prevue' }, { date: isoJour(-5), montant: 37000, statut: 'prevue' }, { date: isoJour(-35), montant: 37000, statut: 'prevue' },
  ], statut: 'actif', note: 'Accord signé au comptoir' }, 5),
];
const parrainages = [
  rec('par1', { prescripteurId: 'c1', prescripteurNom: 'Aïcha Diarra', filleulId: 'c4', filleulNom: 'Ibrahim Touré', statut: 'nouveau', montant: null, devise: 'XOF', date: isoJour(4) }, 4),
  rec('par2', { prescripteurId: 'c5', prescripteurNom: 'Mariam Coulibaly', filleulId: '', filleulNom: 'Adama Maïga', statut: 'client', montant: 24000, devise: 'XOF', date: isoJour(20) }, 20),
];
const carnet = [
  rec('car1', { vehicule: 'Toyota Hiace — 1234 AB', conducteur: 'Moussa Keïta', date: AUJ, kmDepart: 45210, kmArrivee: 45365, carburantLitres: 22, carburantCout: 13750, motif: 'Tournée Kayes', note: '' }, 0),
  rec('car2', { vehicule: 'Toyota Hiace — 1234 AB', conducteur: 'Fatou Sow', date: isoJour(1), kmDepart: 45080, kmArrivee: 45210, carburantLitres: 18, carburantCout: 11250, motif: 'Livraisons Bamako', note: '' }, 1),
];

const DEMO = {
  bg_module_crm_contacts: contacts,
  bg_module_crm_opportunities: opportunities,
  bg_module_crm_tasks: tasks,
  bg_module_crm_activities: activities,
  bg_module_sales_invoices: factures,
  bg_module_sales_orders: [],
  bg_module_sales_quotes: [],
  bg_module_receivables: receivables,
  bg_module_receivable_payments: payments,
  bg_module_payment_promises: [],
  bg_module_cash_expenses: expenses,
  bg_module_catalog_products: produits,
  bg_module_stock_movements: mouvements,
  bg_module_suppliers: suppliers,
  bg_module_purchase_orders: purchases,
  bg_module_goods_receipts: [],
  bg2_incoming_requests: demandes,
  bg2_proofs: preuves,
  bg2_cash_closings: clotures,
  bg2_tour_visits: visites,
  bg2_appointments: rendezVous,
  bg2_production_days: production,
  bg2_vehicle_logs: carnet,
  bg2_referrals: parrainages,
  bg2_payment_schedules: accords,
};
for (const [cat, records] of Object.entries(DEMO)) for (const r of records) r.category = cat;

const SESSION_USER = {
  id: 'u-demo', aud: 'authenticated', role: 'authenticated', email: 'aminata@traoredistribution.ml',
  email_confirmed_at: isoDateTime(30), phone: '', app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: { full_name: 'Aminata Traoré' }, created_at: isoDateTime(400), updated_at: isoDateTime(1),
};
const SESSION = {
  access_token: 'demo-access-token', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800,
  refresh_token: 'demo-refresh-token', user: SESSION_USER,
};

const browser = await pwChromium.launch({ executablePath: await sparticuz.executablePath(), args: [...sparticuz.args, '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
page.on('console', (m) => { if (m.type() === 'error') console.log('[console]', m.text().slice(0, 200)); });

await page.addInitScript((session) => {
  localStorage.setItem('reelora.auth.v1', JSON.stringify(session));
}, SESSION);

const json = async (route, body, status = 200) => {
  await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
};

await page.route('**/rest/v1/**', async (route) => {
  const url = route.request().url();
  const accept = route.request().headers().accept ?? '';
  const objet = accept.includes('vnd.pgrst.object');
  if (url.includes('/rpc/reelora_bootstrap')) return json(route, { user_id: 'u-demo', workspace_id: 'ws-demo', plan: 'pro', credits: 120, is_admin: false });
  if (url.includes('/rpc/reelora_quota_status')) return json(route, {
    credits: 120, credits_used: 34, subscription_credits: 500, bonus_credits: 0,
    monthly_allowance: 500, period_used: 34, studio_ugc_untouched: true, domain: 'business_grow',
  });
  if (url.includes('ugc_profiles')) {
    const profil = { user_id: 'u-demo', display_name: 'Aminata Traoré', email: 'aminata@traoredistribution.ml', country_code: 'ML', preferred_language: 'fr' };
    return json(route, objet ? profil : [profil]);
  }
  if (url.includes('ugc_workspaces')) {
    const ws = [{ id: 'ws-demo', name: 'Traoré Distribution', country_code: 'ML', default_language: 'fr', owner_id: 'u-demo', created_at: isoDateTime(400) }];
    return json(route, objet ? ws[0] : ws);
  }
  return json(route, objet ? {} : []);
});

await page.route('**/auth/v1/**', async (route) => json(route, SESSION));

const repondreEdge = async (route) => {
  let corps = {};
  try { corps = JSON.parse(route.request().postData() ?? '{}'); } catch { /* GET */ }
  // Le client préfixe `v3.` les actions d'espace de travail et attend une
  // enveloppe { data: ... } (parseResponse dans api.ts).
  const action = String(corps.action ?? '').replace(/^v3\./, '');
  const ok = (route, data) => json(route, { data });
  if (action === 'modules.records') {
    if (corps.op === 'list') return ok(route, { records: DEMO[corps.category] ?? [] });
    if (corps.op === 'create') return ok(route, { recordId: 'demo-new' });
    if (corps.op === 'update') return ok(route, { updated: true });
    if (corps.op === 'delete') return ok(route, { deleted: true });
    return ok(route, {});
  }
  if (action === 'conversations.list') return ok(route, { conversations: [
    { id: 'conv1', title: 'Analyse de ma semaine', workspace_id: 'ws-demo', created_at: isoDateTime(1), updated_at: isoDateTime(0) },
    { id: 'conv2', title: 'Relances et impayés', workspace_id: 'ws-demo', created_at: isoDateTime(3), updated_at: isoDateTime(2) },
  ] });
  if (action === 'messages.list') return ok(route, { messages: [
    { id: 'm1', author_role: 'user', content: 'Quels clients dois-je relancer aujourd\'hui ?', created_at: isoDateTime(0, '08:30') },
    { id: 'm2', author_role: 'assistant', content: 'D\'après vos créances et paiements tracés, deux dossiers demandent votre attention :\n\n1. Moussa Keïta (Kayes) — facture F-2026-110 de 111 000 XOF, échue il y a 5 jours, sans paiement enregistré.\n2. Aïcha Diarra — solde de 30 000 XOF sur F-2026-108, promis mais non encore reçu.\n\nJe peux préparer une relance WhatsApp pour chacun. Voulez-vous que je rédige les messages ?', created_at: isoDateTime(0, '08:30') },
  ] });
  if (action === 'conversations.create') return ok(route, { conversationId: 'conv-new' });
  if (action === 'conversations.rename') return ok(route, { renamed: true });
  if (action === 'conversations.delete') return ok(route, { deleted: true });
  if (action === 'messages.send') return ok(route, { requestId: 'req1', inputMessageId: 'mX', status: 'succeeded', providerAvailable: false, toolProposals: [] });
  if (action === 'status') return ok(route, { providers: [] });
  if (action === 'agent.journal') {
    if (corps.op === 'list') return ok(route, { entries: [
      rec('j1', { outil: 'creer_tache', resume: 'Relance programmée pour Moussa Keïta', statut: 'execute', resultat: 'Tâche créée' }, 1),
      rec('j2', { outil: 'planifier_relance', resume: 'Relance WhatsApp préparée pour Aïcha Diarra', statut: 'confirme', resultat: '' }, 0),
    ] });
    if (corps.op === 'append') return ok(route, { entryId: 'j-new' });
    return ok(route, { updated: true });
  }
  if (action === 'agent.autonomy.get') return ok(route, { preferences: [] });
  if (action === 'agent.autonomy.set') return ok(route, { preference: {} });
  if (action === 'memory.get') return ok(route, { consent: false, policyVersion: null, profile: null, items: [] });
  if (action === 'quota.status') return ok(route, { credits: 120, creditsUsed: 34, periodUsed: 34, monthlyAllowance: 500 });
  return ok(route, { records: [], conversations: [], messages: [], providers: [], models: [], remoteModels: {}, roles: [], preferences: [], requests: [], tools: [], connections: [], entries: [], reports: [], memories: [], ok: true });
};
await page.route('**/functions/v1/business-grow**', repondreEdge);
await page.route('**/.netlify/functions/business-grow**', repondreEdge);
await page.route('**/api/business-grow**', repondreEdge);

const captures = [
  ['/app/business', '01-accueil-fonctionnalites', 'Vos outils de pilotage'],
  ['/app/business/agent', '02-agent-ia', 'Que puis-je faire pour votre entreprise'],
  ['/app/business/briefing', '03-centre-pilotage-briefing', 'Briefing du'],
  ['/app/business/bi', '04-centre-pilotage-kpi', 'Business Intelligence'],
  ['/app/business/crm', '05-crm', 'CRM intelligent'],
  ['/app/business/sentinelle', '06-interface-metier-sentinelle', 'Sentinelle trésorerie'],
];

for (const [path, nom, texte] of captures) {
  console.log('capture', nom, path);
  await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  try {
    await page.getByText(texte, { exact: false }).first().waitFor({ timeout: 20000 });
  } catch { console.log('  (texte repère non vu pour', nom, ')'); }
  if (nom === '02-agent-ia') {
    try { await page.getByText('Analyse de ma semaine', { exact: false }).first().click({ timeout: 4000 }); } catch { /* liste seule */ }
    await page.waitForTimeout(1200);
    try { await page.getByText('OPÉRATIONS RAPIDES', { exact: false }).first().click({ timeout: 4000 }); } catch { /* panneau déjà ouvert */ }
  }
  if (nom === '05-crm') {
    try { await page.getByText('Aïcha Diarra', { exact: false }).first().click({ timeout: 4000 }); } catch { /* liste seule */ }
  }
  await page.waitForTimeout(1800);
  // Mention visible sur chaque capture : scénario de démonstration, aucune donnée réelle.
  await page.evaluate(() => {
    const b = document.createElement('div');
    b.textContent = 'Données de démonstration — aucune donnée réelle';
    b.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:76px;z-index:2147483647;background:#9a3412;color:#fff;font:600 13px system-ui,sans-serif;padding:8px 18px;border-radius:999px;pointer-events:none;box-shadow:0 6px 20px rgba(0,0,0,.45);letter-spacing:.02em';
    document.body.appendChild(b);
  }).catch(() => {});
  await page.screenshot({ path: `${OUT}/${nom}.png` });
  console.log('  ok ->', `${OUT}/${nom}.png`);
}
await browser.close();
console.log('TERMINE');
