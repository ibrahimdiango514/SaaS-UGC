/**
 * Business Grow 2 — chargement des données des 18 fonctionnalités.
 *
 * Repose sur le socle existant `module_records` (useRecords) : les 15
 * fonctionnalités héritent des catégories déjà peuplées par les anciens
 * modules (CRM, ventes, finance, stock…), les fonctions nouvelles écrivent
 * dans les catégories `bg2_*`. Aucune donnée historique n'est déplacée.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { CRM_CATEGORIES, FINANCE_CATEGORIES, useRecords, type RecordCollection } from '../business/records/useRecords';
import { SALES_CATEGORIES, invoiceFromRecord, orderFromRecord, quoteFromRecord, type Invoice, type Quote, type SalesOrder } from '../business/sales/model';
import { contactFromRecord, opportunityFromRecord, taskFromRecord, activityFromRecord, type Contact, type CrmActivity, type CrmTask, type Opportunity } from '../business/crm/model';
import { disputeFromRecord, paymentFromRecord, promiseFromRecord, receivableFromRecord, reminderFromRecord, type CollectionReminder, type Payment, type PaymentPromise, type Receivable, type ReceivableDispute } from '../business/finance/model';
import { expenseFromRecord, CASH_CATEGORIES, type Expense } from '../business/cash/model';
import type { ActionConformite, ObligationReglementaire } from '../business/finance/conformite';
import { movementFromRecord, productFromRecord, CATALOG_CATEGORIES, type Product, type StockMovement } from '../business/catalog/model';
import { purchaseFromRecord, receiptFromRecord, supplierFromRecord, SUPPLIER_CATEGORIES, type GoodsReceipt, type PurchaseOrder, type Supplier } from '../business/suppliers/model';
import type { CreanceAttendue, DepenseAttendue, EntreePrevision } from '../business/cash/prevision';
import type { ModelePersonnalise } from '../business/growth/messages';
import { prevoirTresorerie } from '../business/cash/prevision';
import { todayIso, daysBetween } from '../business/crm/model';
import {
  BG2_CATEGORIES, demandeFromRecord, preuveFromRecord, clotureFromRecord, visiteFromRecord,
  rendezVousFromRecord, productionFromRecord, carnetFromRecord, parrainageFromRecord, accordFromRecord,
  concurrentFromRecord, signalVeilleFromRecord, obligationFromRecord, actionConformiteFromRecord,
  evenementDocumentFromRecord, partageFromRecord, modeleMessageFromRecord,
  type AccordEchelonne, type BGData, type ClotureCaisse, type DemandeEntrante, type EntreeCarnet,
  type EvenementDocument, type EnregistrementPartage,
  type JourProduction, type Parrainage, type Preuve, type RendezVous, type VeilleConcurrent, type VeilleSignal, type VisiteTournee,
} from './model';

export interface BGStores {
  demandes: RecordCollection; preuves: RecordCollection; clotures: RecordCollection;
  visites: RecordCollection; rendezVous: RecordCollection; production: RecordCollection;
  carnet: RecordCollection; parrainages: RecordCollection; accords: RecordCollection;
  documentEvents: RecordCollection; documentShares: RecordCollection; messageTemplates: RecordCollection;
}

export interface BGCharge {
  /** Espace de travail courant (rattachement des fichiers, entre autres). */
  workspaceId: string | null;
  loading: boolean;
  erreur: string | null;
  data: BGData;
  demandes: DemandeEntrante[];
  preuves: Preuve[];
  clotures: ClotureCaisse[];
  visites: VisiteTournee[];
  rendezVous: RendezVous[];
  production: JourProduction[];
  carnet: EntreeCarnet[];
  parrainages: Parrainage[];
  accords: AccordEchelonne[];
  contacts: Contact[];
  opportunities: Opportunity[];
  tasks: CrmTask[];
  activities: CrmActivity[];
  invoices: Invoice[];
  orders: SalesOrder[];
  quotes: Quote[];
  receivables: Receivable[];
  payments: Payment[];
  promises: PaymentPromise[];
  disputes: ReceivableDispute[];
  reminders: CollectionReminder[];
  competitors: VeilleConcurrent[];
  signals: VeilleSignal[];
  evenementsDocuments: EvenementDocument[];
  partagesDocuments: EnregistrementPartage[];
  modelesMessages: ModelePersonnalise[];
  obligations: ObligationReglementaire[];
  actionsConformite: ActionConformite[];
  expenses: Expense[];
  products: Product[];
  movements: StockMovement[];
  suppliers: Supplier[];
  purchases: PurchaseOrder[];
  receipts: GoodsReceipt[];
  /** Prévision de trésorerie construite depuis les créances/dépenses réelles. */
  prevision: ReturnType<typeof prevoirTresorerie> | null;
  entreePrevision: EntreePrevision | null;
  stores: BGStores;
  /** Magasins des catégories héritées sur lesquelles les nouvelles fonctions écrivent aussi. */
  storesCommuns: {
    contacts: RecordCollection; opportunities: RecordCollection; tasks: RecordCollection;
    activities: RecordCollection; products: RecordCollection; purchases: RecordCollection;
    invoices: RecordCollection; suppliers: RecordCollection;
    payments: RecordCollection; receivables: RecordCollection; movements: RecordCollection;
    disputes: RecordCollection; reminders: RecordCollection;
    concurrents: RecordCollection; signaux: RecordCollection;
    obligations: RecordCollection; actionsConformite: RecordCollection;
  };
  rechargerTout: () => Promise<void>;
  /** État de la synchronisation : flux temps réel si le canal répond, sinon actualisation automatique. */
  sync: { mode: 'direct' | 'differe'; derniereMaj: string | null };
}

