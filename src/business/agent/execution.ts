/**
 * Exécution réelle des propositions d'écriture de l'agent (Lot 7).
 *
 * Point d'entrée unique utilisé par le chat (`AgentIA.tsx`) et par
 * l'historique (`HistoriqueAgent.tsx`) APRÈS l'approbation explicite de
 * l'utilisateur. Chaque opération :
 *  1. charge les données courantes nécessaires (scopées entreprise) ;
 *  2. applique les garde-fous des modèles métier existants
 *     (`validatePayment`, `validateMovement`, existence des contacts,
 *     créances et produits, états modifiables) ;
 *  3. persiste via l'API de module scopée, puis retourne l'identifiant réel
 *     de l'enregistrement écrit — jamais un succès sans preuve.
 *
 * Un refus de validation lève une erreur lisible et n'écrit rien.
 */

import { businessGrowApi, type BusinessModuleRecord } from '../api';
import {
  productFromRecord, movementFromRecord, stockOf, validateMovement,
  CATALOG_CATEGORIES, type StockMovement,
} from '../catalog/model';
import {
  contactFromRecord, contactToData, contactDisplayName, taskFromRecord, taskToData,
} from '../crm/model';
import {
  receivableFromRecord, paymentFromRecord, computeReceivableView, validatePayment, paymentToData,
  type PaymentMethod,
} from '../finance/model';
import { CRM_CATEGORIES, FINANCE_CATEGORIES } from '../records/useRecords';
import { CATEGORIES_ECRIVABLES } from './socle/outils';
import {
  quoteFromRecord, quoteToData, nextNumber, SALES_CATEGORIES,
} from '../sales/model';
import { construireFiche, type FicheAnnotee } from './executer';
import type { NomOutil } from './socle/outils';

/** Sous-ensemble de l'API métier utilisé ici (injectable pour les tests). */
export interface ApiExecutionMetier {
  listModuleRecords: (category: string, workspaceId?: string | null) => Promise<{ records: BusinessModuleRecord[] }>;
  createModuleRecord: (category: string, data: Record<string, unknown>, dedupeKey?: string | null, workspaceId?: string | null) => Promise<{ recordId: string }>;
  updateModuleRecord: (category: string, recordId: string, data: Record<string, unknown>, workspaceId?: string | null) => Promise<unknown>;
}

export interface ResultatExecution {
  recordId: string;
  categorie: string;
  message: string;
  operation: 'creation' | 'modification';
}

export interface OptionsExecution {
  api?: ApiExecutionMetier;
  today?: string;
  /** Clé de déduplication (rejeu sûr d'une validation de journal). */
  dedupeKey?: string | null;
}

function str(value: unknown, max = 500): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

const METHODES_PAIEMENT: readonly PaymentMethod[] = [
  'especes', 'mobile_money', 'virement', 'carte', 'cheque', 'autre',
];

/**
 * Exécute une proposition approuvée et persiste l'opération.
 * Lève une erreur lisible (rien n'est écrit) si une règle métier refuse.
 */
export async function executerPropositionOutil(
  outil: NomOutil,
  donnees: Record<string, unknown>,
  workspaceId: string,
  options: OptionsExecution = {},
): Promise<ResultatExecution> {
  const api = options.api ?? businessGrowApi;
  const today = options.today ?? new Date().toISOString().slice(0, 10);
  const dedupeKey = options.dedupeKey ?? null;

  const charger = async (categorie: string): Promise<BusinessModuleRecord[]> => {
    const result = await api.listModuleRecords(categorie, workspaceId);
    return result.records ?? [];
  };
  const creer = async (fiche: FicheAnnotee): Promise<ResultatExecution> => {
    const cree = await api.createModuleRecord(fiche.categorie, fiche.data, dedupeKey, workspaceId);
    return { recordId: cree.recordId, categorie: fiche.categorie, message: fiche.message, operation: 'creation' };
  };
  const contactExistant = async (contactId: string) => {
    const contacts = await charger(CRM_CATEGORIES.contacts);
    const trouve = contacts.find((r) => r.id === contactId);
    if (!trouve) throw new Error('Contact introuvable dans cette entreprise : la proposition ne peut pas être exécutée.');
    return trouve;
  };

  if (outil === 'modifier_contact') {
    const contactId = str(donnees.contactId, 64);
    const record = await contactExistant(contactId);
    const contact = contactFromRecord(record);
    const nom = str(donnees.nom, 120);
    if (nom) {
      const [first, ...rest] = nom.split(/\s+/);
      contact.firstName = first ?? contact.firstName;
      contact.lastName = rest.join(' ') || contact.lastName;
    }
    if (str(donnees.entreprise, 160)) contact.company = str(donnees.entreprise, 160);
    if (str(donnees.email, 200)) contact.email = str(donnees.email, 200).toLowerCase();
    if (str(donnees.telephone, 40)) {
      contact.phone = str(donnees.telephone, 40);
      contact.whatsapp = str(donnees.telephone, 40);
    }
    const type = str(donnees.type, 20);
    if (['prospect', 'client', 'partenaire', 'fournisseur', 'autre'].includes(type)) {
      contact.type = type as typeof contact.type;
    }
    const statut = str(donnees.statut, 20);
    if (['actif', 'inactif', 'archive'].includes(statut)) contact.status = statut as typeof contact.status;
    if (str(donnees.notes, 2000)) contact.notes = str(donnees.notes, 2000);
    if (str(donnees.prochaineAction, 240)) contact.nextAction = str(donnees.prochaineAction, 240);
    if (str(donnees.dateProchaineAction, 10)) contact.nextActionAt = str(donnees.dateProchaineAction, 10);
    await api.updateModuleRecord(CRM_CATEGORIES.contacts, contactId, contactToData(contact), workspaceId);
    return { recordId: contactId, categorie: CRM_CATEGORIES.contacts, message: `Contact « ${contactDisplayName(contact)} » mis à jour.`, operation: 'modification' };
  }

  if (outil === 'modifier_tache') {
    const tacheId = str(donnees.tacheId, 64);
    const taches = await charger(CRM_CATEGORIES.tasks);
    const record = taches.find((r) => r.id === tacheId);
    if (!record) throw new Error('Tâche introuvable dans cette entreprise : la proposition ne peut pas être exécutée.');
    const tache = taskFromRecord(record);
    const statut = str(donnees.statut, 20);
    if (['a_faire', 'termine', 'annule'].includes(statut)) {
      tache.status = statut as typeof tache.status;
      if (statut === 'termine' && !tache.completedAt) tache.completedAt = today;
      if (statut === 'a_faire') tache.completedAt = '';
    }
    const priorite = str(donnees.priorite, 20);
    if (['faible', 'normale', 'elevee', 'urgente'].includes(priorite)) tache.priority = priorite as typeof tache.priority;
    if (str(donnees.echeance, 10)) tache.dueDate = str(donnees.echeance, 10);
    if (str(donnees.resultat, 1000)) tache.outcome = str(donnees.resultat, 1000);
    await api.updateModuleRecord(CRM_CATEGORIES.tasks, tacheId, taskToData(tache), workspaceId);
    return { recordId: tacheId, categorie: CRM_CATEGORIES.tasks, message: 'Tâche mise à jour.', operation: 'modification' };
  }

  if (outil === 'modifier_devis') {
    const devisId = str(donnees.devisId, 64);
    const devisRecords = await charger(SALES_CATEGORIES.quotes);
    const record = devisRecords.find((r) => r.id === devisId);
    if (!record) throw new Error('Devis introuvable dans cette entreprise : la proposition ne peut pas être exécutée.');
    const devis = quoteFromRecord(record);
    if (['converti', 'expire', 'accepte', 'refuse'].includes(devis.status)) {
      throw new Error(`Ce devis est « ${devis.status} » : il ne peut plus être modifié.`);
    }
    const statut = str(donnees.statut, 20);
    if (statut === 'brouillon' || statut === 'envoye') devis.status = statut;
    if (str(donnees.validite, 10)) devis.expiresAt = str(donnees.validite, 10);
    if (str(donnees.notes, 2000)) devis.notes = str(donnees.notes, 2000);
    await api.updateModuleRecord(SALES_CATEGORIES.quotes, devisId, quoteToData(devis), workspaceId);
    return { recordId: devisId, categorie: SALES_CATEGORIES.quotes, message: `Devis ${devis.number} mis à jour.`, operation: 'modification' };
  }

  if (outil === 'enregistrer_paiement') {
    const receivableId = str(donnees.creanceId, 64);
    const [receivablesRecords, paymentsRecords] = await Promise.all([
      charger(FINANCE_CATEGORIES.receivables),
      charger(FINANCE_CATEGORIES.payments),
    ]);
    const record = receivablesRecords.find((r) => r.id === receivableId);
    if (!record) throw new Error('Créance introuvable dans cette entreprise : le paiement ne peut pas être enregistré.');
    const receivable = receivableFromRecord(record);
    const payments = paymentsRecords.map(paymentFromRecord);
    const view = computeReceivableView(receivable, payments, today);
    const moyenBrut = str(donnees.moyen, 30);
    const validation = validatePayment({
      receivableId,
      amount: num(donnees.montant),
      paidAt: str(donnees.date, 10),
      reference: str(donnees.reference, 120) || undefined,
      clientRequestId: dedupeKey ?? undefined,
    }, view, payments, today);
    if (!validation.ok) throw new Error(`Paiement refusé : ${validation.errors.join(' ')}`);
    const cree = await api.createModuleRecord(FINANCE_CATEGORIES.payments, paymentToData({
      id: '',
      receivableId,
      amount: num(donnees.montant),
      paidAt: str(donnees.date, 10),
      method: (METHODES_PAIEMENT as readonly string[]).includes(moyenBrut) ? moyenBrut as PaymentMethod : 'autre',
      reference: str(donnees.reference, 120),
      note: str(donnees.note, 500),
      author: 'Agent IA',
      clientRequestId: dedupeKey ?? '',
      cancelled: false,
      cancellationReason: '',
      cancelledAt: '',
      createdAt: '',
    }), dedupeKey, workspaceId);
    return { recordId: cree.recordId, categorie: FINANCE_CATEGORIES.payments, message: 'Paiement enregistré dans Finance.', operation: 'creation' };
  }

  if (outil === 'enregistrer_mouvement_stock') {
    const produitId = str(donnees.produitId, 64);
    const [productsRecords, movementsRecords] = await Promise.all([
      charger(CATALOG_CATEGORIES.products),
      charger(CATALOG_CATEGORIES.movements),
    ]);
    const record = productsRecords.find((r) => r.id === produitId);
    if (!record) throw new Error('Produit introuvable dans cette entreprise : le mouvement ne peut pas être enregistré.');
    const product = productFromRecord(record);
    const movements: StockMovement[] = movementsRecords.map(movementFromRecord);
    const fiche = construireFiche(outil, donnees, today);
    if (!fiche) throw new Error('Mouvement de stock invalide.');
    const type = fiche.data.type as StockMovement['type'];
    const errors = validateMovement(product, { type, quantity: num(fiche.data.quantity) }, stockOf(product, movements));
    if (errors.length) throw new Error(`Mouvement refusé : ${errors.join(' ')}`);
    return creer(fiche);
  }

  if (outil === 'creer_facture' || outil === 'creer_devis') {
    const contactId = str(donnees.contactId, 64);
    await contactExistant(contactId);
    const categorie = outil === 'creer_facture' ? SALES_CATEGORIES.invoices : SALES_CATEGORIES.quotes;
    const existants = await charger(categorie);
    const numeros = existants.map((r) => str(r.data?.number, 40));
    const numero = nextNumber(outil === 'creer_facture' ? 'facture' : 'devis', numeros, new Date(`${today}T00:00:00Z`));
    const fiche = construireFiche(outil, donnees, today, { numero });
    if (!fiche) throw new Error('Aucune ligne valide : le document ne peut pas être créé.');
    // Le numéro calculé fait foi, même si une ancienne proposition portait
    // une référence libre.
    if (outil === 'creer_facture') fiche.data = { ...fiche.data, number: numero };
    else fiche.data = { ...fiche.data, number: numero };
    return creer(fiche);
  }

  if (outil === 'planifier_relance' || outil === 'ouvrir_litige') {
    const creanceId = str(donnees.creanceId, 64);
    const receivables = await charger(FINANCE_CATEGORIES.receivables);
    if (!receivables.some((r) => r.id === creanceId)) {
      throw new Error('Créance introuvable dans cette entreprise : la proposition ne peut pas être exécutée.');
    }
  }

  if (outil === 'enregistrer_interaction' || outil === 'creer_opportunite') {
    const contactId = str(donnees.contactId, 64);
    if (contactId) await contactExistant(contactId);
  }

  if (outil === 'planifier_rendez_vous') {
    const heure = str(donnees.heure, 5);
    if (heure && !/^\d{2}:\d{2}$/.test(heure)) {
      throw new Error('Heure invalide : format attendu HH:MM.');
    }
    const fiche = construireFiche(outil, donnees, today);
    if (!fiche) throw new Error('Rendez-vous invalide.');
    const contactId = str(donnees.contactId, 64);
    if (contactId) {
      const record = await contactExistant(contactId);
      if (!str(donnees.nom, 120)) {
        fiche.data = { ...fiche.data, nom: contactDisplayName(contactFromRecord(record)) };
      }
    }
    return creer(fiche);
  }

  if (outil === 'modifier_enregistrement_module') {
    const categorie = str(donnees.categorie, 80);
    if (!CATEGORIES_ECRIVABLES.includes(categorie)) {
      throw new Error('Module non inscriptible par l’agent : ' + categorie);
    }
    const enregistrementId = str(donnees.enregistrementId, 64);
    const lot = await api.listModuleRecords(categorie, workspaceId);
    const courant = lot.records.find((r) => r.id === enregistrementId);
    if (!courant) throw new Error('Enregistrement introuvable dans ce module.');
    const partiel = (donnees.donnees ?? {}) as Record<string, unknown>;
    const fusion = { ...(courant.data ?? {}), ...partiel };
    await api.updateModuleRecord(categorie, enregistrementId, fusion, workspaceId);
    return { recordId: enregistrementId, categorie, message: 'Enregistrement mis à jour dans le module.', operation: 'modification' };
  }

  if (outil === 'creer_enregistrement_module' && !CATEGORIES_ECRIVABLES.includes(str(donnees.categorie, 80))) {
    throw new Error('Module non inscriptible par l’agent : ' + str(donnees.categorie, 80));
  }

  const fiche = construireFiche(outil, donnees, today);
  if (!fiche) {
    throw new Error('Cet outil ne produit pas de fiche persistée (message préparé, sans envoi).');
  }
  return creer(fiche);
}