export function useBusinessGrowData(workspaceId: string | null): BGCharge {
  const contactsStore = useRecords(CRM_CATEGORIES.contacts, workspaceId);
  const opportunitiesStore = useRecords(CRM_CATEGORIES.opportunities, workspaceId);
  const tasksStore = useRecords(CRM_CATEGORIES.tasks, workspaceId);
  const activitiesStore = useRecords(CRM_CATEGORIES.activities, workspaceId);
  const invoicesStore = useRecords(SALES_CATEGORIES.invoices, workspaceId);
  const ordersStore = useRecords(SALES_CATEGORIES.orders, workspaceId);
  const quotesStore = useRecords(SALES_CATEGORIES.quotes, workspaceId);
  const receivablesStore = useRecords(FINANCE_CATEGORIES.receivables, workspaceId);
  const paymentsStore = useRecords(FINANCE_CATEGORIES.payments, workspaceId);
  const promisesStore = useRecords(FINANCE_CATEGORIES.promises, workspaceId);
  const disputesStore = useRecords(FINANCE_CATEGORIES.disputes, workspaceId);
  const remindersStore = useRecords(FINANCE_CATEGORIES.reminders, workspaceId);
  const concurrentsStore = useRecords(BG2_CATEGORIES.concurrents, workspaceId);
  const signauxStore = useRecords(BG2_CATEGORIES.signaux, workspaceId);
  const obligationsStore = useRecords(BG2_CATEGORIES.obligations, workspaceId);
  const actionsConformiteStore = useRecords(BG2_CATEGORIES.actionsConformite, workspaceId);
  const expensesStore = useRecords(CASH_CATEGORIES.expenses, workspaceId);
  const productsStore = useRecords(CATALOG_CATEGORIES.products, workspaceId);
  const movementsStore = useRecords(CATALOG_CATEGORIES.movements, workspaceId);
  const suppliersStore = useRecords(SUPPLIER_CATEGORIES.suppliers, workspaceId);
  const purchasesStore = useRecords(SUPPLIER_CATEGORIES.purchases, workspaceId);
  const receiptsStore = useRecords(SUPPLIER_CATEGORIES.receipts, workspaceId);

  const demandesStore = useRecords(BG2_CATEGORIES.demandes, workspaceId);
  const preuvesStore = useRecords(BG2_CATEGORIES.preuves, workspaceId);
  const cloturesStore = useRecords(BG2_CATEGORIES.clotures, workspaceId);
  const visitesStore = useRecords(BG2_CATEGORIES.visites, workspaceId);
  const rendezVousStore = useRecords(BG2_CATEGORIES.rendezVous, workspaceId);
  const productionStore = useRecords(BG2_CATEGORIES.production, workspaceId);
  const carnetStore = useRecords(BG2_CATEGORIES.carnet, workspaceId);
  const parrainagesStore = useRecords(BG2_CATEGORIES.parrainages, workspaceId);
  const accordsStore = useRecords(BG2_CATEGORIES.accords, workspaceId);
  const documentEventsStore = useRecords(BG2_CATEGORIES.documentEvents, workspaceId);
  const documentSharesStore = useRecords(BG2_CATEGORIES.documentShares, workspaceId);
  const messageTemplatesStore = useRecords(BG2_CATEGORIES.messageTemplates, workspaceId);

  const [syncDirect, setSyncDirect] = useState(false);
  const [derniereMaj, setDerniereMaj] = useState<string | null>(null);
  const chargementRef = useRef(false);
  const minuteurRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stores: BGStores = useMemo(() => ({
    demandes: demandesStore, preuves: preuvesStore, clotures: cloturesStore, visites: visitesStore,
    rendezVous: rendezVousStore, production: productionStore, carnet: carnetStore,
    parrainages: parrainagesStore, accords: accordsStore,
    documentEvents: documentEventsStore, documentShares: documentSharesStore, messageTemplates: messageTemplatesStore,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [demandesStore, preuvesStore, cloturesStore, visitesStore, rendezVousStore, productionStore, carnetStore, parrainagesStore, accordsStore, documentEventsStore, documentSharesStore, messageTemplatesStore]);

  const reloadsRef = useRef<Array<() => Promise<void>>>([]);
  reloadsRef.current = [
    contactsStore.reload, opportunitiesStore.reload, tasksStore.reload, activitiesStore.reload,
    invoicesStore.reload, ordersStore.reload, quotesStore.reload, receivablesStore.reload,
    paymentsStore.reload, promisesStore.reload, disputesStore.reload, remindersStore.reload, concurrentsStore.reload, signauxStore.reload, obligationsStore.reload, actionsConformiteStore.reload, expensesStore.reload, productsStore.reload,
    movementsStore.reload, suppliersStore.reload, purchasesStore.reload, receiptsStore.reload,
    demandesStore.reload, preuvesStore.reload, cloturesStore.reload, visitesStore.reload,
    rendezVousStore.reload, productionStore.reload, carnetStore.reload, parrainagesStore.reload,
    accordsStore.reload, documentEventsStore.reload, documentSharesStore.reload, messageTemplatesStore.reload,
  ];
  const rechargerDoux = useCallback(async () => {
    if (chargementRef.current) return;
    chargementRef.current = true;
    try {
      await Promise.all(reloadsRef.current.map((reload) => reload()));
      setDerniereMaj(new Date().toISOString());
    } catch { /* le filet réessaiera au prochain passage */ }
    finally { chargementRef.current = false; }
  }, []);

  // Temps réel : abonnement aux changements de module_records de cette
  // entreprise. Si le canal ne répond pas (publication non activée), un
  // filet d'actualisation automatique prend le relais — les écrans ne
  // montrent jamais une fausse mention « en direct ».
  useEffect(() => {
    if (!workspaceId) return;
    let canal: ReturnType<typeof supabase.channel> | null = null;
    try {
      canal = supabase
        .channel(`bg2-sync-${workspaceId}`)
        .on('postgres_changes', { event: '*', schema: 'saas_business', table: 'module_records', filter: `workspace_id=eq.${workspaceId}` }, () => {
          if (minuteurRef.current) clearTimeout(minuteurRef.current);
          minuteurRef.current = setTimeout(() => { void rechargerDoux(); }, 400);
        })
        .subscribe((statut) => { if (statut === 'SUBSCRIBED') setSyncDirect(true); });
    } catch { canal = null; }

    const filet = setInterval(() => {
      if (document.visibilityState === 'visible') void rechargerDoux();
    }, 45_000);
    const rafraichirSiVisible = () => { if (document.visibilityState === 'visible') void rechargerDoux(); };
    document.addEventListener('visibilitychange', rafraichirSiVisible);
    window.addEventListener('focus', rafraichirSiVisible);

    return () => {
      clearInterval(filet);
      document.removeEventListener('visibilitychange', rafraichirSiVisible);
      window.removeEventListener('focus', rafraichirSiVisible);
      if (minuteurRef.current) clearTimeout(minuteurRef.current);
      if (canal) { void supabase.removeChannel(canal); }
      setSyncDirect(false);
    };
  }, [workspaceId]);

  return useMemo<BGCharge>(() => {
    const contacts = contactsStore.records.map(contactFromRecord);
    const opportunities = opportunitiesStore.records.map(opportunityFromRecord);
    const tasks = tasksStore.records.map(taskFromRecord);
    const activities = activitiesStore.records.map(activityFromRecord);
    const invoices = invoicesStore.records.map(invoiceFromRecord);
    const orders = ordersStore.records.map(orderFromRecord);
    const quotes = quotesStore.records.map(quoteFromRecord);
    const receivables = receivablesStore.records.map(receivableFromRecord);
    const payments = paymentsStore.records.map(paymentFromRecord);
    const promises = promisesStore.records.map(promiseFromRecord);
    const disputes = disputesStore.records.map(disputeFromRecord);
    const reminders = remindersStore.records.map(reminderFromRecord);
    const competitors = concurrentsStore.records.map(concurrentFromRecord);
    const signals = signauxStore.records.map(signalVeilleFromRecord);
    const obligations = obligationsStore.records.map(obligationFromRecord);
    const actionsConformite = actionsConformiteStore.records.map(actionConformiteFromRecord);
    const expenses = expensesStore.records.map(expenseFromRecord);
    const products = productsStore.records.map(productFromRecord);
    const movements = movementsStore.records.map(movementFromRecord);
    const suppliers = suppliersStore.records.map(supplierFromRecord);
    const purchases = purchasesStore.records.map(purchaseFromRecord);
    const receipts = receiptsStore.records.map(receiptFromRecord);

    const demandes = demandesStore.records.map(demandeFromRecord);
    const preuves = preuvesStore.records.map(preuveFromRecord);
    const clotures = cloturesStore.records.map(clotureFromRecord);
    const visites = visitesStore.records.map(visiteFromRecord);
    const rendezVous = rendezVousStore.records.map(rendezVousFromRecord);
    const production = productionStore.records.map(productionFromRecord);
    const carnet = carnetStore.records.map(carnetFromRecord);
    const parrainages = parrainagesStore.records.map(parrainageFromRecord);
    const accords = accordsStore.records.map(accordFromRecord);
    const evenementsDocuments = documentEventsStore.records.map(evenementDocumentFromRecord);
    const partagesDocuments = documentSharesStore.records.map(partageFromRecord);
    const modelesMessages = messageTemplatesStore.records.map(modeleMessageFromRecord);

    const data: BGData = {
      contacts, opportunities, tasks, invoices, orders, receivables, payments, promises,
      expenses, products, movements, suppliers, purchases, receipts,
      demandes, rendezVous, production, accords, clotures, parrainages,
    };

    // Entrée de prévision : trésorerie constatée = encaissements − dépenses payées.
    const devise = [...new Set(invoices.map((f) => f.currency).filter(Boolean))][0] || 'XOF';
    const encaisse = payments.filter((p) => !p.cancelled).reduce((s, p) => s + p.amount, 0);
    const depensePayee = expenses.filter((e) => e.status === 'payee').reduce((s, e) => s + e.amount, 0);
    const creances: CreanceAttendue[] = receivables
      .filter((r) => !['payee', 'annulee'].includes(r.status))
      .map((r) => {
        const paye = payments.filter((p) => p.receivableId === r.id && !p.cancelled).reduce((s, p) => s + p.amount, 0);
        return {
          id: r.id, reference: r.reference, solde: Math.max(0, (r.initialAmount ?? 0) - paye), devise,
          echeance: r.dueDate, joursDeRetard: Math.max(0, -(daysBetween(todayIso(), r.dueDate) ?? 0)), statut: r.status,
        };
      })
      .filter((c) => c.solde > 0);
    const depenses: DepenseAttendue[] = expenses
      .filter((e) => e.status !== 'annulee')
      .map((e) => ({
        id: e.id, label: e.label, montant: e.amount, date: e.paidAt || e.incurredAt, statut: e.status, recurrence: e.recurrence,
      }));
    const entreePrevision: EntreePrevision = {
      aujourdhui: todayIso(), devise, tresorerieActuelle: encaisse - depensePayee, creances, depenses,
    };
    const prevision = prevoirTresorerie(entreePrevision, 8);

    const collections = [contactsStore, opportunitiesStore, tasksStore, activitiesStore, invoicesStore, ordersStore, quotesStore,
      receivablesStore, paymentsStore, promisesStore, disputesStore, remindersStore, concurrentsStore, signauxStore, obligationsStore, actionsConformiteStore, expensesStore, productsStore, movementsStore, suppliersStore, purchasesStore, receiptsStore,
      demandesStore, preuvesStore, cloturesStore, visitesStore, rendezVousStore, productionStore, carnetStore, parrainagesStore, accordsStore, documentEventsStore, documentSharesStore, messageTemplatesStore];
    const erreur = collections.map((c) => c.error).find(Boolean) ?? null;
    const loading = collections.some((c) => c.loading && !workspaceId ? false : c.loading);

    return {
      workspaceId, loading, erreur, data,
      demandes, preuves, clotures, visites, rendezVous, production, carnet, parrainages, accords,
      contacts, opportunities, tasks, activities, invoices, orders, quotes,
      receivables, payments, promises, disputes, reminders, competitors, signals, evenementsDocuments, partagesDocuments, modelesMessages, obligations, actionsConformite, expenses, products, movements, suppliers, purchases, receipts,
      prevision, entreePrevision, stores,
      storesCommuns: {
        contacts: contactsStore, opportunities: opportunitiesStore, tasks: tasksStore,
        activities: activitiesStore, products: productsStore, purchases: purchasesStore, invoices: invoicesStore,
        suppliers: suppliersStore, disputes: disputesStore, reminders: remindersStore,
        payments: paymentsStore, receivables: receivablesStore, movements: movementsStore,
        concurrents: concurrentsStore, signaux: signauxStore,
        obligations: obligationsStore, actionsConformite: actionsConformiteStore,
      },
      rechargerTout: rechargerDoux,
      sync: { mode: syncDirect ? 'direct' : 'differe', derniereMaj },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, contactsStore.records, opportunitiesStore.records, tasksStore.records, activitiesStore.records,
    invoicesStore.records, ordersStore.records, quotesStore.records, receivablesStore.records, paymentsStore.records,
    promisesStore.records, disputesStore.records, remindersStore.records, concurrentsStore.records, signauxStore.records, obligationsStore.records, actionsConformiteStore.records, expensesStore.records, productsStore.records, movementsStore.records, suppliersStore.records,
    purchasesStore.records, receiptsStore.records, demandesStore.records, preuvesStore.records, cloturesStore.records,
    visitesStore.records, rendezVousStore.records, productionStore.records, carnetStore.records, parrainagesStore.records,
    accordsStore.records, documentEventsStore.records, documentSharesStore.records, messageTemplatesStore.records, contactsStore.loading, contactsStore.error, syncDirect, derniereMaj, rechargerDoux]);
}

export function nomContact(contacts: readonly Contact[], contactId: string): string {
  const c = contacts.find((x) => x.id === contactId);
  if (!c) return '—';
  return `${c.firstName} ${c.lastName}`.trim() || c.company || '—';
}
